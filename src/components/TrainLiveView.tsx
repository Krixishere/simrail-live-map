'use client';

import { useEffect, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowLeft, Bot, Eye, TrainFront } from 'lucide-react';

import {
  ConsistSection,
  DriverCard,
  SemaphoreCredit,
  TimetableSection,
  TrainHero,
} from '@/components/panels/TrainSheet';
import { Semaphore } from '@/components/signals/Semaphore';
import { Badge } from '@/components/ui/primitives';
import { useT } from '@/lib/i18n';
import { useViewers, useWatch } from '@/lib/presence';
import { useGameTime, useSteamProfiles, useTrainProgress, useTrains } from '@/lib/simrail/hooks';
import { aspectText } from '@/lib/simrail/signals';
import { trainKind } from '@/lib/simrail/trainKind';
import type { LatLng, Station, Timetable, Train } from '@/lib/simrail/types';
import { parseConsist } from '@/lib/simrail/vehicles';
import { useTheme } from '@/lib/theme';
import { useNow } from '@/lib/useNow';
import { cn, formatDelay, formatDistance, formatStoppedFor, formatTime } from '@/lib/utils';

const LiveMap = dynamic(() => import('@/components/map/LiveMap'), {
  ssr: false,
  loading: () => <div className="h-full w-full bg-background" />,
});

const NO_STATIONS: Station[] = [];
const noop = () => {};

/** Zoom the view opens at: close enough to see the train move along the line. */
const LIVE_ZOOM = 13;
/** The fly-in to the train, before following starts (following would cut it short). */
const FLY_IN_MS = 1_200;

interface TrainLiveViewProps {
  serverCode: string;
  trainNumber: string;
}

/**
 * Full-screen, single-train "cab": an always-following map and the driver's
 * instruments — speed against the next signal's limit, the signal itself and
 * how far off it is — then the timetable, the driver and the consist. Meant
 * to be opened in its own tab and left running; the tab title keeps the
 * number and speed current.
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
  const { timetable, timetableLoading, delay, delayHistory, rawTimetable } = useTrainProgress(
    serverCode,
    train,
    getGameTime,
  );

  const consist = useMemo(() => (train ? parseConsist(train.vehicles) : []), [train]);
  const lead = useMemo(() => consist.find((v) => v.isTraction) ?? consist[0] ?? null, [consist]);
  const kind = useMemo(() => trainKind(train?.name, consist), [train?.name, consist]);

  // Counts towards the most-watched list like an open train panel does.
  useWatch({ server: serverCode, kind: 'train', id: train?.id });
  const viewers = useViewers('train', train?.id);

  // Fly in once, the first time the train is seen, then follow. Following
  // pans on every position poll, and a pan would cut the fly-in short.
  // Adjusting state while rendering is React's own pattern for state derived
  // from a value's first appearance.
  const [focusTarget, setFocusTarget] = useState<LatLng | null>(null);
  if (train && !focusTarget) setFocusTarget({ ...train.position });
  const [following, setFollowing] = useState(false);
  useEffect(() => {
    if (!focusTarget) return;
    const id = window.setTimeout(() => setFollowing(true), FLY_IN_MS);
    return () => window.clearTimeout(id);
  }, [focusTarget]);

  // The tab title tracks the train, so a background tab still says how it goes.
  useEffect(() => {
    if (!train) return;
    const base = document.title;
    document.title = `${train.number} · ${train.velocity} km/h — SimRail`;
    return () => {
      document.title = base;
    };
  }, [train]);

  const singleTrain = useMemo(() => (train ? [train] : []), [train]);

  return (
    <div className="flex h-dvh w-full flex-col overflow-hidden bg-background md:flex-row">
      {/* On a phone the map keeps a fixed share of the screen and the
          instruments scroll under it; side by side from tablet width up. */}
      <div className="relative h-[44dvh] shrink-0 md:h-auto md:min-w-0 md:flex-1">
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
          focusZoom={LIVE_ZOOM}
          followTarget={following ? (train?.position ?? null) : null}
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
            <span className="font-board uppercase text-muted-foreground">{serverCode}</span>
          </span>
        </div>
      </div>

      <aside className="flex min-h-0 w-full flex-1 flex-col overflow-hidden border-t border-border bg-card md:h-full md:w-[27rem] md:flex-none md:border-l md:border-t-0">
        {!train && (
          <div className="flex h-full flex-col items-center justify-center gap-3 p-8 text-center">
            {isLoading ? (
              <>
                <div className="h-6 w-6 animate-spin rounded-full border-2 border-border border-t-foreground" />
                <p className="text-xs text-muted-foreground">{t.liveView.loading}</p>
              </>
            ) : (
              <>
                <span className="grid h-12 w-12 place-items-center rounded-full bg-secondary text-muted-foreground">
                  <TrainFront className="h-6 w-6" />
                </span>
                <div>
                  <p className="font-board text-2xl font-bold">
                    {trainNumber} · {t.liveView.notFound}
                  </p>
                  <p className="mt-1 text-sm text-muted-foreground">{t.liveView.notFoundDesc}</p>
                </div>
                <a
                  href={`/${serverCode}`}
                  className="mt-1 inline-flex h-9 items-center gap-2 rounded-lg bg-board px-3.5 font-board text-base font-bold text-board-ink"
                >
                  <ArrowLeft className="h-4 w-4" />
                  {t.liveView.backToMap}
                </a>
              </>
            )}
          </div>
        )}

        <AnimatePresence>
          {train && (
            <motion.div
              key={train.id}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.3 }}
              className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain"
            >
              <div className="hidden md:block">
                <TrainHero lead={lead} kind={kind} code={train.name} />
              </div>

              <header className="flex flex-col gap-1 px-5 pb-1 pt-4">
                <div className="flex items-center gap-2">
                  <h1 className="tabular font-board text-[2.1rem] font-bold leading-none">{train.number}</h1>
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
                  <span className="ml-auto flex items-center gap-2">
                    {!train.isPlayer && (
                      <Badge variant="secondary">
                        <Bot className="h-3 w-3" /> {t.train.bot}
                      </Badge>
                    )}
                    {viewers !== null && viewers > 1 && (
                      <span
                        className="tabular flex items-center gap-1 text-xs text-muted-foreground"
                        title={t.watched.viewersTitle}
                      >
                        <Eye className="h-3.5 w-3.5 text-emerald-500" />
                        {viewers}
                      </span>
                    )}
                  </span>
                </div>
                <p className="truncate text-sm text-muted-foreground">
                  {train.startStation} → {train.endStation}
                </p>
              </header>

              <div className="flex flex-col gap-5 px-5 pb-6 pt-3">
                <CabDisplay train={train} timetable={timetable} />
                <DriverCard train={train} driver={driver} />
                <TimetableSection
                  loading={timetableLoading}
                  timetable={timetable}
                  currentIndex={train.timetableIndex}
                  delayHistory={delayHistory}
                />
                <ConsistSection consist={consist} kind={kind} timetable={timetable} />
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </aside>
    </div>
  );
}

/** Distance at which the approach bar starts to fill. */
const APPROACH_M = 2_000;

/**
 * The driver's instruments: speed on a scale with the next signal's limit
 * marked on it, and the signal itself with how far off it is.
 */
function CabDisplay({ train, timetable }: { train: Train; timetable: Timetable | null }) {
  const t = useT();
  const now = useNow();
  const signal = train.nextSignal;
  const limit = signal?.speedLimit ?? null;
  const scaleMax = Math.max(160, Math.ceil(Math.max(train.velocity, limit ?? 0) / 20) * 20);
  const over = limit !== null && train.velocity > limit;
  const text = signal ? aspectText(signal.aspect, t) : null;
  const approach =
    signal?.distance != null ? Math.max(0, Math.min(1, 1 - signal.distance / APPROACH_M)) : null;
  // Where it next has to stop: passing points don't count.
  const nextStop =
    timetable?.stops.find((stop) => !stop.passed && !stop.isCurrent && stop.stopType !== 'NoStopOver') ??
    null;

  return (
    <section className="flex flex-col gap-2">
      <div className="flex gap-4 overflow-hidden rounded-2xl border border-border bg-[#0b1018] p-4 text-white shadow-inner">
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-medium text-white/55">{t.train.speed}</p>
          <p className="mt-1 flex items-baseline gap-1.5">
            <span
              className={cn(
                'tabular font-board text-[3.6rem] font-bold leading-[0.85] transition-colors',
                over ? 'text-amber-400' : 'text-white',
              )}
            >
              {train.velocity}
            </span>
            <span className="font-board text-lg font-semibold text-white/55">km/h</span>
          </p>
          {train.stoppedSince !== null && (
            <p className="mt-1 text-[11px] text-white/60">
              {t.train.stoppedFor.replace(
                '{time}',
                formatStoppedFor(train.stoppedSince, train.stoppedSinceExact, now),
              )}
            </p>
          )}

          {/* Speed scale with the next signal's limit marked on it. */}
          <div className="relative mt-4 h-2 rounded-full bg-white/10">
            <motion.div
              className={cn('absolute inset-y-0 left-0 rounded-full', over ? 'bg-amber-400' : 'bg-emerald-400')}
              animate={{ width: `${(Math.min(train.velocity, scaleMax) / scaleMax) * 100}%` }}
              transition={{ duration: 0.6, ease: 'easeOut' }}
            />
            {limit !== null && (
              <span
                className="absolute -top-1 h-4 w-0.5 rounded bg-white"
                style={{ left: `${(limit / scaleMax) * 100}%` }}
              />
            )}
          </div>
          <div className="mt-1.5 flex justify-between text-[10px] text-white/45">
            <span className="tabular">0</span>
            <span className="truncate px-2">
              {limit !== null ? `${t.liveView.limitAtSignal}: ${limit} km/h` : t.liveView.noLimit}
            </span>
            <span className="tabular">{scaleMax}</span>
          </div>

          {nextStop && (
            <div className="mt-4 border-t border-white/10 pt-3">
              <p className="text-[11px] font-medium text-white/55">{t.liveView.nextStop}</p>
              <p className="mt-0.5 flex items-baseline gap-2">
                <span className="min-w-0 truncate font-board text-xl font-bold leading-tight">
                  {nextStop.displayName}
                </span>
                <span className="tabular ml-auto shrink-0 font-board text-xl font-semibold text-white/85">
                  {formatTime(nextStop.arrival ?? nextStop.departure)}
                </span>
              </p>
              {(nextStop.platform || nextStop.track) && (
                <p className="text-[11px] text-white/55">
                  {[
                    nextStop.platform && `${t.common.platform} ${nextStop.platform}`,
                    nextStop.track && `${t.common.track} ${nextStop.track}`,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              )}
            </div>
          )}
        </div>

        {signal && text && (
          <div className="flex w-[6.5rem] shrink-0 flex-col items-center gap-2 border-l border-white/10 pl-4">
            <Semaphore aspect={signal.aspect} size="sm" />
            <div className="w-full text-center">
              <p className="font-board text-base font-bold leading-tight" style={{ color: text.color }}>
                {text.label}
              </p>
              <p className="tabular text-[11px] text-white/60">
                {t.liveView.inDistance.replace('{distance}', formatDistance(signal.distance))}
              </p>
              {approach !== null && (
                <div className="mt-1.5 h-1 rounded-full bg-white/10">
                  <motion.div
                    className="h-full rounded-full bg-white/70"
                    animate={{ width: `${approach * 100}%` }}
                    transition={{ duration: 0.6, ease: 'easeOut' }}
                  />
                </div>
              )}
            </div>
          </div>
        )}
      </div>
      {signal && <SemaphoreCredit />}
    </section>
  );
}
