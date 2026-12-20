'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { AnimatePresence, motion } from 'framer-motion';

import { ServerGate } from '@/components/ServerGate';
import { SettingsMenu } from '@/components/SettingsMenu';
import { TrainSearch } from '@/components/TrainSearch';
import { ErrorBanner, LayersMenu, StatsBar, type LayerState } from '@/components/MapChrome';
import { TrainSheet } from '@/components/panels/TrainSheet';
import { StationSheet } from '@/components/panels/StationSheet';
import { Button } from '@/components/ui/button';
import { TooltipProvider } from '@/components/ui/primitives';
import { MostWatched } from '@/components/MostWatched';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

import {
  useGameTime,
  useServers,
  useStations,
  useSteamProfiles,
  useTimetable,
  useTrains,
} from '@/lib/simrail/hooks';
import { distanceMeters } from '@/lib/simrail/geo';
import { SERVER_CODE_PATTERN } from '@/lib/simrail/endpoints';
import type { LatLng, Station, Train } from '@/lib/simrail/types';
import { useT } from '@/lib/i18n';
import { useTheme } from '@/lib/theme';
import { useWatch } from '@/lib/presence';
import { useServerWatch, type ServerKick } from '@/lib/simrail/serverWatch';

/**
 * Leaflet reads `window` during module evaluation, so the map must never be
 * part of the server bundle.
 */
const LiveMap = dynamic(() => import('@/components/map/LiveMap'), {
  ssr: false,
  loading: () => <MapSkeleton />,
});

/** Sentinel value in the server switcher that opens the full server board. */
const OPEN_GATE = '__gate__';
const STORAGE_KEY = 'simrail-map:server';
const NEARBY_RADIUS_M = 10_000;

interface MapViewProps {
  /** Server code from a `/[server]` deep link, e.g. `"pl3"` from `/pl3`. */
  initialServer?: string;
}

function validServerCode(value: string | undefined): string | null {
  if (!value) return null;
  const lower = value.toLowerCase();
  return SERVER_CODE_PATTERN.test(lower) ? lower : null;
}

export function MapView({ initialServer }: MapViewProps = {}) {
  const t = useT();
  const { mapStyle, accent } = useTheme();

  const initialCode = useMemo(() => validServerCode(initialServer), [initialServer]);
  const [serverCode, setServerCode] = useState<string | null>(initialCode);
  const [gateOpen, setGateOpen] = useState(!initialCode);
  const [selectedTrainId, setSelectedTrainId] = useState<string | null>(null);
  const [selectedStationId, setSelectedStationId] = useState<string | null>(null);
  const [followTrainId, setFollowTrainId] = useState<string | null>(null);
  const [focusTarget, setFocusTarget] = useState<LatLng | null>(null);
  const [layers, setLayers] = useState<LayerState>({
    stations: true,
    bots: true,
    nonPlayableStations: true,
    remoteStations: true,
    trainRoute: true,
    gameNetwork: true,
    // Real-world OSM tiles: two extra full tile layers on every pan/zoom and a
    // lot of visual noise over the game network — opt-in, as documented.
    railwayTracks: false,
    railwaySignals: false,
    railwaySpeed: false,
  });

  const { servers, isLoading: serversLoading, error: serversError } = useServers();
  const { trains, error: trainsError, snapshot: trainsSnapshot } = useTrains(serverCode);
  const { stations } = useStations(serverCode);
  const { getGameTime, gameTimeMs } = useGameTime(serverCode);

  const restoreChecked = useRef(false);

  // Shut down, restarted, or never there (a stale `/[server]` bookmark): back
  // to the server list, with a note saying why. See `useServerWatch`.
  const [notice, setNotice] = useState<ServerKick | null>(null);
  const kickReason = useServerWatch({
    server: serverCode,
    servers,
    snapshot: trainsSnapshot,
    trainsError,
    gameTimeMs,
  });
  useEffect(() => {
    if (!kickReason || !serverCode || gateOpen) return;
    // Don't let the "restore last server" step below walk straight back in.
    restoreChecked.current = true;
    if (kickReason !== 'reset' && window.localStorage.getItem(STORAGE_KEY) === serverCode) {
      window.localStorage.removeItem(STORAGE_KEY);
    }
    // Reacting to what the server watch saw on the network.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setNotice({ server: serverCode, reason: kickReason });
    setServerCode(null);
    setGateOpen(true);
    setSelectedTrainId(null);
    setSelectedStationId(null);
    setFollowTrainId(null);
    window.history.replaceState(null, '', '/');
  }, [kickReason, serverCode, gateOpen]);

  // Restore the previous server without showing the gate again.
  useEffect(() => {
    if (serverCode || servers.length === 0 || restoreChecked.current) return;
    restoreChecked.current = true;
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored && servers.some((s) => s.code === stored && s.isActive)) {
      // Browser storage + network data, both only available after mount.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setServerCode(stored);
      setGateOpen(false);
      window.history.replaceState(null, '', `/${stored}`);
    }
  }, [servers, serverCode]);

  const handleServerChange = useCallback((code: string) => {
    setNotice(null);
    setServerCode(code);
    setGateOpen(false);
    setSelectedTrainId(null);
    setSelectedStationId(null);
    setFollowTrainId(null);
    window.localStorage.setItem(STORAGE_KEY, code);
    // A plain history update, not a Next.js navigation — this keeps the URL
    // shareable/bookmarkable per server without remounting the whole map
    // (and losing layer toggles, the open panel, etc.) on every switch.
    window.history.replaceState(null, '', `/${code}`);
  }, []);

  // Resolve every visible human at once — one batched request covers all the
  // markers and both panels.
  //
  // `trains`/`stations` get a new array reference every position poll, but
  // the roster of drivers/dispatchers changes far less often. Keying the memo
  // on the joined id string (compared by value) keeps the array — and with it
  // `useSteamProfiles`'s SWR key — stable between polls, instead of
  // re-fetching the whole Steam batch every few seconds.
  const steamIdsKey = useMemo(
    () =>
      [
        ...new Set(
          [
            ...trains.filter((tr) => tr.isPlayer).map((tr) => tr.driverSteamId),
            ...stations.map((s) => s.dispatcherSteamId),
          ].filter((id): id is string => Boolean(id)),
        ),
      ]
        .sort()
        .join(','),
    [trains, stations],
  );
  const steamIds = useMemo(() => (steamIdsKey ? steamIdsKey.split(',') : []), [steamIdsKey]);
  const { profiles } = useSteamProfiles(steamIds);

  // Selections are held by id, not by object, so the panels keep re-reading
  // fresh data as the poll updates rather than freezing on a stale snapshot.
  const selectedTrain = useMemo(
    () => trains.find((tr) => tr.id === selectedTrainId) ?? null,
    [trains, selectedTrainId],
  );

  const selectedStation = useMemo(
    () => stations.find((s) => s.id === selectedStationId) ?? null,
    [stations, selectedStationId],
  );

  // Tell the presence server what this tab shows, for the most-watched list.
  useWatch(
    gateOpen || !serverCode
      ? null
      : {
          server: serverCode,
          kind: selectedTrainId ? 'train' : selectedStationId ? 'station' : undefined,
          id: selectedTrainId ?? selectedStationId ?? undefined,
        },
  );

  // Shared with the train panel through SWR's cache — one request, two users.
  const { timetable: selectedTimetable } = useTimetable(
    serverCode,
    layers.trainRoute ? (selectedTrain?.number ?? null) : null,
  );

  const followedTrain = useMemo(
    () => trains.find((tr) => tr.id === followTrainId) ?? null,
    [trains, followTrainId],
  );

  const nearbyTrains = useMemo(() => {
    if (!selectedStation) return [];
    return trains
      .map((train) => ({
        train,
        distance: distanceMeters(selectedStation.position, train.position),
      }))
      .filter(({ distance }) => distance <= NEARBY_RADIUS_M)
      .sort((a, b) => a.distance - b.distance)
      .slice(0, 12)
      .map(({ train }) => train);
  }, [selectedStation, trains]);

  const stats = useMemo(
    () => ({
      players: trains.filter((tr) => tr.isPlayer).length,
      bots: trains.filter((tr) => !tr.isPlayer).length,
      playerStations: stations.filter((s) => s.isPlayerDispatched).length,
      totalStations: stations.length,
    }),
    [trains, stations],
  );

  /** Clicking a train follows it straight away — that is the common intent. */
  const handleSelectTrain = useCallback((train: Train) => {
    setSelectedStationId(null);
    setSelectedTrainId(train.id);
    setFollowTrainId(train.id);
    // Selecting something zoomed way out at the network view left it as a
    // tiny dot with no visible context — fly in (never out) the same way the
    // panel's own "centre" button does, so a click is enough on its own.
    setFocusTarget({ ...train.position });
  }, []);

  const handleSelectStation = useCallback((station: Station) => {
    setSelectedTrainId(null);
    setFollowTrainId(null);
    setSelectedStationId(station.id);
    setFocusTarget({ ...station.position });
  }, []);

  const handleToggleFollow = useCallback((train: Train) => {
    setFollowTrainId((current) => (current === train.id ? null : train.id));
  }, []);

  const closeTrainSheet = useCallback(() => {
    setSelectedTrainId(null);
    setFollowTrainId(null);
  }, []);

  if (gateOpen || !serverCode) {
    return (
      <ServerGate
        servers={servers}
        isLoading={serversLoading}
        onSelect={handleServerChange}
        accent={accent}
        notice={notice}
        onDismissNotice={() => setNotice(null)}
      />
    );
  }

  const activeServers = servers.filter((s) => s.isActive);

  return (
    <TooltipProvider>
      {/* A flex row, not stacked overlays: the panel is a real sibling of the
          map area, so opening it shrinks the map (and everything anchored to
          it) instead of covering it with a backdrop. */}
      <div className="flex h-dvh w-full overflow-hidden bg-background max-sm:flex-col">
        <div className="relative min-w-0 flex-1">
          <div className="absolute inset-0">
            <LiveMap
              trains={trains}
              stations={stations}
              profiles={profiles}
              selectedTrainId={selectedTrainId}
              selectedStationId={selectedStationId}
              showStations={layers.stations}
              showBots={layers.bots}
              showNonPlayableStations={layers.nonPlayableStations}
              showRemoteStations={layers.remoteStations}
              showTrainRoute={layers.trainRoute}
              showGameNetwork={layers.gameNetwork}
              selectedTimetable={selectedTimetable}
              showRailwayTracks={layers.railwayTracks}
              showRailwaySignals={layers.railwaySignals}
              showRailwaySpeed={layers.railwaySpeed}
              mapStyle={mapStyle}
              accent={accent}
              focusTarget={focusTarget}
              followTarget={followedTrain?.position ?? null}
              onSelectTrain={handleSelectTrain}
              onSelectStation={handleSelectStation}
            />
          </div>

          {/* `pointer-events-none` on the rail so the map stays draggable
              between the floating controls. */}
          <motion.header
            initial={{ opacity: 0, y: -16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
            className="pointer-events-none absolute inset-x-0 top-0 z-[1000] flex flex-wrap items-center gap-2 p-3 sm:p-4"
          >
            {/* Brand mark — its own framed badge, separate from the server
                switcher rather than living inside its trigger. */}
            <span className="glass pointer-events-auto grid h-[38px] w-[38px] shrink-0 place-items-center rounded-xl p-1.5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/logo.png" alt="" className="h-full w-full rounded-md object-contain" />
            </span>

            {/* Switches server in place — no trip back to the full board, per
                the map staying up the whole time. The last entry opens the
                board itself. */}
            <Select
              value={serverCode}
              onValueChange={(value) =>
                value === OPEN_GATE ? setGateOpen(true) : handleServerChange(value)
              }
            >
              <SelectTrigger
                aria-label={t.header.changeServer}
                className="glass pointer-events-auto h-[38px] w-auto gap-1 rounded-xl border-none py-0 pl-1 pr-2.5"
              >
                {/* Children override Radix's default of mirroring the selected
                    item's full "CODE — Name" text, which is too wide for the
                    header chip on a phone. The plate matches the server board. */}
                <SelectValue placeholder={serverCode.toUpperCase()}>
                  <span className="grid h-[30px] min-w-[2.9rem] place-items-center rounded-[7px] bg-board px-2 font-board text-lg font-bold uppercase leading-none text-board-ink">
                    {serverCode}
                  </span>
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectLabel>{t.header.changeServer}</SelectLabel>
                  {activeServers.map((server) => (
                    <SelectItem key={server.code} value={server.code}>
                      <span className="inline-block w-9 font-board text-[0.95rem] font-semibold uppercase">
                        {server.code}
                      </span>
                      {server.name}
                    </SelectItem>
                  ))}
                </SelectGroup>
                <SelectSeparator />
                <SelectItem value={OPEN_GATE}>{t.header.allServers}</SelectItem>
              </SelectContent>
            </Select>

            <div className="pointer-events-auto">
              <TrainSearch
                trains={trains}
                stations={stations}
                profiles={profiles}
                onSelect={handleSelectTrain}
                onSelectStation={handleSelectStation}
              />
            </div>

            <div className="pointer-events-auto ml-auto flex items-center gap-2">
              {/* The stat row's four labelled counters don't fit next to the
                  server switcher on a phone-width screen — it stays available
                  from tablet width up, where there's room without clipping. */}
              <div className="hidden sm:block">
                <StatsBar
                  playerTrains={stats.players}
                  botTrains={stats.bots}
                  playerStations={stats.playerStations}
                  totalStations={stats.totalStations}
                  getGameTime={getGameTime}
                />
              </div>
              <MostWatched
                serverCode={serverCode}
                trains={trains}
                stations={stations}
                onSelectTrain={handleSelectTrain}
                onSelectStation={handleSelectStation}
              />
              <LayersMenu layers={layers} onChange={setLayers} />
              <SettingsMenu />
            </div>
          </motion.header>

          <div className="pointer-events-none absolute inset-x-0 top-20 z-[1000] flex justify-center">
            <ErrorBanner error={serversError ?? trainsError} />
          </div>

          {/* Follow indicator, so the locked camera is never a mystery. */}
          <AnimatePresence>
            {followedTrain && (
              <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 12 }}
                className="absolute bottom-4 left-1/2 z-[1000] -translate-x-1/2"
              >
                <Button
                  size="sm"
                  variant="secondary"
                  className="glass gap-2 rounded-full px-3 text-xs shadow-lg"
                  onClick={() => setFollowTrainId(null)}
                >
                  <span
                    className="h-1.5 w-1.5 animate-pulse rounded-full"
                    style={{ background: accent }}
                  />
                  {t.train.following} {followedTrain.number}
                  <span className="tabular pl-1 font-board text-sm font-semibold text-muted-foreground">
                    {followedTrain.velocity} km/h
                  </span>
                </Button>
              </motion.div>
            )}
          </AnimatePresence>

        </div>

        <TrainSheet
          train={selectedTrain}
          serverCode={serverCode}
          driver={selectedTrain?.driverSteamId ? profiles.get(selectedTrain.driverSteamId) : undefined}
          isFollowing={followTrainId !== null && followTrainId === selectedTrainId}
          getGameTime={getGameTime}
          onClose={closeTrainSheet}
          onFocus={(train) => setFocusTarget({ ...train.position })}
          onToggleFollow={handleToggleFollow}
        />

        <StationSheet
          station={selectedStation}
          dispatcher={
            selectedStation?.dispatcherSteamId
              ? profiles.get(selectedStation.dispatcherSteamId)
              : undefined
          }
          nearbyTrains={nearbyTrains}
          trains={trains}
          serverCode={serverCode}
          getGameTime={getGameTime}
          onClose={() => setSelectedStationId(null)}
          onFocus={(station) => setFocusTarget({ ...station.position })}
          onSelectTrain={handleSelectTrain}
        />

      </div>
    </TooltipProvider>
  );
}

function MapSkeleton() {
  return (
    <div className="relative grid h-full w-full place-items-center bg-background">
      <div className="grid-fade absolute inset-0" />
      <div className="relative flex flex-col items-center gap-3">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-border border-t-foreground" />
        <p className="text-xs text-muted-foreground">Loading…</p>
      </div>
    </div>
  );
}
