'use client';

import { createContext, useContext, useEffect, useState } from 'react';

/**
 * How many people have the site open right now, from the Worker's
 * `SitePresence` Durable Object (see `worker/presence.ts`).
 *
 * One WebSocket per tab, opened once for the whole app so the lobby and the
 * map share it. The server pushes the new count whenever someone joins or
 * leaves. `null` means the count is not known: the socket is not connected
 * (e.g. under `next dev`, where the endpoint does not exist), so the UI
 * hides it rather than showing a wrong number.
 */

const PRESENCE_PATH = '/api/presence';
const PING_MS = 45_000;
const MAX_RETRY_MS = 60_000;

const PresenceContext = createContext<number | null>(null);

export function PresenceProvider({ children }: { children: React.ReactNode }) {
  const [online, setOnline] = useState<number | null>(null);

  useEffect(() => {
    let socket: WebSocket | null = null;
    let ping: ReturnType<typeof setInterval> | undefined;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let delay = 2_000;
    let stopped = false;

    const connect = () => {
      const scheme = window.location.protocol === 'https:' ? 'wss' : 'ws';
      try {
        socket = new WebSocket(`${scheme}://${window.location.host}${PRESENCE_PATH}`);
      } catch {
        return;
      }

      socket.onopen = () => {
        delay = 2_000;
        ping = setInterval(() => {
          if (socket?.readyState === WebSocket.OPEN) socket.send('ping');
        }, PING_MS);
      };

      socket.onmessage = (event) => {
        if (typeof event.data !== 'string' || event.data === 'pong') return;
        try {
          const data = JSON.parse(event.data) as { online?: unknown };
          if (typeof data.online === 'number' && Number.isFinite(data.online)) {
            setOnline(data.online);
          }
        } catch {
          // Not a count.
        }
      };

      socket.onclose = () => {
        clearInterval(ping);
        setOnline(null);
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
      socket?.close(1000, 'bye');
    };
  }, []);

  return <PresenceContext.Provider value={online}>{children}</PresenceContext.Provider>;
}

/** People on the site right now, or `null` while unknown. */
export function useSiteOnline(): number | null {
  return useContext(PresenceContext);
}
