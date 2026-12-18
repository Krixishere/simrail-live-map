'use client';

import { useEffect, useMemo, useRef } from 'react';
import useSWR from 'swr';
import {
  fetchGameTime,
  fetchPositions,
  fetchServers,
  fetchStations,
  fetchSteamProfiles,
  fetchTimetable,
  fetchTrains,
} from './client';
import {
  applyPositions,
  computeDelay,
  normalizeServer,
  normalizeStation,
  normalizeTimetable,
  normalizeTrain,
} from './normalize';
import type { Delay, LatLng, Server, Station, SteamProfile, Train } from './types';
import { isValidPosition } from './geo';

/**
 * Polling intervals, matched to how fast each resource actually changes and to
 * the edge cache TTLs in `endpoints.ts`. Polling faster than the TTL only burns
 * the client's battery — it cannot produce fresher data.
 *
 * Deliberately conservative: this Worker runs on Cloudflare's free plan
 * (100k requests/day), and every one of these ticks is one request against
 * that quota for every open tab, not just an internal cache check. The
 * previous numbers (positions every 3s) added up to ~47k requests/day for a
 * *single* tab left open around the clock — a handful of visitors doing that
 * would exhaust the whole day's quota for everyone. These add up to closer to
 * 25k/tab/day. `positions` still gets the shortest interval since it's what
 * makes the map read as "live", but it's the biggest single contributor to
 * the total, so it's also where the cut matters most.
 */
export const POLL_INTERVALS = {
  servers: 180_000,
  stations: 45_000,
  trains: 20_000,
  positions: 6_000,
  time: 20_000,
} as const;

const swrOptions = {
  revalidateOnFocus: false,
  keepPreviousData: true,
  errorRetryCount: 4,
} as const;

/* -------------------------------------------------------------------------- */

export function useServers() {
  const { data, error, isLoading } = useSWR(
    'servers',
    () => fetchServers().then((raw) => raw.map(normalizeServer)),
    { ...swrOptions, refreshInterval: POLL_INTERVALS.servers },
  );

  const servers = useMemo<Server[]>(() => {
    if (!data) return [];
    // Online first, then grouped by region, then alphabetical.
    return [...data].sort(
      (a, b) =>
        Number(b.isActive) - Number(a.isActive) ||
        a.region.localeCompare(b.region) ||
        a.code.localeCompare(b.code),
    );
  }, [data]);

  return { servers, error, isLoading };
}

/* -------------------------------------------------------------------------- */

export function useStations(server: string | null) {
  const { data, error, isLoading } = useSWR(
    server ? ['stations', server] : null,
    ([, code]) => fetchStations(code).then((raw) => raw.map((s) => normalizeStation(s, code))),
    { ...swrOptions, refreshInterval: POLL_INTERVALS.stations },
  );

  const stations = useMemo<Station[]>(
    () => (data ?? []).filter((s) => isValidPosition(s.position)),
    [data],
  );

  return { stations, error, isLoading };
}

/* -------------------------------------------------------------------------- */

/**
 * Live train state.
 *
 * Two polls with different cadences: the heavy `/trains` payload carries
 * metadata (route, driver, next signal) and refreshes slowly, while the tiny
 * `/positions` payload refreshes every few seconds and is folded on top. The
 * result is smooth movement without re-downloading every train's timetable
 * index four times a minute.
 *
 * Previous coordinates are retained in a ref so headings can be derived — the
 * API has no bearing field.
 */
export function useTrains(server: string | null) {
  const previousPositions = useRef(new Map<string, LatLng>());
  const previousBearings = useRef(new Map<string, number>());

  useEffect(() => {
    previousPositions.current.clear();
    previousBearings.current.clear();
  }, [server]);

  const trainsQuery = useSWR(
    server ? ['trains', server] : null,
    ([, code]) =>
      fetchTrains(code).then((raw) =>
        raw.map((t) => normalizeTrain(t, previousPositions.current, previousBearings.current)),
      ),
    { ...swrOptions, refreshInterval: POLL_INTERVALS.trains },
  );

  const positionsQuery = useSWR(
    server ? ['positions', server] : null,
    ([, code]) => fetchPositions(code),
    { ...swrOptions, refreshInterval: POLL_INTERVALS.positions },
  );

  const trains = useMemo<Train[]>(() => {
    const base = trainsQuery.data ?? [];
    if (base.length === 0) return [];

    // The previous-positions ref is read here on purpose: it holds the last
    // *rendered* frame (written in the effect below), which is exactly the
    // baseline a heading should be measured from.
    const merged = positionsQuery.data
      ? // eslint-disable-next-line react-hooks/refs
        applyPositions(base, positionsQuery.data, previousPositions.current)
      : base;

    return merged.filter((train) => isValidPosition(train.position));
  }, [trainsQuery.data, positionsQuery.data]);

  // Record this frame's coordinates and heading for the next frame's bearing
  // calculation — and for `normalizeTrain` to fall back to on the next
  // `/trains-open` refresh, so a train that's currently stopped doesn't have
  // its heading wiped just because that poll rebuilds `Train` from scratch.
  useEffect(() => {
    for (const train of trains) {
      previousPositions.current.set(train.id, train.position);
      if (train.bearing !== null) {
        previousBearings.current.set(train.id, train.bearing);
      }
    }
  }, [trains]);

  return {
    trains,
    error: trainsQuery.error ?? positionsQuery.error,
    isLoading: trainsQuery.isLoading,
  };
}

/* -------------------------------------------------------------------------- */

/**
 * In-game clock. Polled occasionally and advanced locally between polls, so the
 * displayed time ticks smoothly instead of jumping every 10 seconds.
 */
export function useGameTime(server: string | null) {
  const { data } = useSWR(
    server ? ['time', server] : null,
    ([, code]) => fetchGameTime(code),
    { ...swrOptions, refreshInterval: POLL_INTERVALS.time },
  );

  const anchor = useRef<{ game: number; wall: number } | null>(null);

  useEffect(() => {
    if (typeof data === 'number') {
      anchor.current = { game: data, wall: Date.now() };
    }
  }, [data]);

  const getGameTime = useMemo(
    () => (): Date | null => {
      if (!anchor.current) return null;
      return new Date(anchor.current.game + (Date.now() - anchor.current.wall));
    },
    [],
  );

  return { gameTimeMs: data ?? null, getGameTime };
}

/* -------------------------------------------------------------------------- */

export function useTimetable(server: string | null, trainNumber: string | null) {
  const { data, error, isLoading } = useSWR(
    server && trainNumber ? ['timetable', server, trainNumber] : null,
    ([, code, train]) => fetchTimetable(code, train),
    { ...swrOptions, refreshInterval: 0, revalidateOnMount: true },
  );

  return { timetable: data ?? null, error, isLoading };
}

/* -------------------------------------------------------------------------- */

/**
 * Normalised timetable + live delay estimate for one train, shared between
 * the side-panel view and the full-screen single-train live view so the two
 * don't drift out of sync with duplicated logic.
 */
export function useTrainProgress(
  serverCode: string | null,
  train: Train | null,
  getGameTime: () => Date | null,
) {
  const { timetable: rawTimetable, isLoading: timetableLoading } = useTimetable(
    serverCode,
    train?.number ?? null,
  );

  const timetable = useMemo(
    () => (rawTimetable ? normalizeTimetable(rawTimetable, train?.timetableIndex ?? 0) : null),
    [rawTimetable, train?.timetableIndex],
  );

  const delay = useMemo(() => {
    const gameTime = getGameTime();
    if (!timetable || !train || !gameTime) return null;
    return computeDelay(timetable, train.timetableIndex, gameTime);
  }, [timetable, train, getGameTime]);

  // The API has no per-stop delay history, only "current delay at the last
  // passed point" — so we build the history ourselves: every live estimate
  // gets recorded under the stop it was measured against, and once the train
  // moves on to the next point that entry stops being overwritten, i.e. it
  // becomes "what the delay was recorded as when passing this stop". Cleared
  // whenever this is pointed at a different train.
  const delayHistoryRef = useRef(new Map<number, Delay>());
  useEffect(() => {
    delayHistoryRef.current = new Map();
  }, [train?.id]);
  useEffect(() => {
    if (delay && train) delayHistoryRef.current.set(train.timetableIndex, delay);
  }, [delay, train]);

  return {
    timetable,
    rawTimetable,
    timetableLoading,
    delay,
    // A deliberately mutable, append-only log (see above): readers re-render
    // with every poll anyway, and copying it into state would double renders.
    // eslint-disable-next-line react-hooks/refs
    delayHistory: delayHistoryRef.current,
  };
}

/* -------------------------------------------------------------------------- */

/**
 * Batched Steam profile resolution.
 *
 * Ids are sorted into the cache key so any set of the same ids hits one entry,
 * and profiles are cached for an hour — display names change rarely.
 */
export function useSteamProfiles(steamIds: (string | null | undefined)[]) {
  const key = useMemo(() => {
    const unique = [...new Set(steamIds.filter((id): id is string => Boolean(id)))].sort();
    return unique.length > 0 ? unique : null;
  }, [steamIds]);

  const { data, isLoading } = useSWR(
    key ? ['steam', key.join(',')] : null,
    () => fetchSteamProfiles(key!),
    { ...swrOptions, refreshInterval: 0, dedupingInterval: 3_600_000 },
  );

  const byId = useMemo(() => {
    const map = new Map<string, SteamProfile>();
    for (const profile of data ?? []) map.set(profile.steamId, profile);
    return map;
  }, [data]);

  return { profiles: byId, isLoading };
}
