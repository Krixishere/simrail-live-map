/**
 * Strict typings for the public SimRail API.
 * Reference: https://wiki.simrail.eu/API/API-Introduction
 *
 * The upstream schema is inconsistent between endpoints — most notably the
 * misspelled latitude/longitude keys, which differ per endpoint:
 *
 *   /trains-open          -> TrainData.Latititute  / TrainData.Longitute
 *   /stations-open        -> Latititude            / Longitude
 *   /train-positions-open -> Latitude              / Longitude
 *
 * These raw shapes are kept faithful to the wire format and normalised into the
 * domain models at the bottom of this file. Nothing outside `normalize.ts`
 * should ever touch a `Raw*` type.
 */

/* -------------------------------------------------------------------------- */
/*  Envelope                                                                  */
/* -------------------------------------------------------------------------- */

/**
 * Most `panel.simrail.eu:8084` endpoints wrap their payload. The
 * `api1.aws.simrail.eu:8082` endpoints (timetable, time, timezone) do NOT —
 * they return bare values. Do not assume this envelope generically.
 */
export interface SimRailEnvelope<T> {
  result: boolean;
  data: T;
  count?: number;
  description?: string;
}

/* -------------------------------------------------------------------------- */
/*  Servers                                                                   */
/* -------------------------------------------------------------------------- */

export interface RawServer {
  ServerCode: string;
  ServerName: string;
  ServerRegion: string;
  IsActive: boolean;
  id: string;
}

export interface Server {
  id: string;
  code: string;
  name: string;
  region: string;
  isActive: boolean;
}

/* -------------------------------------------------------------------------- */
/*  Stations                                                                  */
/* -------------------------------------------------------------------------- */

export interface RawDispatchedBy {
  ServerCode: string;
  SteamId: string;
}

export interface RawStation {
  Name: string;
  Prefix: string;
  DifficultyLevel: number;
  /** Upstream typo — sic. */
  Latititude: number;
  Longitude: number;
  MainImageURL: string;
  AdditionalImage1URL: string;
  AdditionalImage2URL: string;
  DispatchedBy: RawDispatchedBy[];
  id: string;
}

export interface Station {
  id: string;
  name: string;
  prefix: string;
  /** 1–5, as surfaced in-game. */
  difficulty: number;
  position: LatLng;
  images: {
    main: string | null;
    additional: string[];
  };
  /**
   * SteamID64 of the human dispatcher, or `null` when the signal box is run by
   * the AI. `DispatchedBy` is an array upstream but is scoped to one server, so
   * at most one entry is relevant.
   */
  dispatcherSteamId: string | null;
  isPlayerDispatched: boolean;
}

/* -------------------------------------------------------------------------- */
/*  Trains                                                                    */
/* -------------------------------------------------------------------------- */

export interface RawTrainData {
  ControlledBySteamID: string | null;
  /**
   * Undocumented on the wiki but present in live responses. Xbox players have
   * this set and `ControlledBySteamID` null — treating "no SteamID" as "bot"
   * misclassifies them.
   */
  ControlledByXboxID?: string | null;
  /** `true` = rendered on the map but outside the playable area. */
  InBorderStationArea: boolean;
  /** Upstream typo — sic. */
  Latititute: number;
  /** Upstream typo — sic. */
  Longitute: number;
  Velocity: number;
  /** Opaque signal identifier, e.g. `"L447_207@15582,911337,8"`. */
  SignalInFront: string | null;
  DistanceToSignalInFront: number | null;
  /**
   * Speed indicated by the next signal, in km/h.
   * `32767` is a sentinel meaning "line speed / no restriction" — it is NOT a
   * literal speed. `0` means the signal is at danger.
   */
  SignalInFrontSpeed: number | null;
  /** Index of the last timetable entry the train has passed. */
  VDDelayedTimetableIndex: number;
  /** Undocumented; DLC map packs the train requires. */
  RequiredMapDLCs?: number[][] | null;
}

export type RawTrainType = 'bot' | 'user';

export interface RawTrain {
  TrainNoLocal: string;
  TrainName: string;
  StartStation: string;
  EndStation: string;
  Vehicles: string[];
  ServerCode: string;
  TrainData: RawTrainData;
  id: string;
  Type: RawTrainType;
}

export interface RawTrainPosition {
  id: string;
  Latitude: number;
  Longitude: number;
  Velocity: number;
}

export interface Train {
  id: string;
  /** Train number as displayed in-game, e.g. `"14141"`. */
  number: string;
  name: string;
  startStation: string;
  endStation: string;
  vehicles: string[];
  serverCode: string;
  isPlayer: boolean;
  driverSteamId: string | null;
  /** Set instead of `driverSteamId` when the driver plays on Xbox. */
  driverXboxId: string | null;
  position: LatLng;
  /** km/h. Negative values from the API are clamped to 0. */
  velocity: number;
  inBorderStationArea: boolean;
  timetableIndex: number;
  nextSignal: TrainSignalRef | null;
  /** Heading in degrees (0 = north), derived from consecutive samples. */
  bearing: number | null;
  /**
   * Epoch ms of the first sample this page saw the train standing still, or
   * `null` while it moves. The API has no such field; see `trackStops`.
   */
  stoppedSince: number | null;
  /**
   * True when the stop began between two consecutive samples this page saw,
   * so `stoppedSince` is accurate to one poll. False when the train was
   * already standing when first seen (page just opened, tab was hidden): the
   * real stop is at least that long.
   */
  stoppedSinceExact: boolean;
}

export interface TrainSignalRef {
  /** Raw upstream identifier, used as the signal's stable key. */
  id: string;
  /** Human-readable part before the `@`, e.g. `"L447_207"`. */
  label: string;
  /** Metres to the signal, or `null` when unknown. */
  distance: number | null;
  /** Raw indicated speed, sentinel included. */
  rawSpeed: number | null;
  aspect: SignalAspect;
  /** `null` when the aspect is "clear" (no restriction). */
  speedLimit: number | null;
}

/* -------------------------------------------------------------------------- */
/*  Signals                                                                   */
/* -------------------------------------------------------------------------- */

/**
 * The public API never exposes a signal's actual lamp configuration. It only
 * reports, per train, the speed the *next* signal indicates. These aspects are
 * therefore derived from `SignalInFrontSpeed` — see `signals.ts`.
 */
/**
 * Signal aspect, derived from the speed a train's next signal indicates to it.
 *
 * The thresholds (0, 40, 50, 60, 80, 100, 130, and the 32767 "line speed" sentinel)
 * are the standard PKP speed-restriction classes, not an invented scale — see
 * `aspectFromSpeed` in `signals.ts` for the exact breakpoints.
 */
export type SignalAspect =
  | 'stop' // 0 km/h
  | 'limit40'
  | 'limit50'
  | 'limit60'
  | 'limit80'
  | 'limit100'
  | 'limit130'
  | 'clear' // 32767 sentinel — line speed, no restriction
  | 'unknown'; // no reading, or a value outside the classes above

export interface DerivedSignal {
  id: string;
  label: string;
  aspect: SignalAspect;
  speedLimit: number | null;
  /**
   * Real position from the vendored static signal table when the label
   * matches one, otherwise projected from the observing train's heading and
   * distance (`null` until the train's bearing is known). See `positionSource`.
   */
  position: LatLng | null;
  /** Whether `position` came from the real dataset or was estimated. */
  positionSource: 'real' | 'estimated' | null;
  /** Train the reading came from. */
  observedByTrainId: string;
  observedByTrainNumber: string;
  distance: number | null;
}

/* -------------------------------------------------------------------------- */
/*  Timetable                                                                 */
/* -------------------------------------------------------------------------- */

export type StopType = 'NoStopOver' | 'CommercialStop' | 'NoncommercialStop';

export interface RawTimetableEntry {
  nameOfPoint: string;
  nameForPerson: string;
  pointId: string;
  supervisedBy: string | null;
  radioChanels: string;
  displayedTrainNumber: string;
  /** `"YYYY-MM-DD HH:mm:ss"` in the server's local (in-game) time, or null. */
  arrivalTime: string | null;
  departureTime: string | null;
  stopType: StopType;
  line: number;
  platform: string | null;
  track: number | null;
  trainType: string;
  mileage: number;
  maxSpeed: number;
  stationCategory: string | null;
}

export interface RawTimetable {
  trainNoLocal: string;
  trainNoInternational: string;
  trainName: string;
  startStation: string;
  startsAt: string;
  endStation: string;
  endsAt: string;
  locoType: string;
  trainLength: number;
  trainWeight: number;
  continuesAs: string;
  timetable: RawTimetableEntry[];
}

export interface TimetableStop {
  index: number;
  name: string;
  displayName: string;
  pointId: string;
  supervisedBy: string | null;
  arrival: Date | null;
  departure: Date | null;
  stopType: StopType;
  line: number;
  platform: string | null;
  track: number | null;
  mileage: number;
  maxSpeed: number;
  /** True once the train's `timetableIndex` has moved past this stop. */
  passed: boolean;
  isCurrent: boolean;
}

export interface Timetable {
  trainNumber: string;
  trainName: string;
  startStation: string;
  endStation: string;
  startsAt: string;
  endsAt: string;
  locoType: string;
  length: number;
  weight: number;
  continuesAs: string | null;
  stops: TimetableStop[];
}

/* -------------------------------------------------------------------------- */
/*  Steam                                                                     */
/* -------------------------------------------------------------------------- */

export interface SteamProfile {
  steamId: string;
  name: string;
  avatar: string | null;
  profileUrl: string | null;
}

/* -------------------------------------------------------------------------- */
/*  Shared                                                                    */
/* -------------------------------------------------------------------------- */

export interface LatLng {
  lat: number;
  lng: number;
}

export interface Delay {
  /** Minutes. Negative = ahead of schedule. */
  minutes: number;
  status: 'early' | 'on-time' | 'minor' | 'major';
  /** Timetable point the delay was measured against. */
  reference: string;
}

/** Discriminated result used by the proxy so failures are never thrown away. */
export type ApiResult<T> = { ok: true; data: T } | { ok: false; error: string; status: number };
