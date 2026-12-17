import { DurableObject } from "cloudflare:workers";
import type { LiveMessage } from "@shared/types";

/**
 * One Durable Object for the whole workspace. Browsers hold a WebSocket to it; every write in
 * the service layer calls `broadcast()` so open clients refetch what changed. Uses the hibernation
 * API, so idle sockets cost nothing.
 */
export class Workspace extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", JSON.stringify({ type: "pong" })));
  }

  async fetch(request: Request): Promise<Response> {
    if (request.headers.get("Upgrade") !== "websocket") return new Response("Expected a WebSocket", { status: 426 });
    const memberId = request.headers.get("x-member-id") ?? "unknown";
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server, [memberId]);
    server.serializeAttachment({ memberId });
    this.sendPresence();
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(): Promise<void> {
    // Clients only send pings, answered by the auto response.
  }

  async webSocketClose(ws: WebSocket, code: number): Promise<void> {
    try {
      ws.close(code === 1005 || code === 1006 ? 1000 : code, "closing");
    } catch {
      /* already closed */
    }
    this.sendPresence(ws);
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    this.sendPresence(ws);
  }

  async broadcast(messages: LiveMessage[]): Promise<number> {
    const sockets = this.ctx.getWebSockets();
    for (const ws of sockets) {
      for (const m of messages) {
        try {
          ws.send(JSON.stringify(m));
        } catch {
          /* socket went away; close handler cleans up */
        }
      }
    }
    return sockets.length;
  }

  private sendPresence(exclude?: WebSocket) {
    const sockets = this.ctx.getWebSockets().filter((ws) => ws !== exclude);
    const memberIds = [
      ...new Set(sockets.map((ws) => (ws.deserializeAttachment() as { memberId?: string } | null)?.memberId).filter(Boolean) as string[]),
    ];
    const msg = JSON.stringify({ type: "presence", memberIds } satisfies LiveMessage);
    for (const ws of sockets) {
      try {
        ws.send(msg);
      } catch {
        /* ignore */
      }
    }
  }
}
