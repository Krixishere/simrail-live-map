import type { LatLng, RawTimetable } from './types';

/**
 * Track geometry for drawing a selected train's route on the map.
 *
 * The SimRail API has no track geometry at all — only a timetable of named
 * points. `data/rail-routes.json` is vendored from `simrail/map-v2`
 * (AGPL-3.0, `packages/map/components/railData.json`): coordinates for ~270
 * timetable points plus an encoded polyline of the real track between every
 * pair of neighbouring points, generated from the SimRail wiki's map data.
 * Joining the two gives the path a train will actually take.
 *
 * The file is ~170 kB, so it is loaded lazily the first time a route is
 * needed, never as part of the initial bundle. Regions the game gained since
 * come from `data/rail-routes-extra.json` (see `mergeRailData`).
 */

/** `[lat, lng]` — the tuple Leaflet takes directly. */
export type Point = [number, number];

/**
 * `track`       real track geometry on the playable network
 * `unplayable`  real track, but on a section that isn't drivable in-game
 * `estimated`   no geometry known between these two points — a straight line
 */
export type RouteKind = 'track' | 'unplayable' | 'estimated';

export interface RoutePiece {
  kind: RouteKind;
  points: Point[];
}

/** A whole timetable resolved to one continuous polyline. */
export interface ResolvedRoute {
  points: Point[];
  /** Kind of the edge leaving `points[i]` — length `points.length - 1`. */
  edgeKind: RouteKind[];
  /** Timetable index of the stop each edge starts from — same length. */
  edgeStop: number[];
  destinationName: string;
}

export interface SplitRoute {
  passed: Point[];
  ahead: RoutePiece[];
  destination: Point;
  destinationName: string;
}

interface RailData {
  knownStations: string[];
  stations: Record<string, number[]>;
  segments: Record<string, string>;
  /** Per segment: `[startPointIndex, colourCode]` runs; 0 playable, 1 not, 2 no data. */
  segmentColors: Record<string, [number, number][]>;
}

interface LoadedRailData extends RailData {
  known: Set<string>;
}

let railDataPromise: Promise<LoadedRailData> | null = null;

/**
 * The vendored map-v2 data plus `rail-routes-extra.json`: regions added to
 * the game since (e.g. the Region Lubelski DLC), generated from the live API
 * and OpenStreetMap by `scripts/update-network.mjs`. The extra file only
 * adds stations and segments, so on any overlap the vendored data wins.
 */
export function mergeRailData(base: RailData, extra: Partial<RailData>): RailData {
  return {
    knownStations: [...new Set([...base.knownStations, ...(extra.knownStations ?? [])])],
    stations: { ...extra.stations, ...base.stations },
    segments: { ...extra.segments, ...base.segments },
    segmentColors: { ...extra.segmentColors, ...base.segmentColors },
  };
}

export function loadRailData(): Promise<LoadedRailData> {
  railDataPromise ??= Promise.all([
    import('./data/rail-routes.json'),
    import('./data/rail-routes-extra.json'),
  ])
    .then(([baseMod, extraMod]) => {
      const data = mergeRailData(
        (baseMod.default ?? baseMod) as unknown as RailData,
        (extraMod.default ?? extraMod) as unknown as Partial<RailData>,
      );
      return { ...data, known: new Set(data.knownStations) };
    })
    .catch((error: unknown) => {
      // Let a later selection retry rather than caching the failure forever.
      railDataPromise = null;
      throw error;
    });
  return railDataPromise;
}

function normalizeName(name: string): string {
  return name.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();
}

/** Google encoded-polyline decoder (precision 5). */
function decodePolyline(encoded: string): Point[] {
  const points: Point[] = [];
  let index = 0;
  let lat = 0;
  let lng = 0;

  const next = () => {
    let shift = 0;
    let result = 0;
    let byte: number;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    return result & 1 ? ~(result >> 1) : result >> 1;
  };

  while (index < encoded.length) {
    lat += next();
    lng += next();
    points.push([lat / 1e5, lng / 1e5]);
  }
  return points;
}

const KIND_BY_CODE: RouteKind[] = ['track', 'unplayable', 'estimated'];

/**
 * Resolves a timetable to one polyline along real track, wherever geometry
 * for it exists. Points outside the dataset (beyond the playable map — e.g.
 * an international train's origin abroad) are dropped from both ends, the
 * same trimming map-v2 does, so the line starts and ends on the network.
 */
export function resolveRoute(timetable: RawTimetable, rail: LoadedRailData): ResolvedRoute | null {
  const resolved: { coord: Point; name: string; known: boolean; stopIndex: number; label: string }[] =
    [];

  timetable.timetable.forEach((entry, stopIndex) => {
    const label = entry.nameForPerson || entry.nameOfPoint;
    for (const candidate of [entry.nameOfPoint, entry.nameForPerson]) {
      if (!candidate) continue;
      const name = normalizeName(candidate);
      const coord = rail.stations[name];
      if (!coord || coord.length < 2) continue;
      // The same point listed twice in a row adds nothing to the path.
      if (resolved.at(-1)?.name === name) return;
      resolved.push({
        coord: [coord[0]!, coord[1]!],
        name,
        known: rail.known.has(name),
        stopIndex,
        label,
      });
      return;
    }
  });

  const first = resolved.findIndex((r) => r.known);
  const last = resolved.findLastIndex((r) => r.known);
  if (first < 0 || last <= first) return null;
  const stops = resolved.slice(first, last + 1);

  const points: Point[] = [stops[0]!.coord];
  const edgeKind: RouteKind[] = [];
  const edgeStop: number[] = [];

  const append = (pts: Point[], kind: RouteKind, stopIndex: number) => {
    // `pts[0]` duplicates the current tail — skip it so edges stay contiguous.
    for (let i = 1; i < pts.length; i++) {
      points.push(pts[i]!);
      edgeKind.push(kind);
      edgeStop.push(stopIndex);
    }
  };

  for (let i = 0; i < stops.length - 1; i++) {
    const a = stops[i]!;
    const b = stops[i + 1]!;
    const reversed = a.name > b.name;
    const key = reversed ? `${b.name}|${a.name}` : `${a.name}|${b.name}`;
    const encoded = rail.segments[key];

    if (!encoded) {
      append([points.at(-1)!, b.coord], 'estimated', a.stopIndex);
      continue;
    }

    const all = decodePolyline(encoded);
    if (all.length < 2) {
      append([points.at(-1)!, b.coord], 'estimated', a.stopIndex);
      continue;
    }

    // Per-point kind from the run-length boundaries, then reverse with the
    // geometry when the segment is stored in the opposite direction.
    const runs = rail.segmentColors[key] ?? [[0, 0]];
    const kinds: RouteKind[] = new Array(all.length);
    for (let r = 0; r < runs.length; r++) {
      const [start, code] = runs[r]!;
      const end = r < runs.length - 1 ? runs[r + 1]![0] : all.length;
      for (let p = start; p < end && p < all.length; p++) {
        kinds[p] = KIND_BY_CODE[code] ?? 'estimated';
      }
    }

    const geometry = reversed ? [...all].reverse() : all;
    const pointKinds = reversed ? [...kinds].reverse() : kinds;

    // Bridge any small gap between the previous tail and this segment.
    const tail = points.at(-1)!;
    if (tail[0] !== geometry[0]![0] || tail[1] !== geometry[0]![1]) {
      append([tail, geometry[0]!], pointKinds[0] ?? 'track', a.stopIndex);
    }
    for (let p = 1; p < geometry.length; p++) {
      points.push(geometry[p]!);
      // An edge takes the kind of its far end when reversed, near end when not,
      // so a boundary lands on the same vertex either way.
      edgeKind.push((reversed ? pointKinds[p] : pointKinds[p - 1]) ?? 'track');
      edgeStop.push(a.stopIndex);
    }
  }

  if (points.length < 2) return null;
  return { points, edgeKind, edgeStop, destinationName: stops.at(-1)!.label };
}

/** The whole network in the dataset, split by whether it is drivable in-game. */
export interface GameNetwork {
  /** Track you can drive in SimRail. */
  playable: Point[][];
  /** Real track the dataset joins stations with, but the game doesn't model. */
  outside: Point[][];
}

/**
 * Every segment of `rail-routes.json` as polylines, cut at the points where
 * a segment changes between playable and not. The dataset stores each pair of
 * neighbouring timetable points once, so nothing is drawn twice.
 */
export function buildGameNetwork(rail: RailData): GameNetwork {
  const playable: Point[][] = [];
  const outside: Point[][] = [];

  for (const [key, encoded] of Object.entries(rail.segments)) {
    const all = decodePolyline(encoded);
    if (all.length < 2) continue;
    const runs = rail.segmentColors[key] ?? [[0, 0]];
    for (let r = 0; r < runs.length; r++) {
      const [start, code] = runs[r]!;
      // Each run ends on the first point of the next, so the pieces join up.
      const end = r < runs.length - 1 ? runs[r + 1]![0] : all.length - 1;
      const piece = all.slice(start, end + 1);
      if (piece.length < 2) continue;
      (code === 0 ? playable : outside).push(piece);
    }
  }

  return { playable, outside };
}

let networkPromise: Promise<GameNetwork> | null = null;

/** Lazily decoded once per page; shares the route layer's data import. */
export function loadGameNetwork(): Promise<GameNetwork> {
  networkPromise ??= loadRailData()
    .then(buildGameNetwork)
    .catch((error: unknown) => {
      networkPromise = null;
      throw error;
    });
  return networkPromise;
}

/**
 * Projects `p` onto segment `a→b` in a local equirectangular frame — plenty
 * accurate over the few hundred metres a single polyline edge spans.
 */
function projectOnEdge(p: LatLng, a: Point, b: Point): { t: number; dist2: number } {
  const k = Math.cos((p.lat * Math.PI) / 180);
  const ax = a[1] * k;
  const ay = a[0];
  const bx = b[1] * k - ax;
  const by = b[0] - ay;
  const px = p.lng * k - ax;
  const py = p.lat - ay;
  const len2 = bx * bx + by * by;
  const t = len2 > 0 ? Math.max(0, Math.min(1, (px * bx + py * by) / len2)) : 0;
  const dx = px - bx * t;
  const dy = py - by * t;
  return { t, dist2: dx * dx + dy * dy };
}

/**
 * Splits a resolved route at the train's current position into what it has
 * already covered and what lies ahead.
 *
 * `timetableIndex` is the last timetable point the train passed, so the
 * search looks near that stop first — on a route that doubles back on itself
 * a purely global nearest-point search could otherwise snap to the wrong leg.
 */
export function splitRoute(
  route: ResolvedRoute,
  position: LatLng,
  timetableIndex: number,
): SplitRoute {
  const { points, edgeKind, edgeStop } = route;

  const search = (filter: (edge: number) => boolean) => {
    let best = -1;
    let bestT = 0;
    let bestD = Infinity;
    for (let e = 0; e < points.length - 1; e++) {
      if (!filter(e)) continue;
      const { t, dist2 } = projectOnEdge(position, points[e]!, points[e + 1]!);
      if (dist2 < bestD) {
        bestD = dist2;
        best = e;
        bestT = t;
      }
    }
    return { edge: best, t: bestT, dist2: bestD };
  };

  // ~0.03° ≈ 3 km: close enough to trust the windowed match.
  let hit = search((e) => Math.abs(edgeStop[e]! - timetableIndex) <= 1);
  if (hit.edge < 0 || hit.dist2 > 0.03 ** 2) hit = search(() => true);

  const destination = points.at(-1)!;
  if (hit.edge < 0) {
    return { passed: [], ahead: [], destination, destinationName: route.destinationName };
  }

  const a = points[hit.edge]!;
  const b = points[hit.edge + 1]!;
  const split: Point = [a[0] + (b[0] - a[0]) * hit.t, a[1] + (b[1] - a[1]) * hit.t];

  const passed = [...points.slice(0, hit.edge + 1), split];

  const ahead: RoutePiece[] = [];
  let current: RoutePiece = { kind: edgeKind[hit.edge]!, points: [split] };
  for (let e = hit.edge; e < points.length - 1; e++) {
    const kind = edgeKind[e]!;
    if (kind !== current.kind) {
      ahead.push(current);
      current = { kind, points: [current.points.at(-1)!] };
    }
    current.points.push(points[e + 1]!);
  }
  if (current.points.length > 1) ahead.push(current);

  return { passed, ahead, destination, destinationName: route.destinationName };
}

/** Haversine length of a polyline, in km. */
function haversineKm(a: Point, b: Point): number {
  const toRad = Math.PI / 180;
  const dLat = (b[0] - a[0]) * toRad;
  const dLng = (b[1] - a[1]) * toRad;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a[0] * toRad) * Math.cos(b[0] * toRad) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371.0088 * Math.asin(Math.sqrt(h));
}

function bearing(a: Point, b: Point): number {
  const toRad = Math.PI / 180;
  const lat1 = a[0] * toRad;
  const lat2 = b[0] * toRad;
  const dLng = (b[1] - a[1]) * toRad;
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

export interface RouteArrow {
  position: Point;
  /** Degrees clockwise from north. */
  rotation: number;
}

/**
 * Evenly spaced direction chevrons along the route ahead. Spacing is in km so
 * the caller can scale it with zoom; capped so a cross-country route at low
 * zoom never turns into hundreds of markers.
 */
export function routeArrows(pieces: RoutePiece[], spacingKm: number, max = 80): RouteArrow[] {
  const arrows: RouteArrow[] = [];
  // Distance covered since the last arrow. Starting at half a spacing puts
  // the first chevron a little ahead of the train rather than on top of it.
  let since = spacingKm / 2;

  for (const piece of pieces) {
    for (let i = 1; i < piece.points.length; i++) {
      const a = piece.points[i - 1]!;
      const b = piece.points[i]!;
      const len = haversineKm(a, b);
      if (len <= 0) continue;
      let along = 0;
      while (since + (len - along) >= spacingKm) {
        along += spacingKm - since;
        since = 0;
        const t = along / len;
        arrows.push({
          position: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t],
          rotation: bearing(a, b),
        });
        if (arrows.length >= max) return arrows;
      }
      since += len - along;
    }
  }
  return arrows;
}
