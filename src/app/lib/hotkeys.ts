import { useEffect } from "react";
import { useNavigate } from "react-router";
import { ui } from "./store";

const GO: Record<string, string> = { h: "/", t: "/tasks", p: "/pipeline", c: "/clients", r: "/projects", o: "/content", a: "/ai", s: "/settings" };

function typing(e: KeyboardEvent) {
  const t = e.target as HTMLElement | null;
  if (!t) return false;
  return t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName);
}

/** C quick-adds a task, Cmd/Ctrl+K or / opens the palette, G then a letter navigates. */
export function useGlobalHotkeys() {
  const navigate = useNavigate();
  useEffect(() => {
    let pendingG = 0;
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        ui.set({ palette: !ui.get().palette });
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey || typing(e)) return;
      if (document.querySelector('[role="dialog"]')) return;
      const k = e.key.toLowerCase();
      if (pendingG && Date.now() - pendingG < 1200 && GO[k]) {
        e.preventDefault();
        pendingG = 0;
        navigate(GO[k]);
        return;
      }
      pendingG = 0;
      if (k === "g") pendingG = Date.now();
      else if (k === "c") {
        e.preventDefault();
        ui.openQuickAdd();
      } else if (k === "/") {
        e.preventDefault();
        ui.set({ palette: true });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [navigate]);
}
