import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import type { LiveMessage } from "@shared/types";
import { invalidateAll, useMe } from "./queries";

interface Live {
  online: string[];
  status: "connecting" | "live" | "offline";
}
const LiveContext = createContext<Live>({ online: [], status: "connecting" });
export const useLive = () => useContext(LiveContext);

/** One WebSocket to the workspace Durable Object. Changes refetch, presence shows who is online. */
export function LiveProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const me = useMe().data?.member;
  const [online, setOnline] = useState<string[]>([]);
  const [status, setStatus] = useState<Live["status"]>("connecting");
  const meRef = useRef(me);
  meRef.current = me;

  useEffect(() => {
    if (!me?.id) return;
    let ws: WebSocket | null = null;
    let stopped = false;
    let retry = 0;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let ping: ReturnType<typeof setInterval> | undefined;
    let flush: ReturnType<typeof setTimeout> | undefined;
    let first = true;

    const refetchSoon = () => {
      clearTimeout(flush);
      flush = setTimeout(() => invalidateAll(qc), 120);
    };

    const connect = () => {
      setStatus("connecting");
      ws = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/api/live`);
      ws.onopen = () => {
        retry = 0;
        setStatus("live");
        if (!first) refetchSoon();
        first = false;
        ping = setInterval(() => ws?.readyState === WebSocket.OPEN && ws.send("ping"), 25_000);
      };
      ws.onmessage = (e) => {
        let msg: LiveMessage;
        try {
          msg = JSON.parse(e.data as string);
        } catch {
          return;
        }
        if (msg.type === "change") refetchSoon();
        else if (msg.type === "presence") setOnline(msg.memberIds);
        else if (msg.type === "notification" && meRef.current && msg.memberIds.includes(meRef.current.id)) {
          qc.invalidateQueries({ queryKey: ["notifications"] });
          toast(msg.title, { icon: "●" });
          if (meRef.current.prefs?.browserNotifications && document.hidden && "Notification" in window && Notification.permission === "granted") {
            new Notification("playbrief HQ", { body: msg.title, icon: "/favicon.svg", tag: msg.title });
          }
        }
      };
      ws.onclose = () => {
        clearInterval(ping);
        setStatus("offline");
        if (!stopped) retryTimer = setTimeout(connect, Math.min(1000 * 2 ** retry++, 15_000));
      };
    };
    connect();

    const onVisible = () => {
      if (document.visibilityState === "visible" && ws?.readyState === WebSocket.CLOSED) {
        clearTimeout(retryTimer);
        connect();
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      document.removeEventListener("visibilitychange", onVisible);
      clearTimeout(retryTimer);
      clearTimeout(flush);
      clearInterval(ping);
      ws?.close();
    };
  }, [me?.id, qc]);

  return <LiveContext.Provider value={{ online, status }}>{children}</LiveContext.Provider>;
}
