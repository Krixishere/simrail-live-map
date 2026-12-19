import type {
  Delay,
  LatLng,
  RawServer,
  RawStation,
  RawTimetable,
  RawTrain,
  RawTrainPosition,
  Server,
  Station,
  Timetable,
  TimetableStop,
  Train,
} from './types';
import { bearingDegrees, distanceMeters, isValidPosition } from './geo';
import { parseSignalRef } from './signals';

/**
 * The only module allowed to read `Raw*` shapes. Everything downstream works
 * with the normalised domain models, which use consistent, correctly spelled
 * field names.
 */

export function normalizeServer(raw: RawServer): Server {
  return {
    id: raw.id,
    code: raw.ServerCode,
    name: raw.ServerName,
    region: raw.ServerRegion,
    isActive: raw.IsActive,
  };
}

export function normalizeStation(raw: RawStation, serverCode: string): Station {
  const dispatcher = raw.DispatchedBy?.find((d) => d.ServerCode === serverCode) ?? null;
  // A present-but-empty SteamId means "bot", same as an absent entry.
  const steamId = dispatcher?.SteamId?.trim() || null;

  const additional = [raw.AdditionalImage1URL, raw.AdditionalImage2URL].filter(
    (url): url is string => Boolean(url),
  );

  return {
    id: raw.id,
    name: raw.Name,
    prefix: raw.Prefix,
    difficulty: raw.DifficultyLevel,
    position: { lat: raw.Latititude, lng: raw.Longitude },
    images: { main: raw.MainImageURL || null, additional },
    dispatcherSteamId: steamId,
    isPlayerDispatched: steamId !== null,
  };
}

/**
 * Raw `/trains-open` entry → `Train`.
 *
 * `bearing` is left `null` here: the API has no heading field, and this
 * payload's coordinates can lag the faster `/positions` poll by several
 * seconds, so measuring a heading against them made trains briefly point
 * backwards on every refresh. `useTrains` derives headings from one
 * consistent position stream instead (see `trackHeadings`).
 */
export function normalizeTrain(raw: RawTrain): Train {
  const d = raw.TrainData;
  const position: LatLng = { lat: d.Latititute, lng: d.Longitute };

  const steamId = d.ControlledBySteamID?.trim() || null;
  const xboxId = d.ControlledByXboxID?.trim() || null;

  return {
    id: raw.id,
    number: raw.TrainNoLocal,
    name: raw.TrainName,
    startStation: raw.StartStation,
    endStation: raw.EndStation,
    vehicles: raw.Vehicles ?? [],
    serverCode: raw.ServerCode,
    isPlayer: raw.Type === 'user' || steamId !== null || xboxId !== null,
    driverSteamId: steamId,
    driverXboxId: xboxId,
    position,
    velocity: Math.max(0, Math.round(d.Velocity ?? 0)),
    inBorderStationArea: d.InBorderStationArea,
    timetableIndex: d.VDDelayedTimetableIndex,
    nextSignal: parseSignalRef(d.SignalInFront, d.DistanceToSignalInFront, d.SignalInFrontSpeed),
    bearing: null,
    stoppedSince: null,
    stoppedSinceExact: false,
  };
}

/**
 * Folds the lightweight `/positions` payload onto already-normalised trains.
 *
 * `/trains-open` is heavy and slow-moving; `/train-positions-open` is small and
 * safe to poll aggressively. Both are keyed by the same `id`.
 */
export function applyPositions(trains: Train[], positions: RawTrainPosition[]): Train[] {
  const byId = new Map(positions.map((p) => [p.id, p]));

  return trains.map((train) => {
    const update = byId.get(train.id);
    if (!update) return train;
    return {
      ...train,
      position: { lat: update.Latitude, lng: update.Longitude },
      velocity: Math.max(0, Math.round(update.Velocity)),
    };
  });
}

/** When this page first saw each standing train stop. */
export interface StopState {
  /** Sample time of the previous call, to tell a continuous feed from a gap. */
  lastSampleAt: number | null;
  stops: Map<string, { since: number; exact: boolean }>;
  /** Trains present in the previous sample, moving or not. */
  seen: Set<string>;
}

export const EMPTY_STOP_STATE: StopState = { lastSampleAt: null, stops: new Map(), seen: new Set() };

/** Below this a train counts as standing (velocities arrive rounded to km/h). */
const STOPPED_KMH = 1;

/**
 * Tracks how long each train has been standing still.
 *
 * Pure, like `trackHeadings`: `sampleAt` is when the data was fetched. A stop
 * is exact only if the previous sample was recent (no hidden-tab gap) and
 * showed the train; otherwise the train may have stopped earlier, unseen.
 */
export function trackStops(
  trains: Train[],
  previous: StopState,
  sampleAt: number,
  maxGapMs: number,
): { trains: Train[]; state: StopState } {
  const continuous =
    previous.lastSampleAt !== null && sampleAt - previous.lastSampleAt <= maxGapMs;
  const stops = new Map<string, { since: number; exact: boolean }>();
  const seen = new Set<string>();

  const out = trains.map((train) => {
    seen.add(train.id);
    if (train.velocity >= STOPPED_KMH) {
      return train.stoppedSince === null ? train : { ...train, stoppedSince: null, stoppedSinceExact: false };
    }
    const entry = previous.stops.get(train.id) ?? {
      since: sampleAt,
      exact: continuous && previous.seen.has(train.id),
    };
    stops.set(train.id, entry);
    return { ...train, stoppedSince: entry.since, stoppedSinceExact: entry.exact };
  });

  return { trains: out, state: { lastSampleAt: sampleAt, stops, seen } };
}

/** Where a train's current heading was measured from. */
export interface HeadingState {
  anchor: LatLng;
  bearing: number | null;
}

/**
 * Travel below this is dominated by coordinate noise (and by a stopped train
 * rocking at a platform), so the heading is held until the train has moved
 * this far from where the last heading was measured.
 */
const HEADING_MIN_TRAVEL_M = 15;

/**
 * Derives each train's heading from its movement.
 *
 * Measuring from a fixed anchor rather than from the previous sample means a
 * train creeping along at walking pace still gets a heading once it has gone
 * far enough, and a jittering one never flips around. Pure: returns the
 * trains with `bearing` filled in plus the state to keep for the next call.
 */
export function trackHeadings(
  trains: Train[],
  previous: ReadonlyMap<string, HeadingState>,
): { trains: Train[]; state: Map<string, HeadingState> } {
  const state = new Map<string, HeadingState>();
  const out = trains.map((train) => {
    const before = previous.get(train.id);
    let entry: HeadingState;
    if (!before || !isValidPosition(before.anchor)) {
      entry = { anchor: train.position, bearing: null };
    } else if (distanceMeters(before.anchor, train.position) >= HEADING_MIN_TRAVEL_M) {
      entry = { anchor: train.position, bearing: bearingDegrees(before.anchor, train.position) };
    } else {
      entry = before;
    }
    state.set(train.id, entry);
    return entry.bearing === train.bearing ? train : { ...train, bearing: entry.bearing };
  });
  return { trains: out, state };
}

/** `"2024-01-05 20:25:00"` → Date. The API omits any timezone designator. */
function parseGameTime(value: string | null): Date | null {
  if (!value) return null;
  const normalized = value.trim().replace(' ', 'T');
  const date = new Date(`${normalized}Z`);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function normalizeTimetable(raw: RawTimetable, currentIndex: number): Timetable {
  const stops: TimetableStop[] = raw.timetable.map((entry, index) => ({
    index,
    name: entry.nameOfPoint,
    displayName: entry.nameForPerson || entry.nameOfPoint,
    pointId: entry.pointId,
    supervisedBy: entry.supervisedBy?.trim() || null,
    arrival: parseGameTime(entry.arrivalTime),
    departure: parseGameTime(entry.departureTime),
    stopType: entry.stopType,
    line: entry.line,
    platform: entry.platform?.trim() || null,
    track: entry.track,
    mileage: entry.mileage,
    maxSpeed: entry.maxSpeed,
    passed: index < currentIndex,
    isCurrent: index === currentIndex,
  }));

  return {
    trainNumber: raw.trainNoLocal,
    trainName: raw.trainName,
    startStation: raw.startStation,
    endStation: raw.endStation,
    startsAt: raw.startsAt,
    endsAt: raw.endsAt,
    locoType: raw.locoType,
    length: raw.trainLength,
    weight: raw.trainWeight,
    continuesAs: raw.continuesAs?.trim() || null,
    stops,
  };
}

/**
 * Estimates delay by comparing in-game time against the schedule at the last
 * timetable point the train passed.
 *
 * The API has no delay field, so this is the standard community derivation. It
 * is only as good as `VDDelayedTimetableIndex`, which advances when a point is
 * passed — expect it to read 0 for a train sitting at its origin.
 */
export function computeDelay(
  timetable: Timetable,
  timetableIndex: number,
  gameTime: Date,
): Delay | null {
  const stop = timetable.stops[timetableIndex] ?? timetable.stops.at(-1);
  if (!stop) return null;

  const scheduled = stop.departure ?? stop.arrival;
  if (!scheduled) return null;

  const minutes = Math.round((gameTime.getTime() - scheduled.getTime()) / 60_000);

  let status: Delay['status'];
  if (minutes < -1) status = 'early';
  else if (minutes <= 1) status = 'on-time';
  else if (minutes <= 5) status = 'minor';
  else status = 'major';

  return { minutes, status, reference: stop.displayName };
}

/** Strips the `"EN57/EN57-1796"` folder prefix down to `"EN57-1796"`. */
export function formatVehicle(vehicle: string): string {
  const parts = vehicle.split('/');
  return parts.at(-1) ?? vehicle;
}

/** Best-effort traction unit name for a train, used as a subtitle. */
export function primaryVehicle(vehicles: string[]): string | null {
  const first = vehicles[0];
  return first ? formatVehicle(first) : null;
}
