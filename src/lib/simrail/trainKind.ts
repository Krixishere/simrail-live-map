import type { VehicleInfo } from './vehicles';

/**
 * What kind of train this is, read from SimRail's `TrainName`.
 *
 * SimRail uses PKP PLK's three-letter category codes (`EIJ`, `MPE`, `ROJ`,
 * `TME`, `LTE`…). The first letter is the service class, the second narrows
 * it down. The third letter only describes how the train is formed, and the
 * consist already shows that, so it is not read here.
 *
 * When the code is missing or unknown, the consist decides instead: a lone
 * locomotive is a light engine, wagons with cargo make a freight train.
 */
export type TrainKind =
  | 'express'
  | 'interregional'
  | 'regionalFast'
  | 'regional'
  | 'freight'
  | 'lightEngine'
  | 'empty'
  | 'other';

/** Colour of the kind's plate. Chosen to read on both themes. */
export const TRAIN_KIND_COLORS: Record<TrainKind, string> = {
  express: '#e8473f',
  interregional: '#f08a24',
  regionalFast: '#2bb3a3',
  regional: '#3aa65b',
  freight: '#8b7a66',
  lightEngine: '#8b5cf6',
  empty: '#64748b',
  other: '#64748b',
};

export function trainKind(code: string | null | undefined, consist: VehicleInfo[]): TrainKind {
  const c = (code ?? '').trim().toUpperCase();

  switch (c[0]) {
    case 'E':
      return 'express';
    case 'M':
      return 'interregional';
    case 'R':
      return c[1] === 'P' ? 'regionalFast' : 'regional';
    case 'T':
      return 'freight';
    case 'L':
      return 'lightEngine';
    case 'P':
      return 'empty';
  }

  if (consist.length > 0 && consist.every((v) => v.isTraction) && consist.length <= 2) {
    // Two coupled locomotives still run as a light engine; an EMU on its own
    // is a whole train, so only locomotives count here.
    if (consist.every((v) => v.category !== 'emu')) return 'lightEngine';
  }
  if (consist.some((v) => v.cargo || (!v.isTraction && v.category !== 'passenger-car'))) {
    return 'freight';
  }
  return 'other';
}

/* -------------------------------------------------------------------------- */

/** Consecutive identical vehicles, shown as one row: "28× Eaos, coal". */
export interface ConsistGroup {
  key: string;
  vehicle: VehicleInfo;
  count: number;
  /** Sum of the group's load in tonnes, `null` when none of them encodes one. */
  load: number | null;
  /** Position of the first vehicle in the train, from 1. */
  from: number;
}

export function groupConsist(consist: VehicleInfo[]): ConsistGroup[] {
  const groups: ConsistGroup[] = [];

  consist.forEach((vehicle, index) => {
    const key = [
      vehicle.typeCode,
      vehicle.spec?.designation ?? '',
      vehicle.cargo?.kind ?? '',
      vehicle.cargo?.detail ?? '',
      vehicle.loadWeight === 0 ? 'empty' : 'loaded',
    ].join('|');
    const last = groups.at(-1);

    // Traction units are listed one by one: each has its own number and it
    // matters which one leads.
    if (last && last.key === key && !vehicle.isTraction) {
      last.count += 1;
      if (vehicle.loadWeight !== null) last.load = (last.load ?? 0) + vehicle.loadWeight;
      return;
    }

    groups.push({ key, vehicle, count: 1, load: vehicle.loadWeight, from: index + 1 });
  });

  return groups;
}

/** Typical lengths when a vehicle is not in the spec table, in metres. */
const FALLBACK_LENGTH: Record<VehicleInfo['category'], number> = {
  emu: 60,
  'electric-loco': 17,
  'diesel-loco': 14,
  'passenger-car': 24.5,
  'open-wagon': 14,
  hopper: 13.5,
  'flat-wagon': 19.7,
  'tank-wagon': 12.3,
  'freight-car': 14,
  unknown: 14,
};

export function vehicleLength(vehicle: VehicleInfo): number {
  return vehicle.spec?.length ?? FALLBACK_LENGTH[vehicle.category];
}

export interface ConsistTotals {
  length: number;
  /** Tare plus load, in tonnes. */
  mass: number;
  /** True when every vehicle was in the spec table, so the sums are exact. */
  exact: boolean;
  wagons: number;
  traction: number;
}

export function consistTotals(consist: VehicleInfo[]): ConsistTotals {
  let length = 0;
  let mass = 0;
  let exact = true;
  let traction = 0;

  for (const vehicle of consist) {
    length += vehicleLength(vehicle);
    if (vehicle.spec) mass += vehicle.spec.weight;
    else exact = false;
    mass += vehicle.loadWeight ?? 0;
    if (vehicle.isTraction) traction += 1;
  }

  return { length, mass, exact, traction, wagons: consist.length - traction };
}
