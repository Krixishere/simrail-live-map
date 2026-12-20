'use client';

import { memo, useEffect, useMemo, useRef } from 'react';
import { MapContainer, Marker, TileLayer, Tooltip, ZoomControl, useMap } from 'react-leaflet';
import type { Map as LeafletMap } from 'leaflet';
import './markers.css';
import { RailOnlyTileLayer } from './RailOnlyTileLayer';

import type { LatLng, RawTimetable, Station, SteamProfile, Train } from '@/lib/simrail/types';
import {
  GAME_AREA_BOUNDS,
  MAP_DEFAULT_CENTER,
  MAP_DEFAULT_ZOOM,
  isValidPosition,
} from '@/lib/simrail/geo';
import { POLL_INTERVALS } from '@/lib/simrail/hooks';
import { MAP_STYLES, type MapStyleId } from '@/lib/theme';
import { useT } from '@/lib/i18n';
import { NON_PLAYABLE_STATIONS, REMOTE_STATIONS } from '@/lib/simrail/staticStations';
import {
  createNonPlayableStationIcon,
  createRemoteStationIcon,
  createStationIconCached,
} from './icons';
import { TrainsLayer } from './TrainsLayer';
import { TrainRouteLayer } from './TrainRouteLayer';
import { GameNetworkLayer } from './GameNetworkLayer';

/**
 * Leaflet map. Rendered client-only — Leaflet touches `window` at import time,
 * so the parent must load this via `next/dynamic` with `ssr: false`.
 *
 * The parent re-renders on every position poll, so everything here that
 * doesn't depend on train positions is split into memoised layers: a poll
 * then only reaches the train layer and (when a train is selected) its route.
 */

export interface LiveMapProps {
  trains: Train[];
  stations: Station[];
  profiles: Map<string, SteamProfile>;
  selectedTrainId: string | null;
  selectedStationId: string | null;
  showStations: boolean;
  showBots: boolean;
  showNonPlayableStations: boolean;
  showRemoteStations: boolean;
  showTrainRoute: boolean;
  /** SimRail's own lines, bright, with real-world rail tiles greyed under them. */
  showGameNetwork: boolean;
  /** OpenRailwayMap overlays — real-world data, independent of the SimRail layers above. */
  /** OpenRailwayMap's standard tiles, usable over any basemap (e.g. satellite). */
  showRailwayTracks: boolean;
  showRailwaySignals: boolean;
  showRailwaySpeed: boolean;
  mapStyle: MapStyleId;
  accent: string;
  /** Timetable of the selected train, for drawing its route. */
  selectedTimetable: RawTimetable | null;
  /** Recentres once when set; the parent clears it after the pan. */
  focusTarget: LatLng | null;
  /** Zoom a focus flies in to (never out). Defaults to 12. */
  focusZoom?: number;
  /** Position the camera should stay locked to, refreshed every poll. */
  followTarget: LatLng | null;
  onSelectTrain: (train: Train) => void;
  onSelectStation: (station: Station) => void;
}

const OVERLAY_BOUNDS = GAME_AREA_BOUNDS.map((p) => [p.lat, p.lng]) as [
  [number, number],
  [number, number],
];

export default function LiveMap({
  trains,
  stations,
  profiles,
  selectedTrainId,
  selectedStationId,
  showStations,
  showBots,
  showNonPlayableStations,
  showRemoteStations,
  showTrainRoute,
  showGameNetwork,
  showRailwayTracks,
  showRailwaySignals,
  showRailwaySpeed,
  mapStyle,
  accent,
  selectedTimetable,
  focusTarget,
  focusZoom = 12,
  followTarget,
  onSelectTrain,
  onSelectStation,
}: LiveMapProps) {
  const t = useT();
  const style = MAP_STYLES[mapStyle];

  const visibleTrains = useMemo(
    () =>
      showBots ? trains : trains.filter((tr) => tr.isPlayer || tr.id === selectedTrainId),
    [trains, showBots, selectedTrainId],
  );

  const selectedTrain = useMemo(
    () => (selectedTrainId ? (trains.find((tr) => tr.id === selectedTrainId) ?? null) : null),
    [trains, selectedTrainId],
  );

  // Static lists can lag behind the game: when a post becomes playable it
  // shows up live, so don't also draw it as a static stop underneath.
  const liveStationNames = useMemo(
    () => [...new Set(stations.map((s) => s.name.toLowerCase()))].sort().join('|'),
    [stations],
  );

  // With the game's own network drawn on top, real-world rail tiles are
  // greyed out so the lines you can actually drive stand out from the rest.
  const ormClass = showGameNetwork ? 'orm-muted' : 'orm-full';
  const ormOpacity = showGameNetwork ? 0.6 : 1;

  const trainLabels = useMemo(
    () => ({ player: t.train.player, bot: t.train.bot, stoppedFor: t.train.stoppedFor }),
    [t],
  );

  return (
    <MapContainer
      center={[MAP_DEFAULT_CENTER.lat, MAP_DEFAULT_CENTER.lng]}
      zoom={MAP_DEFAULT_ZOOM}
      minZoom={6}
      maxZoom={16}
      zoomControl={false}
      className="h-full w-full"
      preferCanvas
      attributionControl
    >
      <BasemapVars styleId={mapStyle} />
      <SizeWatcher />

      {/* Keying by style id forces a clean swap instead of blending tile sets. */}
      <TileLayer
        key={style.id}
        url={style.url}
        attribution={style.attribution}
        maxZoom={19}
        maxNativeZoom={style.maxNativeZoom}
        updateWhenZooming={false}
        keepBuffer={3}
      />

      {/* Styles like `openrailwaymap` layer a second, transparent tile set on
          top of the base — that source publishes rail infrastructure only,
          with no roads or labels of its own, so it's always paired with a
          plain base rather than used standalone. */}
      {style.overlayUrl?.includes('openrailwaymap') ? (
        <RailOnlyTileLayer
          key={`${style.id}-overlay-${ormClass}`}
          className={ormClass}
          opacity={ormOpacity}
          url={style.overlayUrl}
          attribution={style.overlayAttribution}
          maxZoom={19}
          maxNativeZoom={style.maxNativeZoom}
          updateWhenZooming={false}
        />
      ) : style.overlayUrl && (
        <TileLayer
          key={`${style.id}-overlay-${ormClass}`}
          className={style.overlayUrl.includes('openrailwaymap') ? ormClass : undefined}
          opacity={style.overlayUrl.includes('openrailwaymap') ? ormOpacity : 1}
          url={style.overlayUrl}
          attribution={style.overlayAttribution}
          maxZoom={19}
          maxNativeZoom={style.maxNativeZoom}
          updateWhenZooming={false}
        />
      )}

      {/*
        Detail overlays: free public tiles showing real-world Polish
        dispatch-post density and line speed. This is independent, real-world
        OSM data, not SimRail telemetry — it only approximately matches the
        in-game network, which is why it's opt-in and caveated in its own menu
        (`LayersMenu`). Bounded to `GAME_AREA_BOUNDS` so it only ever renders
        near SimRail's own network, not the whole planet's rail data.
      */}
      {/* The `openrailwaymap` style already draws these tiles as its overlay. */}
      {showRailwayTracks && !style.overlayUrl?.includes('openrailwaymap') && (
        <RailOnlyTileLayer
          key={`orm-standard-${ormClass}`}
          className={ormClass}
          opacity={ormOpacity}
          url="https://{s}.tiles.openrailwaymap.org/standard/{z}/{x}/{y}.png"
          attribution='&copy; <a href="https://www.openrailwaymap.org/">OpenRailwayMap</a>'
          bounds={OVERLAY_BOUNDS}
          maxZoom={19}
          updateWhenZooming={false}
        />
      )}
      {showRailwaySignals && (
        <TileLayer
          url="https://{s}.tiles.openrailwaymap.org/signals/{z}/{x}/{y}.png"
          bounds={OVERLAY_BOUNDS}
          updateWhenZooming={false}
        />
      )}
      {showRailwaySpeed && (
        <TileLayer
          url="https://{s}.tiles.openrailwaymap.org/maxspeed/{z}/{x}/{y}.png"
          bounds={OVERLAY_BOUNDS}
          updateWhenZooming={false}
        />
      )}

      {showGameNetwork && <GameNetworkLayer lightBasemap={style.isLight} />}

      <ZoomControl position="bottomright" />
      <FocusController target={focusTarget} zoom={focusZoom} />
      <FollowController target={followTarget} durationMs={POLL_INTERVALS.positions} />

      <StaticStationsLayer
        showNonPlayable={showNonPlayableStations}
        showRemote={showRemoteStations}
        lightBasemap={style.isLight}
        liveStationNames={liveStationNames}
        controlledFromLabel={t.station.controlledFrom}
      />

      {showStations && (
        <StationsLayer
          stations={stations}
          profiles={profiles}
          selectedStationId={selectedStationId}
          lightBasemap={style.isLight}
          playerLabel={t.station.playerDispatcher}
          aiLabel={t.station.aiDispatcher}
          onSelectStation={onSelectStation}
        />
      )}

      {showTrainRoute && selectedTrain && (
        <TrainRouteLayer
          key={selectedTrain.id}
          train={selectedTrain}
          timetable={selectedTimetable}
          accent={accent}
          lightBasemap={style.isLight}
        />
      )}

      <TrainsLayer
        trains={visibleTrains}
        profiles={profiles}
        selectedTrainId={selectedTrainId}
        accent={accent}
        lightBasemap={style.isLight}
        moveDurationMs={POLL_INTERVALS.positions}
        labels={trainLabels}
        onSelectTrain={onSelectTrain}
      />
    </MapContainer>
  );
}

/* -------------------------------------------------------------------------- */
/*  Station layers                                                            */
/* -------------------------------------------------------------------------- */

/** Static tiers the live API never reports: stops with no signal box, and
 *  boxes staffed remotely from a different live post. */
const StaticStationsLayer = memo(function StaticStationsLayer({
  showNonPlayable,
  showRemote,
  lightBasemap,
  liveStationNames,
  controlledFromLabel,
}: {
  showNonPlayable: boolean;
  showRemote: boolean;
  lightBasemap: boolean;
  /** `|`-joined, so the memo compares by value rather than array identity. */
  liveStationNames: string;
  controlledFromLabel: string;
}) {
  const live = useMemo(() => new Set(liveStationNames.split('|')), [liveStationNames]);

  return (
    <>
      {showNonPlayable &&
        NON_PLAYABLE_STATIONS.filter((s) => !live.has(s.name.toLowerCase())).map((station) => (
          <Marker
            key={`np:${station.name}`}
            position={[station.position.lat, station.position.lng]}
            icon={createNonPlayableStationIcon(lightBasemap)}
            zIndexOffset={20}
            keyboard={false}
          >
            <Tooltip direction="top" offset={[0, -6]} className="srm-tooltip" opacity={1}>
              {station.name}
            </Tooltip>
          </Marker>
        ))}

      {showRemote &&
        REMOTE_STATIONS.filter((s) => !live.has(s.name.toLowerCase())).map((station) => (
          <Marker
            key={`remote:${station.name}`}
            position={[station.position.lat, station.position.lng]}
            icon={createRemoteStationIcon(lightBasemap)}
            zIndexOffset={200}
            keyboard={false}
          >
            <Tooltip direction="top" offset={[0, -10]} className="srm-tooltip" opacity={1}>
              <div className="flex flex-col gap-0.5">
                <span className="font-medium">{station.name}</span>
                <span className="opacity-65">
                  {controlledFromLabel} {station.controlledFrom}
                </span>
              </div>
            </Tooltip>
          </Marker>
        ))}
    </>
  );
});

const StationsLayer = memo(function StationsLayer({
  stations,
  profiles,
  selectedStationId,
  lightBasemap,
  playerLabel,
  aiLabel,
  onSelectStation,
}: {
  stations: Station[];
  profiles: Map<string, SteamProfile>;
  selectedStationId: string | null;
  lightBasemap: boolean;
  playerLabel: string;
  aiLabel: string;
  onSelectStation: (station: Station) => void;
}) {
  // Stable per-station handlers: a fresh `eventHandlers` object each render
  // makes react-leaflet unbind and rebind the listener every poll. Handlers
  // read the latest props through a ref at click time, never during render.
  const latest = useRef({ stations, onSelectStation });
  useEffect(() => {
    latest.current = { stations, onSelectStation };
  });
  const idsKey = stations.map((s) => s.id).join('|');
  const handlers = useMemo(
    () =>
      new Map(
        idsKey.split('|').map((id) => [
          id,
          {
            click: () => {
              const station = latest.current.stations.find((s) => s.id === id);
              if (station) latest.current.onSelectStation(station);
            },
          },
        ]),
      ),
    [idsKey],
  );

  return (
    <>
      {stations.map((station) => (
        <Marker
          key={station.id}
          position={[station.position.lat, station.position.lng]}
          icon={createStationIconCached(station, {
            isSelected: station.id === selectedStationId,
            avatarUrl: station.dispatcherSteamId
              ? profiles.get(station.dispatcherSteamId)?.avatar
              : null,
            lightBasemap,
          })}
          zIndexOffset={300}
          eventHandlers={handlers.get(station.id)}
          keyboard={false}
        >
          <Tooltip direction="top" offset={[0, -14]} className="srm-tooltip" opacity={1}>
            <div className="flex flex-col gap-0.5">
              <span className="font-medium">{station.name}</span>
              <span className="opacity-65">
                {station.isPlayerDispatched ? playerLabel : aiLabel}
              </span>
            </div>
          </Tooltip>
        </Marker>
      ))}
    </>
  );
});

/* -------------------------------------------------------------------------- */
/*  Controllers                                                               */
/* -------------------------------------------------------------------------- */

/** Pushes basemap background and tile filter into CSS custom properties. */
function BasemapVars({ styleId }: { styleId: MapStyleId }) {
  const map = useMap();

  useEffect(() => {
    const style = MAP_STYLES[styleId];
    const container = map.getContainer();
    container.style.setProperty('--map-bg', style.background);
    container.style.setProperty('--map-filter', style.filter);
  }, [map, styleId]);

  return null;
}

/**
 * Leaflet only listens for *window* resizes. Opening a side panel shrinks the
 * map's container without one, which left Leaflet working with stale
 * dimensions: tiles missing along the edge and `panTo`/`flyTo` centring on the
 * old, wider viewport (so a followed train sat off-centre, under the panel).
 */
function SizeWatcher() {
  const map = useMap();

  useEffect(() => {
    const container = map.getContainer();
    let raf = 0;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(raf);
      // Keep the geographic centre fixed, so a selected/followed train stays
      // in the middle of the map while the panel slides in beside it.
      raf = requestAnimationFrame(() => map.invalidateSize({ animate: false }));
    });
    observer.observe(container);
    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
    };
  }, [map]);

  return null;
}

/** Flies to a one-shot target when the parent asks for it. */
function FocusController({ target, zoom }: { target: LatLng | null; zoom: number }) {
  const map: LeafletMap = useMap();
  const lastTarget = useRef<LatLng | null>(null);

  useEffect(() => {
    // Compared by identity: the parent creates a new object per request, so
    // clicking the same train twice (after panning away) still re-centres.
    if (!target || !isValidPosition(target) || target === lastTarget.current) return;
    lastTarget.current = target;

    map.flyTo([target.lat, target.lng], Math.max(map.getZoom(), zoom), {
      duration: 0.9,
      easeLinearity: 0.25,
    });
  }, [target, zoom, map]);

  return null;
}

/**
 * Keeps the camera locked to a moving train.
 *
 * Pans linearly over one poll interval — the same duration and easing as the
 * train marker's own glide in `TrainsLayer` — so the followed train stays
 * put in the middle of the screen instead of drifting off and snapping back.
 * Any manual drag or zoom by the user is respected: we skip pans for a short
 * grace period so the map does not fight the pointer.
 */
function FollowController({ target, durationMs }: { target: LatLng | null; durationMs: number }) {
  const map: LeafletMap = useMap();
  const userInteracting = useRef(false);

  useEffect(() => {
    let timeout = 0;
    const onDown = () => {
      userInteracting.current = true;
      window.clearTimeout(timeout);
    };
    const onUp = () => {
      window.clearTimeout(timeout);
      // Short grace period so momentum scrolling isn't cut off by a pan.
      timeout = window.setTimeout(() => {
        userInteracting.current = false;
      }, 2_000);
    };

    map.on('dragstart', onDown);
    map.on('zoomstart', onDown);
    map.on('dragend', onUp);
    map.on('zoomend', onUp);

    return () => {
      window.clearTimeout(timeout);
      map.off('dragstart', onDown);
      map.off('zoomstart', onDown);
      map.off('dragend', onUp);
      map.off('zoomend', onUp);
    };
  }, [map]);

  useEffect(() => {
    if (!target || !isValidPosition(target) || userInteracting.current) return;

    // A followed train only ever drifts a little between polls. If it is off
    // screen, the page was away (hidden tab) — jump there instead of a slow
    // pan across the country.
    if (!map.getBounds().contains([target.lat, target.lng])) {
      map.panTo([target.lat, target.lng], { animate: false });
      return;
    }

    map.panTo([target.lat, target.lng], {
      animate: true,
      duration: durationMs / 1_000,
      // 1 = linear, matching the marker's `transition-timing-function`.
      easeLinearity: 1,
      noMoveStart: true,
    });
  }, [target, map, durationMs]);

  return null;
}
