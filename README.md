# SimRail Live Map

Real-time map, timetables and signal tracking for **SimRail — The Railway Simulator**.
Next.js 16 (App Router) · React 19 · TypeScript · Tailwind · Leaflet · Cloudflare Workers.

**License: [AGPL-3.0-or-later](LICENSE).** This project vendors real rolling-stock
photos/specs, real signal positions, and static station data from
[`simrail/map-v2`](https://github.com/simrail/map-v2) (also AGPL-3.0) — see
["Relationship to simrail/map-v2"](#relationship-to-simrailmap-v2) below for
exactly what was taken and what that license requires of you as a deployer.

---

## Quick start

```bash
npm install
```

```bash
npm run dev
```

Open <http://localhost:3000>. No API key is needed to run it.

---

## Architecture

```
src/
├── app/
│   ├── api/simrail/[resource]/route.ts   Allow-listed proxy for the SimRail API
│   ├── api/simrail/board/route.ts        One station's departure/arrival board
│   ├── api/steam/route.ts                SteamID → name + avatar
│   ├── layout.tsx  page.tsx  globals.css
├── components/
│   ├── MapView.tsx            Composition root: state, selection, layers, follow
│   ├── ServerGate.tsx         Full-screen server picker shown before the map
│   ├── MapChrome.tsx          Header stats, layer toggles (incl. OSM overlay), legend, error banner
│   ├── SettingsMenu.tsx       Theme, basemap, accent, language
│   ├── LanguagePicker.tsx
│   ├── map/                   Leaflet map, imperative train layer, route and network layers (+ markers.css)
│   ├── panels/                Train panel and station panel (dispatcher's board)
│   ├── signals/               SVG semaphore
│   ├── vehicles/              Real photo, else a "no photo found" box or a drawn silhouette
│   └── ui/                    shadcn-style primitives
└── lib/
    ├── i18n/          Dictionary interface + ten locale files
    ├── theme/         UI theme, basemap styles, accent colour
    └── simrail/
        ├── types.ts           Raw wire types + normalised domain models
        ├── endpoints.ts       Upstream registry, allow-list, cache TTLs
        ├── client.ts          Typed fetchers against our own proxy
        ├── hooks.ts           SWR polling hooks
        ├── normalize.ts       Raw → domain, delay calculation
        ├── signals.ts         Signal aspect derivation
        ├── vehicles.ts        Rolling-stock parsing (see quirk 8)
        ├── railcarSpecs.ts    Vendored per-unit specs + photo lookup
        ├── staticSignals.ts   Vendored real signal positions
        ├── staticStations.ts  Vendored non-playable/remote station lists
        ├── geo.ts             Bearings, projection, distance
        ├── route.ts           Selected train's route and the whole network, from real track geometry
        ├── board.ts           Station departure/arrival board from all timetables
        └── data/              The five vendored JSON datasets — see below
```

### Rolling stock: real photos and specs where they exist

SimRail's own API hosts station photographs but **not** vehicle photographs:
`Thumbnails/Vehicles/*` returns 404 for every naming pattern tried, while the
station equivalent (`Thumbnails/Stations/gr1m.jpg`) resolves at 2634×1131. So
there is no image source to fetch for trains from SimRail itself.

`lib/simrail/data/railcars.json` is vendored from
[`simrail/map-v2`](https://github.com/simrail/map-v2) (AGPL-3.0) — 131 real
per-unit specs (producer, years of production, tare weight, length, max speed,
required DLC), 110 of which also have a photo. `vehicles.ts` joins a train's
`Vehicles[]` entry to this table by its exact `family/type` string; when a
match exists, `VehicleArt` renders the real photo (resized to 480px wide,
converted to WebP — the originals were ~1.7 MB PNGs, ~190 MB for all 110).
When the exact unit is missing, the first entry of the same type stands in
(`lookupRailcarSpecByType`): the game spawns far more wagon and coach numbers
than the table lists, and every wagon of one type has the same specs. That is
also how a `412W` gets its real designation, `Eaos`.

None of the 42 wagons in the table has a photo, and SimRail's own renders are
SimRail's copyright, so wagon photos come from Wikimedia Commons instead:
freely licensed pictures of the real wagon types, in `public/wagons/`, listed
in `lib/simrail/wagonPhotos.ts` with author and licence. The panel credits the
author under each of them, and [`public/wagons/CREDITS.md`](public/wagons/CREDITS.md)
lists them all. A vehicle with no photo says "no photo found" in the train
panel rather than showing a drawing that could pass for one.

### Train panel: what kind of train it is

The panel opens on the lead unit's photo with a plate for the train's
category code and what it means (`lib/simrail/trainKind.ts`): SimRail uses
PKP PLK's codes, where the first letter is the service (`E` express, `M` fast,
`R` regional, `T` freight, `L` light engine, `P` empty stock). Under the
number, one line says what pulls what ("EU07 + 6 cars"). The consist section
gives the vehicle count, length and mass (the timetable's own figures when it
has them, otherwise summed from the spec table and marked `≈`), a strip with
every vehicle drawn to scale, and the vehicles grouped by type in train order
("18× Eaos, coal, 864 t"). A train whose `Vehicles` list is empty says that no
consist was found.

### Why the proxy

`panel.simrail.eu:8084` (servers, trains, stations, positions) does answer
direct cross-origin `fetch()` calls from a browser — verified empirically, not
assumed; an earlier version of these notes claimed otherwise. So CORS alone
doesn't force a proxy for those four endpoints. Three other things still do:

- The EDR endpoint is plain **HTTP** (`http://api1.aws.simrail.eu:8092`), which
  an HTTPS page cannot fetch at all — that's a mixed-content block, not CORS,
  and no amount of permissive headers fixes it client-side.
- One shared edge cache means 500 concurrent viewers produce one upstream
  request per TTL instead of 500 hitting `panel.simrail.eu` directly.
- It's the one place to add resilience (timeouts, the `STEAM_API_KEY` secret)
  without shipping any of it to the client.

`/api/simrail/[resource]` gets you all three. Only the keys listed in
`endpoints.ts` are reachable; the client never supplies a URL, so the proxy
cannot be turned into an open relay.

| Resource     | Upstream                                    | Edge TTL | Client poll |
| ------------ | ------------------------------------------- | -------- | ----------- |
| `servers`    | `panel:8084/servers-open`                   | 60 s     | 180 s       |
| `stations`   | `panel:8084/stations-open`                  | 40 s     | 45 s        |
| `trains`     | `panel:8084/trains-open`                    | 15 s     | 20 s        |
| `positions`  | `panel:8084/train-positions-open`           | 5 s      | 6 s         |
| `time`       | `api1:8082/api/getTime`                     | 15 s     | 20 s        |
| `timezone`   | `api1:8082/api/getTimeZone`                 | 600 s    | —           |
| `timetable`  | `api1:8082/api/getAllTimetables`            | 300 s    | on demand   |

### Two-speed train polling

`/trains-open` is a large payload carrying route, driver and next-signal data.
`/train-positions-open` returns four fields per train and is safe to poll every
few seconds. The hook polls both at different rates and folds positions onto the
metadata by `id`, so movement stays smooth without re-downloading everything.

### Smooth movement

Train markers are not React `<Marker>`s. `components/map/TrainsLayer.tsx`
keeps one long-lived DOM node per train and, on each poll, only updates what
changed (speed text, a class, the heading pointer's rotation). Movement between
two position samples is a linear CSS `transform` transition lasting one poll
interval, run by the compositor; it is switched off around zooms so Leaflet's
own repositioning isn't animated, and a jump of more than 2.5 km snaps instead
of gliding. When following a train, the camera pans with the same duration and
easing, so the train stays centred.

Measured on the same simulated 120-train server with 4× CPU throttling, over
20 s: main-thread blocking time went from ~950 ms to ~150–270 ms, and the
~2,200 marker DOM nodes the old version recreated were cut to zero.

### Selected train route

Selecting a train draws its route: the part already covered dimmed, the part
ahead in the accent colour with direction chevrons, and a marker at the
destination. The geometry comes from `data/rail-routes.json` (from
`simrail/map-v2`): each timetable point is matched by name, and consecutive
points are joined with the real track polyline between them. The file is
loaded lazily on first selection. Sections that exist but aren't playable are
dashed; pairs with no known geometry fall back to a dotted straight line. When
nothing can be resolved, a short ray along the train's heading still shows
which way it is going. It can be switched off under *Layers*.

### SimRail network layer

The same dataset also draws the whole in-game network (*Layers → SimRail
network*, on by default): every line you can drive in board yellow, and the
connecting stretches the game doesn't model as a dashed grey line. Real-world
rail tiles from OpenRailwayMap show every line in Poland, so on their own they
don't say where the game ends; with this layer on, those tiles are drawn in
grey underneath it. The layer has its own pane below the overlay pane, so a
selected train's route always stays on top.

### New regions: the network updates itself

The map-v2 dataset only knows the stations that existed when it was made, so
a new DLC (Region Lubelski, for one) would never turn yellow on its own.
`scripts/update-network.mjs` closes that gap, and a GitHub Actions workflow
(`.github/workflows/update-network.yml`) runs it every day:

1. It reads every dispatch station on every server from the live API and
   keeps the ones the map does not know.
2. It works out which stations are neighbours from the live timetables: two
   stations a train calls at one after the other.
3. For each new pair it draws the real track from OpenStreetMap (Overpass):
   the shortest path along `railway=rail` between the two, where each station
   may start from any of its parallel tracks.
4. It writes `src/lib/simrail/data/rail-routes-extra.json`, which `route.ts`
   merges with the vendored file, and the workflow commits it, which
   redeploys the site.

It only ever adds: nothing in the vendored data is changed, and a run where
the API or OpenStreetMap is down changes nothing. After a DLC release you can
also start it by hand from the Actions tab ("Run workflow"), or locally with
`npm run network:update`. Region Lubelski (Dęblin – Lublin – Chełm, line 7)
was generated this way, from the DLC's station list and OpenStreetMap's
line 7.

GitHub pauses scheduled workflows in a repository with no activity for 60
days; re-enable it in the Actions tab if that happens.

### People on the site

The lobby and the map's stats bar show how many people have the site open.
Each tab keeps one WebSocket to a single Durable Object (`worker/presence.ts`),
which counts the open sockets and pushes the new number when someone joins or
leaves. It uses the hibernation API, so it sleeps between joins and leaves and
costs one request per visit. `worker/index.ts` is the Worker's entry point: it
sends `/api/presence` there and everything else to the OpenNext handler.
Under `next dev` there is no Worker, and the count is simply hidden.

### When a server goes away

SimRail does not announce shutdowns or restarts, so `useServerWatch`
(`src/lib/simrail/serverWatch.ts`) reads them from what the map can see:

- the server list marks the server offline (also on opening a `/[server]`
  link to a server that is off or does not exist);
- every train id is replaced between two polls, or the in-game clock jumps
  back by over 20 minutes: a restart;
- SimRail answers with no trains at all for over a minute: the server list is
  checked again at once, and after two and a half minutes it counts as off.

Fetch errors alone never send anyone away, since they are more often our own
connection than the server. When it fires, the map goes back to the server
list with a note saying what happened; after a restart the note has a button
straight back in.

### Most watched

The same socket also says which server the map shows and which train or
station panel is open. The Durable Object keeps that on the socket
(`serializeAttachment`, so it survives hibernation), counts viewers per server
and sends each tab the top ten for its server, plus how many people share its
open panel ("Watching now: 3" in the panel). Only ids travel: each tab looks
the names up in its own live data and drops anything it does not know, so
nobody can put text on other people's screens. Updates are batched over
0.8 s. The flame button in the header opens the list; a click on an entry opens
that train or station.

### Station panel: the dispatcher's board

Clicking a station opens its departure and arrival board. SimRail has no
per-station board, only every train's full timetable (`getAllTimetables`,
several MB on a busy server), so `/api/simrail/board` downloads that once per
edge-cache window and returns just the trains that call at, or pass, the
station (`lib/simrail/board.ts`). A post that supervises halts along the line
also lists trains passing those, marked "via …". In the browser each entry is
joined with the live train list: its `VDDelayedTimetableIndex` says whether
the train is still on its way, at the station, or gone, and the schedule at
that index gives its current delay, the same way the train panel computes it.
The board refreshes every minute and keeps only the last two trains that left.

---

## Notes on the SimRail API

Real quirks this codebase works around — all of them will bite a fresh
integration:

1. **Coordinate keys are misspelled, inconsistently.**
   `/trains-open` → `Latititute`/`Longitute`; `/stations-open` →
   `Latititude`/`Longitude`; `/train-positions-open` → `Latitude`/`Longitude`.
   All three are typed faithfully in `types.ts` and normalised in one place.

2. **`SignalInFrontSpeed: 32767` is a sentinel, not a speed.** It means "line
   speed, no restriction". Rendering it literally is the most common bug in
   SimRail integrations.

3. **`getAllTimetables` has no `{ result, data }` envelope.** Every other
   endpoint does. `client.ts` handles both shapes.

4. **There is no delay field.** Delay is derived: compare the in-game clock
   against the schedule at `VDDelayedTimetableIndex`, the last timetable point
   the train passed. Expect `0` for a train still sitting at its origin.

5. **There is no heading field.** Bearings are computed from consecutive
   position samples, with an 8 m threshold so idle trains don't spin.

6. **Live responses carry fields the wiki does not document.** `TrainData`
   includes `ControlledByXboxID` and `RequiredMapDLCs`. The Xbox one matters:
   those drivers are human but have `ControlledBySteamID: null`, so the obvious
   "no SteamID means bot" test misclassifies them. They are typed optional and
   handled in `normalize.ts`; the panel shows them as Xbox players with no Steam
   profile to resolve.

7. **Don't put `stale-while-revalidate` on the browser-facing response.** It
   applies to the browser too, so a polling client happily reuses a stale body
   for the whole window: requests fire on schedule, coordinates never change,
   and nothing on the map moves. The proxy sends `Cache-Control: no-store` to
   the browser and caches only at the edge via `CDN-Cache-Control`.

8. **`Vehicles` uses a far richer grammar than the wiki shows.** The wiki only
   documents `EN57/EN57-1796`. Live servers also send, from a sample of 1138
   distinct strings across de1/en1/pl1/cz1:

   ```
   family / type [_ uicNumber] [: brakeRegime [: loadWeight]] [@ Cargo]

   412W/412W_33565300177-6:P:48@Coal                 open wagon, 48 t of coal
   629Z/629Z_31514960133-0:P:0                       same wagon type, empty (0 t)
   406Ra/406Ra_34517981215-0:P:42@Ethanol            tank wagon
   629Z/629Z_31514960133-0:P:76@RandomContainer2x40  container flat
   412W/412W_v4_364-9 Variant:P:41@Ballast           skin variant
   163_035-9:P                                       loco, no family segment
   ```

   The segment after the colon is the wagon's **brake regime** — `G`/`P`/`R`
   (towarowy/pośredni/szybki — goods/passenger/rapid), a real PKP freight
   setting. A second colon segment, when present, is the **load weight in
   tonnes**: the same wagon type shows up both empty (`:P:0`, no `@Cargo`) and
   loaded (`:P:48@Coal`) with a matching non-zero weight, which only makes
   sense as a per-instance load rather than a fixed property of the wagon type.
   Both are surfaced in the consist list — a small badge for the brake regime,
   the tonnage appended to the cargo chip. See `lib/simrail/vehicles.ts`.

## Signals: what is real, what is derived, what is estimated

This is the one feature where the API cannot give you what the UI shows, so
it's worth being precise about the boundary between fact and interpretation.

**Real, from the API:** each train reports the *name* of the signal ahead of
it, the *distance* to it, and the *speed it indicates* (`SignalInFrontSpeed`).

**Derived, but verified:** that speed reliably falls into one of the standard
PKP restriction classes — **0** (stop), **40**, **50**, **60**, **80**, **100**,
**130** km/h, or the **32767** sentinel meaning line speed (80 arrived as its
own class in a 2026 game update). `aspectFromSpeed`
in `lib/simrail/signals.ts` buckets on exactly these breakpoints (50 gets its
own exact-match branch, since it's a distinct class from "anything up to 60").
This was cross-checked against `simrail/map-v2`'s independent implementation of
the same derivation and the breakpoints agree, which is good convergent
evidence they're right — two implementations arrived at 40/50/60/100/130
starting from different data samples.

**Lamp patterns from PKP PLK's Ie-1:** the semaphore graphic (artwork by
[PITKOWA KOLEJ](https://pitkowakolej.pl/semafor-pl/), see
[Attribution](#attribution)) follows
instruction Ie-1 (E-1), version in force from 2026-01-17, as published on
plk-sa.pl. Ie-1 signals exactly three restricted speeds, so each reading is
drawn as the aspect of the class that contains it:

| Reading | Drawn as | Lamps |
|---|---|---|
| 0 | S 1 | red |
| 40 | S 10 | green + lower orange |
| 50, 60 | S 10a | green + lower orange + orange light strip |
| 80, 100 | S 6 | green + lower orange + green light strip |
| 130, line speed | S 2 | green |

The API says nothing about the signal *after* this one, so restrictions are
drawn in their "…then line speed" form rather than guessing one of the
flashing variants that preview the next signal (S 3–S 5, S 7–S 9,
S 11–S 13a). The exact km/h value is always shown as text, and the panel says
when a reading has no aspect of its own in Ie-1.

**Real position where it's known, estimated otherwise:**
`lib/simrail/data/signals.json` is vendored from `simrail/map-v2` (AGPL-3.0) —
920 real, presumably game-data-mined signal coordinates. `deriveSignals` looks
up each observed signal's label there first; only when it's missing does it
fall back to the original estimate (projecting `DistanceToSignalInFront`
forward along the observing train's heading, which needs two position samples
before a bearing exists, and is only ever approximate — good to roughly a
track's width on straight line, worse in curves). Coverage is real but not
exhaustive: mainline block signal names (`L447_207`) matched reliably in
testing, but many station-internal names (`3475_Rc_B`) didn't, likely because
the table predates some in-game content.

The map itself no longer draws a signal layer; each train's next signal is
shown in its side panel (semaphore, indicated speed, distance). `deriveSignals`
is kept for a future map layer.

### Stations: three tiers, only one of them live

`/stations-open` only ever returns *playable* dispatch posts. Two other real
tiers exist in-game and the live API says nothing about either:

- **Non-playable stops** — on the network, but with no signal box a player can
  take at all. Vendored as `data/non-playable-stations.json` (51 entries),
  drawn as a quiet hollow square with no dispatcher of any kind (62 entries,
  including the Łódź DLC area).
- **Remotely-dispatched posts** — a signal box physically staffed from a
  *different*, playable post. Vendored as `data/remote-stations.json` (22
  entries); each one's `id` field is the name of the live post controlling it
  (`A&B` when two posts share it), shown as "Controlled from: {post}" in its
  tooltip.

Both are static lists, off the live API entirely, from `simrail/map-v2`
(AGPL-3.0) via `staticStations.ts`.

## Internationalisation

Ten locales live in `lib/i18n/locales/`: `pl`, `en`, `de`, `cs`, `uk`, `fr`,
`es`, `it`, `ru`, `zh`. Every locale must satisfy the `Dictionary` interface in
`lib/i18n/types.ts`, so adding a key fails the build until all ten are filled
in — there are no silent fallbacks to English.

The active locale is detected from `navigator.languages` on first visit and
persisted afterwards. Both the language and the theme are applied after mount
(with a tiny pre-paint script for the theme) so the server and first client
render agree and hydration stays clean.

## Appearance

`lib/theme/` holds three independent settings, all persisted:

- **UI theme** — light or dark, seeded from `prefers-color-scheme`.
- **Basemap** — dark, light, Voyager, terrain, satellite, OpenRailwayMap, or
  satellite with OpenRailwayMap's tracks on top. Deliberately *not* tied to the
  UI theme: a light map with dark chrome is a legitimate daytime choice.
- **Accent** — six presets plus a native colour input for anything custom.

### Basemaps

All basemaps are keyless: Esri Canvas (dark/light, plus its label layer), the
standard OpenStreetMap tiles, OpenTopoMap and Esri World Imagery. CARTO's
`basemaps.cartocdn.com`, used previously, began serving an "API KEY REQUIRED"
watermark to keyless requests and was dropped.

### Real-world overlay (OpenRailwayMap)

Two extra, off-by-default toggles — "Signalling (OSM)" and "Track speed
(OSM)" — draw free public tiles from `tiles.openrailwaymap.org`. This is
real-world Polish rail infrastructure sourced from OpenStreetMap, not SimRail
telemetry, so it only approximately matches the in-game network; both toggles
carry that caveat in their tooltip. No licensing concern here — it's a public
tile server, the same one `simrail/map-v2` points at, referenced by URL rather
than vendored.

---

## Deploying to Cloudflare

This uses [`@opennextjs/cloudflare`](https://opennext.js.org/cloudflare), which
is Cloudflare's current supported path for Next.js. It deploys to **Workers with
static assets** — the successor to Pages for this kind of app. `next-on-pages`,
the older Pages-specific adapter, is in maintenance mode and does not support
several App Router features, so it is not used here.

```bash
npx wrangler login
```

```bash
npm run cf:deploy
```

Preview the real Workers runtime locally before shipping:

```bash
npm run cf:preview
```

Optional Steam key (keeps profile lookups on the official API):

```bash
npx wrangler secret put STEAM_API_KEY
```

**Cloudflare Workers Builds (Git integration):** the defaults work as-is —
`npm run build` *is* the OpenNext build (it runs `next build` internally via
`build:next`, see `open-next.config.ts`), so it produces `.open-next/worker.js`
for the default deploy command (`npx wrangler deploy` / `npx wrangler versions
upload`). Use `npm run build:next` when you only want a plain Next.js build.

If you must deploy through the Cloudflare Pages dashboard instead, point it at
this repo with build command `npm run cf:build` and output directory
`.open-next/assets` — but the Workers path above is the one that is tested.

### One thing to verify on first deploy

The upstream API listens on ports **8084** and **8082**. Cloudflare Workers
allows outbound `fetch` to non-standard ports, but this is worth confirming in
your account on the first deploy rather than assuming: hit
`/api/simrail/servers` on the deployed URL and check you get JSON rather than a
502. If it is blocked, the fix is to front the upstream with a small Worker on
443 or a Cloudflare Tunnel; the proxy is already the only place that knows the
upstream hosts, so it is a one-file change in `endpoints.ts`.

---

## Relationship to `simrail/map-v2`

[`simrail/map-v2`](https://github.com/simrail/map-v2) is the community's
existing SimRail map (the one behind `map.simrail.app`), licensed **AGPL-3.0**.
It was both a reference and, for four static datasets, a direct source:

| Vendored as                              | What it is                                            | Source file(s)                          |
| ----------------------------------------- | ------------------------------------------------------ | ---------------------------------------- |
| `lib/simrail/data/railcars.json`          | 151 real per-unit specs (producer, weight, length, max speed, required DLC) | `packages/map/components/railcars.json` |
| `public/trains/*.webp`                    | 110 real vehicle photos (resized 480px, converted to WebP from the ~190 MB of original PNGs) | `packages/map/public/trains/*.png` |
| `lib/simrail/data/signals.json`           | 920 real signal positions                              | `packages/map/components/signals.json`  |
| `lib/simrail/data/non-playable-stations.json` | 62 stops with no signal box                        | `packages/map/components/stations.json` |
| `lib/simrail/data/remote-stations.json`   | 22 remotely-staffed posts                               | `packages/map/components/stationsRemote.json` |
| `lib/simrail/data/rail-routes.json`       | Track geometry between ~270 timetable points (route line) | `packages/map/components/railData.json` |

Independently re-implemented rather than copied: the real-world PKP speed
classes and brake-regime letters (facts, not `map-v2`'s particular code), the
CORS behaviour (verified directly against SimRail's servers, not taken on
faith), and every line of application code — the proxy, the map, the panels,
the i18n system, the theme system. None of that is derived from `map-v2`'s
source. (The semaphore graphic is not from `map-v2` either; it comes from
PITKOWA KOLEJ, see [Attribution](#attribution).)

**What vendoring the datasets means for this project:** AGPL-3.0 is a strong
copyleft — the combined work must be licensed AGPL-3.0-or-later (see
[`LICENSE`](LICENSE)), and section 13 requires that anyone interacting with it
*over a network* be offered this project's corresponding source code. If you
deploy this, that means linking to your fork's public repository somewhere a
user can find it (the settings menu or footer is a reasonable place) —
`git init` and a public GitHub remote satisfies this in practice. If AGPL-3.0
is a problem for your use case, the fix is mechanical: delete
`lib/simrail/data/`, `public/trains/`, `railcarSpecs.ts` and
`staticStations.ts`, and revert `staticSignals.ts`'s lookup to always miss —
everything has a heuristic or estimated fallback already, by design, so the
app keeps working with reduced accuracy rather than breaking.

## Attribution

Game data © SimRail. Basemaps © Esri, © OpenStreetMap contributors, © OpenTopoMap.
Real-world rail overlay © OpenStreetMap contributors, via OpenRailwayMap.
Track geometry of regions added since the map-v2 data (`rail-routes-extra.json`,
e.g. Region Lubelski) © OpenStreetMap contributors, available under the
[Open Database License](https://opendatacommons.org/licenses/odbl/); that file
is a derived database and is offered under the ODbL as well.
Vehicle photos, per-unit specs, real signal positions, non-playable/remote
station lists and route track geometry via [`simrail/map-v2`](https://github.com/simrail/map-v2)
(AGPL-3.0) — see the table above for exactly which files.

**Semaphore artwork:** the light-signal hoods and light-strip boxes in
`public/semaphore/`, and the way the semaphore is put together from them, come
from **PITKOWA KOLEJ — Aplikacja Semafor**
(<https://pitkowakolej.pl/semafor-pl/>). They are used with the author's
permission, given on the condition that the author is credited; the app shows
that credit under the semaphore in the train panel. These files are not covered
by this project's licence: if you reuse them outside this project, ask the
author first. See [`public/semaphore/CREDITS.md`](public/semaphore/CREDITS.md).

**Wagon photos:** the pictures in `public/wagons/` are from Wikimedia Commons,
each under its own free licence; the author and licence of every one are in
[`public/wagons/CREDITS.md`](public/wagons/CREDITS.md) and next to the photo in
the app.

This is an unofficial community project, not affiliated with SimRail.
