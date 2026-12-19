import { DurableObject } from 'cloudflare:workers';

/**
 * Who is on the site right now, and what they are looking at.
 *
 * Every open tab keeps one WebSocket to the single `SitePresence` instance;
 * the site-wide count is simply how many of those sockets are open.
 *
 * A tab on the map also tells us which server it shows and which train or
 * station panel it has open (`{"t":"watch","s":"pl1","k":"train","i":"…"}`).
 * That is kept on the socket itself (`serializeAttachment`), so it survives
 * the object hibernating. From those we build, per server, the most-watched
 * trains and stations, and each tab gets the list for its own server plus
 * how many people share its open panel.
 *
 * Only ids travel: the names shown in the leaderboard come from each tab's
 * own copy of the live SimRail data, so nobody can put text on other
 * people's screens by sending a made-up id.
 *
 * It uses the hibernation API, so the object sleeps between changes and costs
 * nothing while people just watch the map. The tabs' keep-alive pings are
 * answered by Cloudflare's auto-response without waking it.
 */

type Kind = 'train' | 'station';

interface Watch {
  /** Server code, e.g. `pl1`. */
  s: string;
  k?: Kind;
  /** Train or station id from the SimRail API. */
  i?: string;
}

/** `[kind, id, viewers]`, most viewers first. */
export type WatchedEntry = [Kind, string, number];

const SERVER_RE = /^[a-z0-9]{2,8}$/;
const ID_RE = /^[\w.:-]{1,64}$/;
const MAX_MESSAGE = 256;
/** Entries sent per server. */
const TOP = 10;
/** Changes inside this window go out as one update. */
const BROADCAST_DELAY_MS = 800;

export class SitePresence extends DurableObject {
  private pending: ReturnType<typeof setTimeout> | undefined;

  constructor(ctx: DurableObjectState, env: Cloudflare.Env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  override async fetch(request: Request): Promise<Response> {
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
      return Response.json(
        { online: this.open().length },
        { headers: { 'Cache-Control': 'no-store' } },
      );
    }

    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    this.scheduleBroadcast();
    return new Response(null, { status: 101, webSocket: client });
  }

  override async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    if (typeof message !== 'string' || message.length > MAX_MESSAGE) return;
    const watch = parseWatch(message);
    if (watch === undefined) return;

    const before = ws.deserializeAttachment() as Watch | null;
    if (sameWatch(before, watch)) return;
    ws.serializeAttachment(watch);
    this.scheduleBroadcast();
  }

  override async webSocketClose(ws: WebSocket, code: number): Promise<void> {
    try {
      ws.close(code === 1005 || code === 1006 ? 1000 : code, 'bye');
    } catch {
      // Already closed.
    }
    this.scheduleBroadcast();
  }

  override async webSocketError(): Promise<void> {
    this.scheduleBroadcast();
  }

  private open(): WebSocket[] {
    return this.ctx.getWebSockets().filter((ws) => ws.readyState === WebSocket.OPEN);
  }

  /**
   * Joins, leaves and panel changes come in bursts (a page load, someone
   * clicking through trains); one update per burst keeps the traffic down.
   */
  private scheduleBroadcast(): void {
    if (this.pending !== undefined) return;
    this.pending = setTimeout(() => {
      this.pending = undefined;
      this.broadcast();
    }, BROADCAST_DELAY_MS);
  }

  private broadcast(): void {
    const sockets = this.open();
    const watches = sockets.map((ws) => ws.deserializeAttachment() as Watch | null);

    // server → "kind id" → viewers
    const counts = new Map<string, Map<string, number>>();
    for (const watch of watches) {
      if (!watch?.k || !watch.i) continue;
      let perServer = counts.get(watch.s);
      if (!perServer) counts.set(watch.s, (perServer = new Map()));
      const key = `${watch.k} ${watch.i}`;
      perServer.set(key, (perServer.get(key) ?? 0) + 1);
    }

    const online = sockets.length;
    const plain = JSON.stringify({ online });
    const top = new Map<string, WatchedEntry[]>();
    for (const [server, perServer] of counts) {
      top.set(
        server,
        [...perServer]
          .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
          .slice(0, TOP)
          .map(([key, n]) => {
            const space = key.indexOf(' ');
            return [key.slice(0, space) as Kind, key.slice(space + 1), n];
          }),
      );
    }

    sockets.forEach((ws, index) => {
      const watch = watches[index];
      let message = plain;
      if (watch) {
        // `you`: how many people (this tab included) have the same panel
        // open — shown in the panel even when it is not in the top list.
        const you: WatchedEntry | null =
          watch.k && watch.i
            ? [watch.k, watch.i, counts.get(watch.s)?.get(`${watch.k} ${watch.i}`) ?? 1]
            : null;
        message = JSON.stringify({ online, server: watch.s, watched: top.get(watch.s) ?? [], you });
      }
      try {
        ws.send(message);
      } catch {
        // A socket closing mid-send drops out on the next update.
      }
    });
  }
}

/** A valid watch, `null` to clear it, or `undefined` for anything else. */
function parseWatch(message: string): Watch | null | undefined {
  let data: unknown;
  try {
    data = JSON.parse(message);
  } catch {
    return undefined;
  }
  if (!data || typeof data !== 'object') return undefined;
  const { t, s, k, i } = data as Record<string, unknown>;
  if (t !== 'watch') return undefined;
  if (s === undefined || s === null) return null;
  if (typeof s !== 'string' || !SERVER_RE.test(s)) return undefined;
  if (k === undefined || k === null) return { s };
  if ((k !== 'train' && k !== 'station') || typeof i !== 'string' || !ID_RE.test(i)) {
    return undefined;
  }
  return { s, k, i };
}

function sameWatch(a: Watch | null, b: Watch | null): boolean {
  return (a?.s ?? null) === (b?.s ?? null) && a?.k === b?.k && a?.i === b?.i;
}
