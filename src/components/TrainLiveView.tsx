'use client';

import { useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowLeft, Gauge, Route } from 'lucide-react';

import {
  DriverCard,
  Metric,
  NextSignalCard,
  RouteStrip,
} from '@/components/panels/TrainSheet';
import { Badge } from '@/components/ui/primitives';
import { useGameTime, useSteamProfiles, useTrainProgress, useTrains } from '@/lib/simrail/hooks';
import type { LatLng, Station } from '@/lib/simrail/types';
import { compassPoint, formatDelay } from '@/lib/utils';
import { useT } from '@/lib/i18n';
import { useTheme } from '@/lib/theme';

const LiveMap = dynamic(() => import('@/components/map/LiveMap'), {
  ssr: false,
  loading: () => <div className="h-full w-full bg-background" />,
});

const NO_STATIONS: Station[] = [];
const noop = () => {};

interface TrainLiveViewProps {
  serverCode: string;
  trainNumber: string;
}

/**
 * Full-screen, single-train "cockpit": always-following map plus the same
 * driver/route/signal cards as the panel, minus everything about the rest of
 * the network. Meant to be opened in its own tab and left running.
 */
export function TrainLiveView({ serverCode, trainNumber }: TrainLiveViewProps) {
  const t = useT();
  const { mapStyle, accent } = useTheme();
  const { trains, isLoading } = useTrains(serverCode);
  const { getGameTime } = useGameTime(serverCode);

  const train = useMemo(
    () => trains.find((tr) => tr.number === trainNumber) ?? null,
    [trains, trainNumber],
  );

  const { profiles } = useSteamProfiles([train?.driverSteamId]);
  const driver = train?.driverSteamId ? profiles.get(train.driverSteamId) : undefined;
  const { delay, rawTimetable } = useTrainProgress(serverCode, train, getGameTime);

  // Locked onto the train the moment it's first seen — after that the map
  // just follows; there's nothing else on screen to navigate away to.
  // Adjusting state while rendering (not in an effect) is React's own pattern
  // for state derived from a prop's first appearance — no extra render pass.
  const [focusTarget, setFocusTarget] = useState<LatLng | null>(null);
  if (train && !focusTarget) setFocusTarget({ ...train.position });

  const singleTrain = useMemo(() => (train ? [train] : []), [train]);

  return (
    <div className="flex h-dvh w-full flex-col overflow-hidden bg-background md:flex-row">
      <div className="relative min-h-0 flex-1">
        <LiveMap
          trains={singleTrain}
          stations={NO_STATIONS}
          profiles={profiles}
          selectedTrainId={train?.id ?? null}
          selectedStationId={null}
          showStations={false}
          showBots
          showNonPlayableStations={false}
          showRemoteStations={false}
          showTrainRoute
          selectedTimetable={rawTimetable}
          showGameNetwork
          showRailwayTracks={false}
          showRailwaySignals={false}
          showRailwaySpeed={false}
          mapStyle={mapStyle}
          accent={accent}
          focusTarget={focusTarget}
          followTarget={train?.position ?? null}
          onSelectTrain={noop}
          onSelectStation={noop}
        />

        <div className="pointer-events-none absolute inset-x-0 top-0 z-[1000] flex items-center gap-2 p-3 sm:p-4">
          <a
            href={`/${serverCode}`}
            className="glass pointer-events-auto flex h-9 items-center gap-1.5 rounded-xl px-3 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {t.liveView.backToMap}
          </a>

          <span className="glass pointer-events-auto flex h-9 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-red-500" />
            {t.liveView.live}
          </span>
        </div>
      </div>

      <div className="flex w-full shrink-0 flex-col overflow-hidden border-t border-border bg-card md:h-full md:w-[26rem] md:border-l md:border-t-0">
        {!train && !isLoading && (
          <div className="flex h-full flex-col items-center justify-center gap-2 p-8 text-center">
            <p className="text-sm font-medium">{t.liveView.notFound}</p>
            <p className="text-xs text-muted-foreground">{t.liveView.notFoundDesc}</p>
          </div>
        )}

        {!train && isLoading && (
          <div className="flex h-full flex-col items-center justify-center gap-2 p-8 text-center">
            <div className="h-6 w-6 animate-spin rounded-full border-2 border-border border-t-foreground" />
            <p className="text-xs text-muted-foreground">{t.liveView.loading}</p>
          </div>
        )}

        <AnimatePresence>
          {train && (
            <motion.div
              key={train.id}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.3 }}
              className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-5"
            >
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="tabular text-2xl font-semibold tracking-tight">
                    {train.number}
                  </h1>
                  {delay && (
                    <Badge
                      variant={
                        delay.status === 'major'
                          ? 'danger'
                          : delay.status === 'minor'
                            ? 'warning'
                            : delay.status === 'early'
                              ? 'info'
                              : 'success'
                      }
                      className="tabular"
                    >
                      {delay.status === 'on-time' ? t.train.onTime : formatDelay(delay.minutes)}
                    </Badge>
                  )}
                </div>
                <p className="truncate text-sm text-muted-foreground">{train.name}</p>
              </div>

              <DriverCard train={train} driver={driver} />
              <RouteStrip train={train} />

              <div className="grid grid-cols-2 gap-2.5">
                <Metric
                  icon={<Gauge className="h-3.5 w-3.5" />}
                  label={t.train.speed}
                  value={`${train.velocity}`}
                  unit="km/h"
                  emphasis
                />
                <Metric
                  icon={<Route className="h-3.5 w-3.5" />}
                  label={t.train.heading}
                  value={compassPoint(train.bearing)}
                  unit={train.bearing !== null ? `${Math.round(train.bearing)}°` : undefined}
                />
              </div>

              <NextSignalCard train={train} />
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
