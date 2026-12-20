'use client';

import { useEffect, useRef, useState } from 'react';
import { mutate } from 'swr';

import type { Server, Train } from './types';

/**
 * Why the map gave up on a server and went back to the server list.
 *
 * - `unavailable`: it was off (or never existed) when the map opened it.
 * - `offline`: it went off while someone was watching it.
 * - `reset`: it restarted — every train and signal box started afresh.
 */
export type KickReason = 'unavailable' | 'offline' | 'reset';

export interface ServerKick {
  server: string;
  reason: KickReason;
}

/** Fewer trains than this and an id turnover says nothing. */
const MIN_TRAINS_FOR_TURNOVER = 10;
/** Share of the previous poll's trains still there; below it, the server restarted. */
const RESTART_OVERLAP = 0.1;
/** The in-game clock running backwards by more than this is a restart. */
const CLOCK_JUMP_BACK_MS = 20 * 60_000;
/** No trains for this long: ask the server list again. */
const RECHECK_AFTER_MS = 60_000;
/** No trains for this long, though the list says it is up: treat it as off. */
const GIVE_UP_AFTER_MS = 150_000;
const TICK_MS = 15_000;

/**
 * Watches the server the map shows and says when to send the viewer back to
 * the server list.
 *
 * SimRail does not announce shutdowns or restarts, so this reads them from
 * what it can see: the server list marking it offline; the whole set of train
 * ids being replaced between two polls (a restart spawns every train anew);
 * the in-game clock jumping back; or the server answering with no trains at
 * all for a couple of minutes. Fetch errors alone never trigger it — those
 * are more often our own connection than the server, and the error banner
 * already covers them — but they do make it check the server list sooner.
 */
export function useServerWatch({
  server,
  servers,
  snapshot,
  trainsError,
  gameTimeMs,
}: {
  server: string | null;
  servers: Server[];
  snapshot: { trains: Train[]; at: number } | undefined;
  trainsError: unknown;
  gameTimeMs: number | null;
}): KickReason | null {
  const [reason, setReason] = useState<KickReason | null>(null);

  // Everything below is per server: switching resets it.
  const seenTrains = useRef(false);
  const lastIds = useRef<Set<string> | null>(null);
  const lastHealthyAt = useRef(0);
  const lastRecheckAt = useRef(0);
  const clock = useRef<{ game: number; wall: number } | null>(null);

  useEffect(() => {
    seenTrains.current = false;
    lastIds.current = null;
    lastHealthyAt.current = Date.now();
    lastRecheckAt.current = 0;
    clock.current = null;
    // Switching server clears the previous one's verdict.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setReason(null);
  }, [server]);

  // 1. The server list says it is off.
  useEffect(() => {
    if (!server || servers.length === 0) return;
    if (!servers.some((s) => s.code === server && s.isActive)) {
      // Reacting to the server list arriving from the network.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setReason(seenTrains.current ? 'offline' : 'unavailable');
    }
  }, [server, servers]);

  // 2. Every train replaced at once.
  useEffect(() => {
    if (!server || !snapshot) return;
    // `keepPreviousData` can still hand over the last server's trains.
    const trains = snapshot.trains.filter((train) => train.serverCode.toLowerCase() === server);
    if (trains.length === 0) return;

    seenTrains.current = true;
    lastHealthyAt.current = Date.now();

    const ids = new Set(trains.map((train) => train.id));
    const previous = lastIds.current;
    lastIds.current = ids;
    if (!previous || previous.size < MIN_TRAINS_FOR_TURNOVER || ids.size < MIN_TRAINS_FOR_TURNOVER) {
      return;
    }
    let kept = 0;
    for (const id of ids) if (previous.has(id)) kept += 1;
    if (kept / Math.min(previous.size, ids.size) < RESTART_OVERLAP) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setReason('reset');
    }
  }, [server, snapshot]);

  // 3. The in-game clock went backwards.
  useEffect(() => {
    if (!server || gameTimeMs === null) return;
    const now = Date.now();
    const previous = clock.current;
    clock.current = { game: gameTimeMs, wall: now };
    if (!previous) return;
    const expected = previous.game + (now - previous.wall);
    if (gameTimeMs < expected - CLOCK_JUMP_BACK_MS) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setReason('reset');
    }
  }, [server, gameTimeMs]);

  // 4. No trains for a long time.
  const failing = Boolean(trainsError);
  useEffect(() => {
    if (!server) return;

    // Polls stop while the tab is hidden; coming back gets a fresh grace period.
    const onVisibility = () => {
      if (document.visibilityState === 'visible') lastHealthyAt.current = Date.now();
    };
    document.addEventListener('visibilitychange', onVisibility);

    const tick = () => {
      if (document.visibilityState !== 'visible') return;
      const now = Date.now();
      const quietFor = now - lastHealthyAt.current;
      if ((quietFor > RECHECK_AFTER_MS || failing) && now - lastRecheckAt.current > RECHECK_AFTER_MS) {
        lastRecheckAt.current = now;
        void mutate('servers');
      }
      // Only when SimRail answers, with nothing: an error is not proof.
      if (quietFor > GIVE_UP_AFTER_MS && !failing && snapshot) {
        setReason(seenTrains.current ? 'offline' : 'unavailable');
      }
    };
    const id = window.setInterval(tick, TICK_MS);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [server, failing, snapshot]);

  return server ? reason : null;
}
