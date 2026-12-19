import type {
  RawServer,
  RawStation,
  RawTimetable,
  RawTrain,
  RawTrainPosition,
  SimRailEnvelope,
  SteamProfile,
} from './types';
import type { StationBoard } from './board';

/**
 * Typed client for our own proxy. Never talks to SimRail directly — see
 * `src/app/api/simrail/[resource]/route.ts`.
 */

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

async function request<T>(path: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(path, { signal, headers: { Accept: 'application/json' } });

  if (!response.ok) {
    let detail = `Request failed (${response.status})`;
    try {
      const body = (await response.json()) as { error?: string };
      if (body.error) detail = body.error;
    } catch {
      /* non-JSON error body — keep the generic message */
    }
    throw new ApiError(detail, response.status);
  }

  return (await response.json()) as T;
}

/**
 * Unwraps the `{ result, data }` envelope used by the panel endpoints.
 * `result: false` is a soft failure upstream, not an HTTP error.
 */
function unwrap<T>(envelope: SimRailEnvelope<T>, resource: string): T {
  if (!envelope?.result) {
    throw new ApiError(envelope?.description ?? `SimRail rejected the ${resource} request`, 502);
  }
  return envelope.data;
}

const qs = (params: Record<string, string | undefined>): string => {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value) search.set(key, value);
  }
  const s = search.toString();
  return s ? `?${s}` : '';
};

export async function fetchServers(signal?: AbortSignal): Promise<RawServer[]> {
  const envelope = await request<SimRailEnvelope<RawServer[]>>('/api/simrail/servers', signal);
  return unwrap(envelope, 'servers');
}

export async function fetchStations(server: string, signal?: AbortSignal): Promise<RawStation[]> {
  const envelope = await request<SimRailEnvelope<RawStation[]>>(
    `/api/simrail/stations${qs({ server })}`,
    signal,
  );
  return unwrap(envelope, 'stations');
}

export async function fetchTrains(server: string, signal?: AbortSignal): Promise<RawTrain[]> {
  const envelope = await request<SimRailEnvelope<RawTrain[]>>(
    `/api/simrail/trains${qs({ server })}`,
    signal,
  );
  return unwrap(envelope, 'trains');
}

export async function fetchPositions(
  server: string,
  signal?: AbortSignal,
): Promise<RawTrainPosition[]> {
  // This endpoint omits `result` in practice, so treat a bare array as valid.
  const body = await request<SimRailEnvelope<RawTrainPosition[]> | RawTrainPosition[]>(
    `/api/simrail/positions${qs({ server })}`,
    signal,
  );
  return Array.isArray(body) ? body : (body.data ?? []);
}

/** In-game clock, as a Unix timestamp in milliseconds. */
export async function fetchGameTime(server: string, signal?: AbortSignal): Promise<number> {
  return request<number>(`/api/simrail/time${qs({ server })}`, signal);
}

/** UTC offset in whole hours. */
export async function fetchTimezone(server: string, signal?: AbortSignal): Promise<number> {
  return request<number>(`/api/simrail/timezone${qs({ server })}`, signal);
}

/** One station's slice of every timetable — see `lib/simrail/board.ts`. */
export async function fetchStationBoard(
  server: string,
  station: string,
  signal?: AbortSignal,
): Promise<StationBoard> {
  return request<StationBoard>(`/api/simrail/board${qs({ server, station })}`, signal);
}

/** Returns a bare array — this endpoint has no envelope. */
export async function fetchTimetable(
  server: string,
  train: string,
  signal?: AbortSignal,
): Promise<RawTimetable | null> {
  const body = await request<RawTimetable[]>(
    `/api/simrail/timetable${qs({ server, train })}`,
    signal,
  );
  return body?.[0] ?? null;
}

/**
 * `/api/steam` caps how many ids it will resolve in one call — Cloudflare
 * Workers limit outbound `fetch` calls per invocation, and the keyless
 * community-XML path behind that route makes one per id. Splitting a busy
 * server's full roster into chunks and firing them as separate requests
 * (each its own Worker invocation, each under that cap) resolves everyone
 * instead of silently truncating to the first N.
 */
const STEAM_CHUNK_SIZE = 40;

export async function fetchSteamProfiles(
  steamIds: string[],
  signal?: AbortSignal,
): Promise<SteamProfile[]> {
  if (steamIds.length === 0) return [];

  const chunks: string[][] = [];
  for (let i = 0; i < steamIds.length; i += STEAM_CHUNK_SIZE) {
    chunks.push(steamIds.slice(i, i + STEAM_CHUNK_SIZE));
  }

  const responses = await Promise.all(
    chunks.map((chunk) =>
      request<{ profiles: SteamProfile[] }>(`/api/steam?ids=${chunk.join(',')}`, signal),
    ),
  );

  return responses.flatMap((body) => body.profiles);
}
