import { DurableObject } from 'cloudflare:workers';

/**
 * Counts the people who have the site open right now.
 *
 * Every open tab keeps one WebSocket to the single `SitePresence` instance;
 * the count is simply how many of those sockets are open. Whenever someone
 * joins or leaves, the new count goes out to everyone.
 *
 * It uses the hibernation API, so the object sleeps between joins and leaves
 * and costs nothing while people just watch the map. The tabs' keep-alive
 * pings are answered by Cloudflare's auto-response without waking it.
 */
export class SitePresence extends DurableObject {
  constructor(ctx: DurableObjectState, env: Cloudflare.Env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  override async fetch(request: Request): Promise<Response> {
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
      return Response.json(
        { online: this.count() },
        { headers: { 'Cache-Control': 'no-store' } },
      );
    }

    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    this.broadcast();
    return new Response(null, { status: 101, webSocket: client });
  }

  override async webSocketMessage(): Promise<void> {
    // Clients send nothing but pings, which the auto-response handles.
  }

  override async webSocketClose(ws: WebSocket, code: number): Promise<void> {
    try {
      ws.close(code === 1005 || code === 1006 ? 1000 : code, 'bye');
    } catch {
      // Already closed.
    }
    this.broadcast();
  }

  override async webSocketError(): Promise<void> {
    this.broadcast();
  }

  private open(): WebSocket[] {
    return this.ctx.getWebSockets().filter((ws) => ws.readyState === WebSocket.OPEN);
  }

  private count(): number {
    return this.open().length;
  }

  private broadcast(): void {
    const sockets = this.open();
    const message = JSON.stringify({ online: sockets.length });
    for (const ws of sockets) {
      try {
        ws.send(message);
      } catch {
        // A socket closing mid-send drops out on the next count.
      }
    }
  }
}
