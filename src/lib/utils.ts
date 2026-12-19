import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

/** `"HH:mm"` from a Date, using UTC because game times carry no real offset. */
export function formatTime(date: Date | null): string {
  if (!date) return '—';
  return `${String(date.getUTCHours()).padStart(2, '0')}:${String(date.getUTCMinutes()).padStart(2, '0')}`;
}

/** `"+4′"` / `"-2′"` / `"0′"` — signed, compact, for delay chips. */
export function formatDelay(minutes: number): string {
  if (minutes === 0) return '0′';
  return `${minutes > 0 ? '+' : ''}${minutes}′`;
}

export function formatDistance(meters: number | null): string {
  if (meters === null || !Number.isFinite(meters)) return '—';
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(2)} km`;
}

/** Compass point for a heading, e.g. 200° -> "SSW". */
export function compassPoint(bearing: number | null): string {
  if (bearing === null) return '—';
  const points = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
  return points[Math.round(bearing / 22.5) % 16] ?? '—';
}

/** Deterministic hue from a string — keeps a train's accent colour stable. */
export function hashHue(value: string): number {
  let hash = 0;
  for (let i = 0; i < value.length; i += 1) {
    hash = (hash << 5) - hash + value.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash) % 360;
}

export function initials(name: string): string {
  return name
    .split(/[\s_-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

/**
 * How long a train has been standing, e.g. `"7 min"`, `"1 h 05 min"`,
 * `"<1 min"`. Prefixed with `≥` when the stop started before this page could
 * see it (see `Train.stoppedSinceExact`).
 */
export function formatStoppedFor(since: number, exact: boolean, now: number): string {
  const minutes = Math.max(0, Math.floor((now - since) / 60_000));
  const text =
    minutes < 1
      ? '<1 min'
      : minutes < 60
        ? `${minutes} min`
        : `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')} min`;
  return exact || minutes < 1 ? text : `≥ ${text}`;
}
