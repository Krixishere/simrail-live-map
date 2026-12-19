import type { RawTimetable, StopType, Train } from './types';

/**
 * Station departure/arrival board.
 *
 * SimRail has no per-station board endpoint, only every train's full
 * timetable (`getAllTimetables`, several MB for a busy server). The
 * `/api/simrail/board` route downloads that once per edge-cache window and
 * keeps only what one station needs — `buildStationBoard` below, run on the
 * server — so the browser receives a few kB instead of the whole server's
 * timetables. `boardRows` then joins it with the live train list on the
 * client, which is what says where each train is right now and how late.
 */

export interface BoardEntry {
  /** Train number as the live API reports it (`TrainNoLocal`). */
  number: string;
  /** Category at this station, e.g. `EIJ`, `ROJ`, `TME`. */
  category: string;
  name: string;
  from: string;
  to: string;
  /** Raw in-game timestamps, `"YYYY-MM-DD HH:mm:ss"`, as the API gives them. */
  arrival: string | null;
  departure: string | null;
  platform: string | null;
  track: number | null;
  stopType: StopType;
  /**
   * Point the times refer to, when it isn't the station itself — a train that
   * only passes a halt or junction this post supervises.
   */
  point: string | null;
  /** Timetable index range covered by this station (inclusive). */
  firstIndex: number;
  lastIndex: number;
  /** In-game epoch ms of the timetable's first timed point. */
  t0: number | null;
  /**
   * Scheduled time at every timetable point, as minutes after `t0` (null
   * where the point has no time). Lets the client work out the train's
   * current delay from its live `timetableIndex` without downloading the
   * timetable.
   */
  times: (number | null)[];
}

export interface StationBoard {
  station: string;
  entries: BoardEntry[];
}

function normalize(name: string | null | undefined): string {
  return (name ?? '').normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();
}

function parse(value: string | null): number | null {
  if (!value) return null;
  const ms = Date.parse(`${value.trim().replace(' ', 'T')}Z`);
  return Number.isNaN(ms) ? null : ms;
}

const STOP_RANK: Record<StopType, number> = {
  CommercialStop: 2,
  NoncommercialStop: 1,
  NoStopOver: 0,
};

/** Server-side: one station's slice of every timetable. */
export function buildStationBoard(timetables: RawTimetable[], stationName: string): StationBoard {
  const target = normalize(stationName);
  const entries: BoardEntry[] = [];

  for (const tt of timetables) {
    const points = tt.timetable ?? [];
    // The station's own point first; failing that, the points its dispatcher
    // supervises (posts that control a stretch of line with several halts).
    let hits = points
      .map((entry, index) => ({ entry, index }))
      .filter(({ entry }) => normalize(entry.nameOfPoint) === target || normalize(entry.nameForPerson) === target);
    const own = hits.length > 0;
    if (!own) {
      hits = points
        .map((entry, index) => ({ entry, index }))
        .filter(({ entry }) => normalize(entry.supervisedBy) === target);
    }
    if (hits.length === 0) continue;

    const first = hits[0]!;
    const last = hits.at(-1)!;
    const best = hits.reduce((a, b) => (STOP_RANK[b.entry.stopType] > STOP_RANK[a.entry.stopType] ? b : a));
    const withPlatform = hits.find(({ entry }) => entry.platform?.trim() || entry.track);

    const base = points.map((p) => parse(p.departureTime) ?? parse(p.arrivalTime));
    const t0 = base.find((v) => v !== null) ?? null;

    entries.push({
      number: tt.trainNoLocal,
      category: best.entry.trainType || tt.trainName,
      name: tt.trainName,
      from: tt.startStation,
      to: tt.endStation,
      arrival: first.entry.arrivalTime ?? first.entry.departureTime,
      departure: last.entry.departureTime ?? last.entry.arrivalTime,
      platform: withPlatform?.entry.platform?.trim() || null,
      track: withPlatform?.entry.track ?? null,
      stopType: best.entry.stopType,
      point: own ? null : best.entry.nameForPerson || best.entry.nameOfPoint,
      firstIndex: first.index,
      lastIndex: last.index,
      t0,
      times: base.map((v) => (v === null || t0 === null ? null : Math.round((v - t0) / 60_000))),
    });
  }

  entries.sort((a, b) => (parse(a.arrival) ?? 0) - (parse(b.arrival) ?? 0));
  return { station: stationName, entries };
}

/* -------------------------------------------------------------------------- */
/*  Client side                                                               */
/* -------------------------------------------------------------------------- */

export type BoardMode = 'departures' | 'arrivals';

/**
 * `planned`    not on the server, or not yet started
 * `approaching` running, this station still ahead
 * `here`       between the station's first and last timetable point
 * `gone`       past the station
 */
export type BoardStatus = 'planned' | 'approaching' | 'here' | 'gone';

export interface BoardRow {
  entry: BoardEntry;
  train: Train | null;
  /** Scheduled time for this board (departure or arrival). */
  scheduled: Date;
  /** Scheduled time shifted by the current delay, when that is known. */
  expected: Date;
  /** Minutes; null when the train isn't running. */
  delay: number | null;
  status: BoardStatus;
  passing: boolean;
}

function scheduledAt(entry: BoardEntry, index: number): number | null {
  const t0 = entry.t0;
  const offset = entry.times[Math.min(index, entry.times.length - 1)];
  return t0 === null || offset === null || offset === undefined ? null : t0 + offset * 60_000;
}

/**
 * Board rows for one side of the board, soonest first. Trains that have
 * already left are kept only for `keepGoneMinutes` after their time, and at
 * most `keepGoneRows` of them, so the board shows what just happened without
 * filling up with history.
 */
export function boardRows(
  board: StationBoard,
  trains: Train[],
  gameTime: Date | null,
  mode: BoardMode,
  keepGoneMinutes = 10,
  keepGoneRows = 2,
): BoardRow[] {
  const live = new Map(trains.map((t) => [t.number, t]));
  const now = gameTime?.getTime() ?? null;
  const station = normalize(board.station);
  const rows: BoardRow[] = [];

  for (const entry of board.entries) {
    // A train starting here has no arrival; one ending here, no departure.
    if (mode === 'departures' && normalize(entry.to) === station) continue;
    if (mode === 'arrivals' && normalize(entry.from) === station) continue;

    const raw = mode === 'departures' ? (entry.departure ?? entry.arrival) : (entry.arrival ?? entry.departure);
    const scheduledMs = parse(raw);
    if (scheduledMs === null) continue;

    const train = live.get(entry.number) ?? null;
    let status: BoardStatus = 'planned';
    let delay: number | null = null;

    if (train) {
      const index = train.timetableIndex;
      if (index > entry.lastIndex) status = 'gone';
      else if (index >= entry.firstIndex) status = 'here';
      else status = 'approaching';

      // Same derivation as the train panel (`computeDelay`): game time against
      // the schedule at the last point passed. Early running isn't projected
      // forward — trains wait for their departure time.
      const ref = scheduledAt(entry, index);
      if (now !== null && ref !== null) delay = Math.round((now - ref) / 60_000);
    }

    const shift = delay !== null && delay > 0 && status !== 'gone' ? delay * 60_000 : 0;
    const expectedMs = scheduledMs + shift;

    if (status === 'gone' && now !== null && now - expectedMs > keepGoneMinutes * 60_000) continue;
    // Without a live train, hide what is long past by the clock alone.
    if (!train && now !== null && now - scheduledMs > keepGoneMinutes * 60_000) continue;

    rows.push({
      entry,
      train,
      scheduled: new Date(scheduledMs),
      expected: new Date(expectedMs),
      delay,
      status,
      passing: entry.stopType === 'NoStopOver',
    });
  }

  rows.sort((a, b) => a.expected.getTime() - b.expected.getTime());
  // Keep the board looking forward: only the last couple of trains that left.
  const gone = rows.filter((row) => row.status === 'gone');
  const drop = new Set(gone.slice(0, Math.max(0, gone.length - keepGoneRows)));
  return rows.filter((row) => !drop.has(row));
}
