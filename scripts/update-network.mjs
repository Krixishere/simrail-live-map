#!/usr/bin/env node
/**
 * Keeps the map's SimRail network (the yellow lines) up to date with the game.
 *
 * `src/lib/simrail/data/rail-routes.json` is vendored from simrail/map-v2 and
 * only knows the stations that existed when it was made. When SimRail adds a
 * region (a DLC such as Region Lubelski), its stations show up in the live
 * API long before anyone updates that file. This script finds them and draws
 * their track:
 *
 *   1. Every dispatch station on every server, from the live API.
 *   2. Stations the map does not know yet.
 *   3. Which stations follow which, from the live timetables: two stations
 *      that a train calls at one after the other are neighbours on the line.
 *   4. The real track between each new pair of neighbours, from
 *      OpenStreetMap: the shortest path along `railway=rail` between the two
 *      stations.
 *
 * The result goes into `rail-routes-extra.json` (merged with the vendored
 * file at runtime, see `route.ts`). It only ever adds: stations and segments
 * already there are left alone. A GitHub Actions workflow runs it every day
 * and commits the file when it changed, which redeploys the site.
 *
 *   node scripts/update-network.mjs
 *
 * `NETWORK_FIXTURES=<dir>` reads the inputs from files instead of the network
 * (servers.json, stations-<code>.json, timetables-<code>.json, osm.json), for
 * testing without the API.
 *
 * Track geometry © OpenStreetMap contributors, ODbL 1.0.
 */

import { readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = path.join(ROOT, 'src/lib/simrail/data');
const BASE_FILE = path.join(DATA, 'rail-routes.json');
const EXTRA_FILE = path.join(DATA, 'rail-routes-extra.json');

const PANEL = 'https://panel.simrail.eu:8084';
const API = 'https://api1.aws.simrail.eu:8082';
const OVERPASS = process.env.OVERPASS_URL || 'https://overpass-api.de/api/interpreter';
const USER_AGENT = 'simrail-live-map network updater (https://github.com/Krixishere/simrail-live-map)';
const FIXTURES = process.env.NETWORK_FIXTURES || null;

/** Timetables of these servers decide which stations are neighbours. */
const TIMETABLE_SERVERS = (process.env.TIMETABLE_SERVERS || 'pl1,en1,de1').split(',');
/** Neighbours further apart than this are not one line. */
const MAX_PAIR_KM = 60;
/** A station must be this close to OSM track to snap to it. */
const MAX_SNAP_KM = 1.5;

/* -------------------------------------------------------------------------- */

const log = (...args) => console.log('[network]', ...args);

const normalize = (name) => name.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();

async function getJson(url, init = {}) {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url, {
        ...init,
        headers: { 'User-Agent': USER_AGENT, ...(init.headers ?? {}) },
        signal: AbortSignal.timeout(180_000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (error) {
      if (attempt >= 4) throw new Error(`${url}: ${error.message}`);
      log(`retry ${attempt} ${url}: ${error.message}`);
      await new Promise((r) => setTimeout(r, 5_000 * attempt));
    }
  }
}

async function fixture(name) {
  return JSON.parse(await readFile(path.join(FIXTURES, name), 'utf8'));
}

/** `{ data: [...] }` from the panel API, or a bare array. */
const unwrap = (body) => (Array.isArray(body) ? body : (body?.data ?? []));

async function loadServers() {
  const body = FIXTURES ? await fixture('servers.json') : await getJson(`${PANEL}/servers-open`);
  return unwrap(body)
    .filter((s) => s.IsActive !== false)
    .map((s) => s.ServerCode)
    .filter(Boolean);
}

async function loadStations(server) {
  const body = FIXTURES
    ? await fixture(`stations-${server}.json`)
    : await getJson(`${PANEL}/stations-open?serverCode=${encodeURIComponent(server)}`);
  return unwrap(body);
}

async function loadTimetables(server) {
  const file = `timetables-${server}.json`;
  if (FIXTURES) return existsSync(path.join(FIXTURES, file)) ? fixture(file) : [];
  return getJson(`${API}/api/getAllTimetables?serverCode=${encodeURIComponent(server)}`);
}

async function loadRail([south, west, north, east]) {
  if (FIXTURES) {
    const body = await fixture('osm.json');
    return body.elements ?? [];
  }
  const query =
    `[out:json][timeout:120];` +
    `way["railway"="rail"](${south},${west},${north},${east});` +
    `out body;>;out skel qt;`;
  const body = await getJson(OVERPASS, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ data: query }),
  });
  return body.elements ?? [];
}

/* -------------------------------------------------------------------------- */
/*  Geometry                                                                  */
/* -------------------------------------------------------------------------- */

function km([lat1, lon1], [lat2, lon2]) {
  const r = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return 2 * r * Math.asin(Math.sqrt(a));
}

/**
 * Sidings, yards and depot track get a detour penalty, so the path follows
 * the running lines and only uses them when nothing else connects.
 */
function wayCost(tags = {}) {
  if (tags.service) return 6;
  if (tags.usage === 'industrial' || tags.usage === 'military') return 4;
  return 1;
}

function buildGraph(elements) {
  const nodes = new Map();
  for (const e of elements) if (e.type === 'node') nodes.set(e.id, [e.lat, e.lon]);

  const edges = new Map();
  const link = (a, b, w) => {
    if (!edges.has(a)) edges.set(a, []);
    edges.get(a).push([b, w]);
  };
  for (const e of elements) {
    if (e.type !== 'way' || !Array.isArray(e.nodes)) continue;
    if (e.tags && e.tags.railway && e.tags.railway !== 'rail') continue;
    const cost = wayCost(e.tags);
    for (let i = 1; i < e.nodes.length; i++) {
      const a = e.nodes[i - 1];
      const b = e.nodes[i];
      const pa = nodes.get(a);
      const pb = nodes.get(b);
      if (!pa || !pb) continue;
      const w = km(pa, pb) * cost;
      link(a, b, w);
      link(b, a, w);
    }
  }
  return { nodes, edges };
}

/**
 * Track nodes a station can start from: the nearest one and every other node
 * almost as near. A station usually sits between several parallel tracks;
 * snapping to just the nearest could pick one track at one end and another at
 * the other, and the path would then run off to find a crossover.
 */
function snapCandidates(graph, point) {
  const all = [];
  for (const id of graph.edges.keys()) all.push([id, km(graph.nodes.get(id), point)]);
  const best = Math.min(...all.map(([, d]) => d));
  if (!(best <= MAX_SNAP_KM)) return [];
  return all.filter(([, d]) => d <= Math.min(best + 0.4, MAX_SNAP_KM));
}

/**
 * Dijkstra with a binary heap, from any of `sources` to any of `targets`
 * (each `[node, km to the station]`), so the walk to and from the track
 * counts too.
 */
function shortestPath(graph, sources, targets) {
  const SINK = Symbol('sink');
  const targetCost = new Map(targets);
  const dist = new Map();
  const prev = new Map();
  const heap = [];
  const push = (item) => {
    heap.push(item);
    let i = heap.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (heap[p][0] <= heap[i][0]) break;
      [heap[p], heap[i]] = [heap[i], heap[p]];
      i = p;
    }
  };
  const pop = () => {
    const top = heap[0];
    const last = heap.pop();
    if (heap.length) {
      heap[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
        if (m === i) break;
        [heap[m], heap[i]] = [heap[i], heap[m]];
        i = m;
      }
    }
    return top;
  };

  for (const [id, d] of sources) {
    if (d < (dist.get(id) ?? Infinity)) {
      dist.set(id, d);
      push([d, id]);
    }
  }

  let reached = false;
  while (heap.length) {
    const [d, id] = pop();
    if (id === SINK) {
      reached = true;
      break;
    }
    if (d > (dist.get(id) ?? Infinity)) continue;
    const toSink = targetCost.get(id);
    if (toSink !== undefined && d + toSink < (dist.get(SINK) ?? Infinity)) {
      dist.set(SINK, d + toSink);
      prev.set(SINK, id);
      push([d + toSink, SINK]);
    }
    for (const [next, w] of graph.edges.get(id) ?? []) {
      const nd = d + w;
      if (nd < (dist.get(next) ?? Infinity)) {
        dist.set(next, nd);
        prev.set(next, id);
        push([nd, next]);
      }
    }
  }

  if (!reached) return null;
  const ids = [];
  for (let id = prev.get(SINK); id !== undefined; id = prev.get(id)) ids.unshift(id);
  return ids.map((id) => graph.nodes.get(id));
}

/** Douglas–Peucker in a local flat frame; `tolerance` in metres. */
function simplify(points, tolerance = 4) {
  if (points.length < 3) return points;
  const lat0 = (points[0][0] * Math.PI) / 180;
  const xy = points.map(([lat, lon]) => [lon * 111_320 * Math.cos(lat0), lat * 110_540]);
  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  const stack = [[0, points.length - 1]];
  while (stack.length) {
    const [s, e] = stack.pop();
    const [ax, ay] = xy[s];
    const [bx, by] = xy[e];
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy || 1;
    let worst = -1;
    let worstD = 0;
    for (let i = s + 1; i < e; i++) {
      const t = Math.max(0, Math.min(1, ((xy[i][0] - ax) * dx + (xy[i][1] - ay) * dy) / len2));
      const d = Math.hypot(xy[i][0] - (ax + t * dx), xy[i][1] - (ay + t * dy));
      if (d > worstD) {
        worstD = d;
        worst = i;
      }
    }
    if (worstD > tolerance) {
      keep[worst] = 1;
      stack.push([s, worst], [worst, e]);
    }
  }
  return points.filter((_, i) => keep[i]);
}

/** Google encoded polyline, precision 5 — what `route.ts` decodes. */
function encodePolyline(points) {
  let out = '';
  let lastLat = 0;
  let lastLng = 0;
  const enc = (v) => {
    let n = v < 0 ? ~(v << 1) : v << 1;
    let s = '';
    while (n >= 0x20) {
      s += String.fromCharCode((0x20 | (n & 0x1f)) + 63);
      n >>= 5;
    }
    return s + String.fromCharCode(n + 63);
  };
  for (const [lat, lng] of points) {
    const a = Math.round(lat * 1e5);
    const b = Math.round(lng * 1e5);
    out += enc(a - lastLat) + enc(b - lastLng);
    lastLat = a;
    lastLng = b;
  }
  return out;
}

/* -------------------------------------------------------------------------- */

const segmentKey = (a, b) => (a > b ? `${b}|${a}` : `${a}|${b}`);

async function main() {
  const base = JSON.parse(await readFile(BASE_FILE, 'utf8'));
  const extra = existsSync(EXTRA_FILE)
    ? JSON.parse(await readFile(EXTRA_FILE, 'utf8'))
    : { knownStations: [], stations: {}, segments: {}, segmentColors: {} };

  const known = new Set([...base.knownStations, ...extra.knownStations]);
  const coords = { ...base.stations, ...extra.stations };
  const hasSegment = (key) => key in base.segments || key in extra.segments;

  // 1–2. Dispatch stations the map does not know.
  // SimRail's API being down is not this repository's problem: report it and
  // leave the data as it is, rather than fail the workflow every day.
  let servers;
  try {
    servers = await loadServers();
  } catch (error) {
    log(`server list unavailable, nothing changed: ${error.message}`);
    return;
  }
  const found = new Map();
  for (const server of servers) {
    let stations;
    try {
      stations = await loadStations(server);
    } catch (error) {
      log(`stations of ${server} unavailable: ${error.message}`);
      continue;
    }
    for (const s of stations) {
      const name = normalize(s.Name ?? '');
      const lat = Number(s.Latititude ?? s.Latitude);
      const lon = Number(s.Longitude);
      if (!name || !Number.isFinite(lat) || !Number.isFinite(lon)) continue;
      if (!known.has(name) && !found.has(name)) found.set(name, [lat, lon]);
    }
  }
  log(`${servers.length} servers, ${found.size} new stations`, [...found.keys()]);

  // Stations an earlier run added keep looking for the segments it could
  // not draw then (no timetable through them yet, or OSM was down).
  const extraKnown = new Set(extra.knownStations);
  const isNew = (name) => found.has(name) || extraKnown.has(name);
  if (found.size === 0 && extraKnown.size === 0) {
    log('nothing new');
    return;
  }

  const allCoords = { ...coords, ...Object.fromEntries(found) };

  // 3. Neighbours, from the order trains call at stations.
  const pairs = new Map();
  for (const server of TIMETABLE_SERVERS) {
    let timetables;
    try {
      timetables = await loadTimetables(server);
    } catch (error) {
      log(`timetables of ${server} unavailable: ${error.message}`);
      continue;
    }
    for (const tt of Array.isArray(timetables) ? timetables : []) {
      const seq = [];
      for (const entry of tt.timetable ?? []) {
        const name = [entry.nameOfPoint, entry.nameForPerson]
          .filter(Boolean)
          .map(normalize)
          .find((n) => allCoords[n]);
        if (name && seq.at(-1) !== name) seq.push(name);
      }
      for (let i = 1; i < seq.length; i++) {
        const a = seq[i - 1];
        const b = seq[i];
        if (!isNew(a) && !isNew(b)) continue;
        const key = segmentKey(a, b);
        if (hasSegment(key) || km(allCoords[a], allCoords[b]) > MAX_PAIR_KM) continue;
        pairs.set(key, [a, b]);
      }
    }
  }
  log(`${pairs.size} new segments`);
  if (found.size === 0 && pairs.size === 0) {
    log('nothing new');
    return;
  }

  // 4. Track for each pair.
  const out = structuredClone(extra);
  for (const [name, c] of found) {
    out.knownStations.push(name);
    out.stations[name] = c;
  }

  for (const [key, [a, b]] of pairs) {
    const pa = allCoords[a];
    const pb = allCoords[b];
    const margin = 0.04;
    const bbox = [
      Math.min(pa[0], pb[0]) - margin,
      Math.min(pa[1], pb[1]) - margin,
      Math.max(pa[0], pb[0]) + margin,
      Math.max(pa[1], pb[1]) + margin,
    ];
    let track = null;
    try {
      const graph = buildGraph(await loadRail(bbox));
      const from = snapCandidates(graph, pa);
      const to = snapCandidates(graph, pb);
      if (from.length && to.length) track = shortestPath(graph, from, to);
    } catch (error) {
      log(`${key}: OSM unavailable: ${error.message}`);
    }
    if (!track || track.length < 2) {
      // No track found: leave the segment out. The route layer then draws a
      // dashed estimate, which is honest about not knowing the way.
      log(`${key}: no track found`);
      continue;
    }
    const line = simplify([pa, ...track, pb]);
    out.segments[key] = encodePolyline(line);
    out.segmentColors[key] = [[0, 0]];
    log(`${key}: ${line.length} points`);
    if (!FIXTURES) await new Promise((r) => setTimeout(r, 2_000)); // be gentle to Overpass
  }

  out.knownStations.sort();
  out.generatedFrom =
    'SimRail live API (stations, timetables) + OpenStreetMap (track geometry, © OpenStreetMap contributors, ODbL 1.0)';
  await writeFile(EXTRA_FILE, `${JSON.stringify(out, null, 1)}\n`);
  log(`wrote ${path.relative(ROOT, EXTRA_FILE)}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
