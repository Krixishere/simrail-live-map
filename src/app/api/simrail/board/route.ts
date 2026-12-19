import { NextResponse } from 'next/server';
import { RESOURCES, SERVER_CODE_PATTERN } from '@/lib/simrail/endpoints';
import { buildStationBoard } from '@/lib/simrail/board';
import type { RawTimetable } from '@/lib/simrail/types';

/**
 * One station's departure/arrival board.
 *
 * Downloads the server's full timetable set (edge-cached for the timetable
 * TTL, so many viewers share one upstream request) and returns only the
 * entries touching `station` — see `lib/simrail/board.ts`. A static segment,
 * so it takes precedence over the `[resource]` proxy next to it.
 */

export const dynamic = 'force-dynamic';

const UPSTREAM_TIMEOUT_MS = 15_000;
/** Station names: letters (any script), digits, spaces and a little punctuation. */
const STATION_PATTERN = /^[\p{L}\p{N} .()'-]{1,80}$/u;
/** Cached board lifetime; timetables change only when trains spawn. */
const BOARD_TTL = 60;

export async function GET(request: Request): Promise<Response> {
  const params = new URL(request.url).searchParams;
  const server = params.get('server');
  const station = params.get('station');

  if (!server || !SERVER_CODE_PATTERN.test(server)) {
    return NextResponse.json({ error: 'Missing or malformed "server"' }, { status: 400 });
  }
  if (!station || !STATION_PATTERN.test(station)) {
    return NextResponse.json({ error: 'Missing or malformed "station"' }, { status: 400 });
  }

  const upstreamParams = new URLSearchParams({ server });
  const upstreamUrl = RESOURCES.timetable.build(upstreamParams);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);

  try {
    const upstream = await fetch(upstreamUrl, {
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'simrail-live-map (+https://github.com/)',
      },
      cf: { cacheTtl: RESOURCES.timetable.ttl, cacheEverything: true },
      cache: 'no-store',
    } as RequestInit);

    if (!upstream.ok) {
      return NextResponse.json({ error: `Upstream responded ${upstream.status}` }, { status: 502 });
    }

    const timetables = (await upstream.json()) as RawTimetable[];
    const board = buildStationBoard(Array.isArray(timetables) ? timetables : [], station);

    return NextResponse.json(board, {
      headers: {
        'Cache-Control': 'no-store',
        'CDN-Cache-Control': `public, s-maxage=${BOARD_TTL}, stale-while-revalidate=${BOARD_TTL * 4}`,
      },
    });
  } catch (error) {
    const aborted = error instanceof Error && error.name === 'AbortError';
    return NextResponse.json(
      { error: aborted ? 'Upstream timed out' : 'Upstream request failed' },
      { status: aborted ? 504 : 502 },
    );
  } finally {
    clearTimeout(timeout);
  }
}
