'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

/**
 * Who is on the site right now, from the Worker's `SitePresence` Durable
 * Object (see `worker/presence.ts`).
 *
 * One WebSocket per tab, opened once for the whole app so the lobby and the
 * map share it. The server pushes the site-wide count whenever someone joins
 * or leaves, and — once the map has said which server it shows — the
 * most-watched trains and stations on that server.
 *
 * `null` means the count is not known: the socket is not connected (e.g.
 * under `next dev`, where the endpoint does not exist), so the UI hides it
 * rather than showing a wrong number.
 */

const PRESENCE_PATH = '/api/presence';
const PING_MS = 45_000;
const MAX_RETRY_MS = 60_000;

export type WatchKind = 'train' | 'station';

/** What this tab is looking at: a server, and maybe one train or station on it. */
export interface WatchTarget {
  server: string;
  kind?: WatchKind;
  id?: string;
}

export interface WatchedItem {
  kind: WatchKind;
  id: string;
  viewers: number;
}

interface PresenceState {
  online: number | null;
  /** Server the `watched` list belongs to. */
  server: string | null;
  watched: WatchedItem[];
  /** The panel this tab has open, with everyone who has it open too. */
  you: WatchedItem | null;
  watch: (target: WatchTarget | null) => void;
}

const PresenceContext = createContext<PresenceState>({
  online: null,
  server: null,
  watched: [],
  you: null,
  watch: () => {},
});

const EMPTY_BOARD: Pick<PresenceState, 'server' | 'watched' | 'you'> = { server: null, watched: [], you: null };

function watchMessage(target: WatchTarget | null): string {
  return JSON.stringify(
    target
      ? { t: 'watch', s: target.server, k: target.kind ?? null, i: target.id ?? null }
      : { t: 'watch', s: null },
  );
}

export function PresenceProvider({ children }: { children: React.ReactNode }) {
  const [online, setOnline] = useState<number | null>(null);
  const [board, setBoard] = useState<Pick<PresenceState, 'server' | 'watched' | 'you'>>(EMPTY_BOARD);

  const socketRef = useRef<WebSocket | null>(null);
  // Re-sent on every reconnect, so the server always knows what we look at.
  const targetRef = useRef<string>(watchMessage(null));

  useEffect(() => {
    let ping: ReturnType<typeof setInterval> | undefined;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let delay = 2_000;
    let stopped = false;

    const connect = () => {
      const scheme = window.location.protocol === 'https:' ? 'wss' : 'ws';
      let socket: WebSocket;
      try {
        socket = new WebSocket(`${scheme}://${window.location.host}${PRESENCE_PATH}`);
      } catch {
        return;
      }
      socketRef.current = socket;

      socket.onopen = () => {
        delay = 2_000;
        socket.send(targetRef.current);
        ping = setInterval(() => {
          if (socket.readyState === WebSocket.OPEN) socket.send('ping');
        }, PING_MS);
      };

      socket.onmessage = (event) => {
        if (typeof event.data !== 'string' || event.data === 'pong') return;
        let data: { online?: unknown; server?: unknown; watched?: unknown; you?: unknown };
        try {
          data = JSON.parse(event.data);
        } catch {
          return;
        }
        if (typeof data.online === 'number' && Number.isFinite(data.online)) {
          setOnline(data.online);
        }
        setBoard({
          server: typeof data.server === 'string' ? data.server : null,
          watched: parseWatched(data.watched),
          you: parseWatched([data.you])[0] ?? null,
        });
      };

      socket.onclose = () => {
        clearInterval(ping);
        if (socketRef.current === socket) socketRef.current = null;
        setOnline(null);
        setBoard(EMPTY_BOARD);
        if (stopped) return;
        retry = setTimeout(connect, delay);
        delay = Math.min(delay * 2, MAX_RETRY_MS);
      };
    };

    connect();

    return () => {
      stopped = true;
      clearInterval(ping);
      clearTimeout(retry);
      socketRef.current?.close(1000, 'bye');
    };
  }, []);

  const watch = useCallback((target: WatchTarget | null) => {
    const message = watchMessage(target);
    if (message === targetRef.current) return;
    targetRef.current = message;
    const socket = socketRef.current;
    if (socket?.readyState === WebSocket.OPEN) socket.send(message);
  }, []);

  const value = useMemo(
    () => ({ online, ...board, watch }),
    [online, board, watch],
  );

  return <PresenceContext.Provider value={value}>{children}</PresenceContext.Provider>;
}

function parseWatched(raw: unknown): WatchedItem[] {
  if (!Array.isArray(raw)) return [];
  const items: WatchedItem[] = [];
  for (const entry of raw) {
    if (!Array.isArray(entry)) continue;
    const [kind, id, viewers] = entry as unknown[];
    if (
      (kind === 'train' || kind === 'station') &&
      typeof id === 'string' &&
      typeof viewers === 'number' &&
      viewers > 0
    ) {
      items.push({ kind, id, viewers });
    }
  }
  return items;
}

/** People on the site right now, or `null` while unknown. */
export function useSiteOnline(): number | null {
  return useContext(PresenceContext).online;
}

/**
 * Tells the server what this tab shows. Pass `null` (e.g. in the lobby) to
 * drop out of every server's leaderboard.
 */
export function useWatch(target: WatchTarget | null): void {
  const { watch } = useContext(PresenceContext);
  const server = target?.server;
  const kind = target?.kind;
  const id = target?.id;
  useEffect(() => {
    watch(server ? { server, kind, id } : null);
  }, [watch, server, kind, id]);
}

/** The most-watched trains and stations on `server`, most viewers first. */
export function useMostWatched(server: string | null): WatchedItem[] {
  const state = useContext(PresenceContext);
  return server && state.server === server ? state.watched : [];
}

/**
 * How many people have this train or station open right now, this tab
 * included, or `null` while unknown.
 */
export function useViewers(kind: WatchKind, id: string | null | undefined): number | null {
  const { you } = useContext(PresenceContext);
  return you && id && you.kind === kind && you.id === id ? you.viewers : null;
}
