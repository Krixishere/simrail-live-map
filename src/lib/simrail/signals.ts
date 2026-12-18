import type { DerivedSignal, LatLng, SignalAspect, Train, TrainSignalRef } from './types';
import type { Dictionary } from '@/lib/i18n/types';
import { isValidPosition, projectPoint } from './geo';
import { lookupStaticSignal } from './staticSignals';

/**
 * Sentinel returned by `SignalInFrontSpeed` meaning "line speed, no
 * restriction". It is not a real speed — rendering it as 32767 km/h is the
 * single most common bug in SimRail integrations.
 */
export const VMAX_SENTINEL = 32767;

/**
 * Maps an indicated speed onto a signal aspect.
 *
 * The public API does not expose lamp states, only the speed the next signal
 * indicates to the approaching train. The breakpoints below are the standard
 * PKP speed-restriction classes (40 / 50 / 60 / 80 / 100 / 130 km/h) rather than an
 * invented scale — 50 gets its own exact-match branch because it is a distinct
 * operational class from "anything up to 60", not a rounding of it. Values
 * that don't land on a known class (rare, and above 130) fall back to
 * `unknown` rather than being misclassified as clear or restricted.
 */
export function aspectFromSpeed(rawSpeed: number | null | undefined): SignalAspect {
  if (rawSpeed === null || rawSpeed === undefined || !Number.isFinite(rawSpeed)) return 'unknown';
  if (rawSpeed === VMAX_SENTINEL) return 'clear';
  if (rawSpeed <= 0) return 'stop';
  if (rawSpeed <= 40) return 'limit40';
  if (rawSpeed === 50) return 'limit50';
  if (rawSpeed <= 60) return 'limit60';
  // 80 km/h appeared as its own signalled class in a 2026 game update.
  if (rawSpeed === 80) return 'limit80';
  if (rawSpeed <= 100) return 'limit100';
  if (rawSpeed <= 130) return 'limit130';
  return 'unknown';
}

/** Worst-to-best ordering, used to prioritise which signal wins the map dot. */
export const ASPECT_SEVERITY: Record<SignalAspect, number> = {
  stop: 0,
  limit40: 1,
  limit50: 2,
  limit60: 3,
  limit80: 4,
  limit100: 5,
  limit130: 6,
  clear: 7,
  unknown: 8,
};

export function speedLimitFromRaw(rawSpeed: number | null | undefined): number | null {
  if (rawSpeed === null || rawSpeed === undefined) return null;
  if (rawSpeed === VMAX_SENTINEL) return null;
  return rawSpeed;
}

/**
 * Colour is the only presentational fact that lives here; user-facing wording
 * comes from the active dictionary via `aspectText`. `label` is an English
 * fallback used for `aria-label` and other non-translated contexts.
 */
export const ASPECT_META: Record<SignalAspect, { label: string; color: string }> = {
  clear: { label: 'Clear', color: '#22c55e' },
  limit130: { label: '130 km/h', color: '#a3e635' },
  limit100: { label: '100 km/h', color: '#84cc16' },
  limit80: { label: '80 km/h', color: '#c5c90f' },
  limit60: { label: '60 km/h', color: '#eab308' },
  limit50: { label: '50 km/h', color: '#f59e0b' },
  limit40: { label: '40 km/h', color: '#f97316' },
  stop: { label: 'Stop', color: '#ef4444' },
  unknown: { label: 'Unknown', color: '#71717a' },
};

/** Resolves an aspect's translated name and description. */
export function aspectText(
  aspect: SignalAspect,
  t: Dictionary,
): { label: string; description: string; color: string } {
  const map = {
    clear: [t.signal.clear, t.signal.clearDesc],
    limit130: [t.signal.limit130, t.signal.limit130Desc],
    limit100: [t.signal.limit100, t.signal.limit100Desc],
    limit80: [t.signal.limit80, t.signal.limit80Desc],
    limit60: [t.signal.limit60, t.signal.limit60Desc],
    limit50: [t.signal.limit50, t.signal.limit50Desc],
    limit40: [t.signal.limit40, t.signal.limit40Desc],
    stop: [t.signal.stop, t.signal.stopDesc],
    unknown: [t.signal.unknown, t.signal.unknownDesc],
  } as const satisfies Record<SignalAspect, readonly [string, string]>;

  const [label, description] = map[aspect];
  return { label, description, color: ASPECT_META[aspect].color };
}

/** Parses `"L447_207@15582,911337,8"` into a stable id and a readable label. */
export function parseSignalRef(
  signalInFront: string | null,
  distance: number | null,
  rawSpeed: number | null,
): TrainSignalRef | null {
  if (!signalInFront) return null;

  const label = signalInFront.split('@')[0] ?? signalInFront;

  return {
    id: signalInFront,
    label,
    distance: Number.isFinite(distance ?? NaN) ? distance : null,
    rawSpeed: rawSpeed ?? null,
    aspect: aspectFromSpeed(rawSpeed),
    speedLimit: speedLimitFromRaw(rawSpeed),
  };
}

/**
 * Builds the map's signal layer from every train's "next signal" reading.
 *
 * Position comes from the vendored static table (`staticSignals.ts`) when the
 * signal's label is in it — real coverage, but not exhaustive (see that
 * module's note). Otherwise it falls back to the original estimate: projecting
 * `DistanceToSignalInFront` forward along the observing train's heading, which
 * needs two position samples before a bearing exists. When several trains
 * report the same signal, the closest observation wins for the estimated case
 * (smallest projection error) — irrelevant once a real position is known.
 */
export function deriveSignals(trains: Train[]): DerivedSignal[] {
  const byId = new Map<string, DerivedSignal>();

  for (const train of trains) {
    const ref = train.nextSignal;
    if (!ref) continue;

    const existing = byId.get(ref.id);
    if (existing?.positionSource === 'real') continue;
    if (existing && (existing.distance ?? Infinity) <= (ref.distance ?? Infinity)) {
      continue;
    }

    const real = lookupStaticSignal(ref.label);
    let position: LatLng | null = real;
    let positionSource: DerivedSignal['positionSource'] = real ? 'real' : null;

    if (!position && train.bearing !== null && ref.distance !== null && isValidPosition(train.position)) {
      position = projectPoint(train.position, train.bearing, ref.distance);
      positionSource = 'estimated';
    }

    byId.set(ref.id, {
      id: ref.id,
      label: ref.label,
      aspect: ref.aspect,
      speedLimit: ref.speedLimit,
      position,
      positionSource,
      observedByTrainId: train.id,
      observedByTrainNumber: train.number,
      distance: ref.distance,
    });
  }

  return [...byId.values()];
}

/** Formats an indicated speed for display, handling the Vmax sentinel. */
export function formatIndicatedSpeed(
  rawSpeed: number | null | undefined,
  t?: Dictionary,
): string {
  if (rawSpeed === null || rawSpeed === undefined) return '—';
  if (rawSpeed === VMAX_SENTINEL) return t ? t.signal.vmax : 'Vmax';
  if (rawSpeed <= 0) return t ? t.signal.stop : 'Stop';
  return `${Math.round(rawSpeed)} km/h`;
}
