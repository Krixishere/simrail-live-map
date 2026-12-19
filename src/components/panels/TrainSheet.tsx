'use client';

import { useMemo } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowRight,
  Bot,
  Calendar,
  Clock,
  Crosshair,
  ExternalLink,
  Factory,
  Gamepad2,
  Gauge,
  Lock,
  Locate,
  MapPin,
  Maximize2,
  Route,
  Train as TrainIcon,
  Weight,
} from 'lucide-react';

import { SidePanel, PanelDescription, PanelHeader, PanelTitle } from '@/components/ui/panel';
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
  Badge,
  ScrollArea,
  Separator,
  Skeleton,
} from '@/components/ui/primitives';
import { Button } from '@/components/ui/button';
import {
  PKP_ASPECT,
  PKP_EXACT_ASPECTS,
  SEMAPHORE_ART_CREDIT,
  Semaphore,
} from '@/components/signals/Semaphore';
import { VehicleArt } from '@/components/vehicles/VehicleArt';

import type { Delay, SteamProfile, Timetable, Train } from '@/lib/simrail/types';
import type { Dictionary } from '@/lib/i18n/types';
import { useTrainProgress } from '@/lib/simrail/hooks';
import {
  CATEGORY_COLORS,
  leadVehicle,
  parseConsist,
  type CargoKind,
} from '@/lib/simrail/vehicles';
import { steamDlcUrl, type RailcarSpec } from '@/lib/simrail/railcarSpecs';
import { aspectText, formatIndicatedSpeed } from '@/lib/simrail/signals';
import { useT } from '@/lib/i18n';
import {
  cn,
  compassPoint,
  formatDelay,
  formatDistance,
  formatStoppedFor,
  formatTime,
  initials,
} from '@/lib/utils';
import { useNow } from '@/lib/useNow';

interface TrainSheetProps {
  train: Train | null;
  serverCode: string | null;
  driver: SteamProfile | undefined;
  isFollowing: boolean;
  getGameTime: () => Date | null;
  onClose: () => void;
  onFocus: (train: Train) => void;
  onToggleFollow: (train: Train) => void;
}

export function TrainSheet({
  train,
  serverCode,
  driver,
  isFollowing,
  getGameTime,
  onClose,
  onFocus,
  onToggleFollow,
}: TrainSheetProps) {
  const t = useT();
  const now = useNow();
  const { timetable, timetableLoading, delay, delayHistory } = useTrainProgress(
    serverCode,
    train,
    getGameTime,
  );

  const lead = useMemo(() => (train ? leadVehicle(train.vehicles) : null), [train]);
  const consist = useMemo(() => (train ? parseConsist(train.vehicles) : []), [train]);

  return (
    <SidePanel open={Boolean(train)} onClose={onClose} label={train?.number ?? 'Train'}>
        {train && (
          <>
            {/* Hero: generated illustration of the leading traction unit. */}
            {lead && (
              <div
                className="relative flex shrink-0 items-end justify-center overflow-hidden px-5 pb-1 pt-5"
                style={{
                  background: `radial-gradient(120% 90% at 50% 0%, ${CATEGORY_COLORS[lead.category]}1f, transparent 72%)`,
                }}
              >
                {/* A real photo (locomotives/EMUs in the vendored spec table)
                    gets more room and full colour; the generated silhouette
                    stays modest so it frames the header rather than competing
                    with it. */}
                <VehicleArt
                  vehicle={lead}
                  animated
                  className={
                    lead.imageUrl
                      ? 'w-[85%] max-w-[20rem]'
                      : 'w-[62%] max-w-[15rem] text-foreground/45 opacity-90'
                  }
                />
              </div>
            )}

            <PanelHeader className="shrink-0 border-b border-border px-5 pb-4 pt-3">
              <div className="flex items-start gap-3 pr-8">
                <div
                  className={cn(
                    'grid h-11 w-11 shrink-0 place-items-center rounded-xl border',
                    train.isPlayer
                      ? 'border-sky-500/25 bg-sky-500/10 text-sky-500'
                      : 'border-border bg-secondary text-muted-foreground',
                  )}
                >
                  <TrainIcon className="h-5 w-5" />
                </div>

                <div className="min-w-0 flex-1">
                  <PanelTitle className="flex items-center gap-2 text-xl">
                    <span className="tabular font-board text-[1.6rem] font-bold leading-none">
                      {train.number}
                    </span>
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
                  </PanelTitle>
                  <PanelDescription className="truncate">
                    {train.name}
                    {lead && <span className="text-foreground/70"> · {lead.model}</span>}
                  </PanelDescription>
                </div>
              </div>

              <div className="flex items-center gap-2 pt-1">
                <Badge variant={train.isPlayer ? 'info' : 'secondary'}>
                  {train.isPlayer ? (
                    t.train.player
                  ) : (
                    <>
                      <Bot className="h-3 w-3" /> {t.train.bot}
                    </>
                  )}
                </Badge>
                {train.inBorderStationArea && (
                  <Badge variant="outline">{t.train.outsideArea}</Badge>
                )}

                <div className="ml-auto flex items-center gap-1">
                  <Button
                    size="sm"
                    variant={isFollowing ? 'default' : 'ghost'}
                    className="h-7 gap-1.5 px-2 text-xs"
                    onClick={() => onToggleFollow(train)}
                    aria-pressed={isFollowing}
                  >
                    <Locate className={cn('h-3.5 w-3.5', isFollowing && 'animate-pulse')} />
                    {isFollowing ? t.train.following : t.train.follow}
                  </Button>
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    onClick={() => onFocus(train)}
                    aria-label={t.train.centre}
                  >
                    <Crosshair className="h-3.5 w-3.5" />
                  </Button>
                  {serverCode && (
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      asChild
                      aria-label={t.train.liveView}
                      title={t.train.liveView}
                    >
                      <a
                        href={`/${serverCode}/train/${train.number}`}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <Maximize2 className="h-3.5 w-3.5" />
                      </a>
                    </Button>
                  )}
                </div>
              </div>
            </PanelHeader>

            <ScrollArea className="flex-1">
              <div className="flex flex-col gap-5 px-5 py-5">
                <DriverCard train={train} driver={driver} />

                <RouteStrip train={train} />

                {lead?.spec && <LeadSpecCard spec={lead.spec} />}

                <div className="grid grid-cols-2 gap-2.5">
                  <Metric
                    icon={<Gauge className="h-3.5 w-3.5" />}
                    label={t.train.speed}
                    value={`${train.velocity}`}
                    unit="km/h"
                    emphasis
                    note={
                      train.stoppedSince !== null
                        ? t.train.stoppedFor.replace(
                            '{time}',
                            formatStoppedFor(train.stoppedSince, train.stoppedSinceExact, now),
                          )
                        : undefined
                    }
                  />
                  <Metric
                    icon={<Route className="h-3.5 w-3.5" />}
                    label={t.train.heading}
                    value={compassPoint(train.bearing)}
                    unit={train.bearing !== null ? `${Math.round(train.bearing)}°` : undefined}
                  />
                </div>

                <NextSignalCard train={train} />

                <Separator />

                <TimetableSection
                  loading={timetableLoading}
                  timetable={timetable}
                  currentIndex={train.timetableIndex}
                  delayHistory={delayHistory}
                />

                {consist.length > 0 && (
                  <>
                    <Separator />
                    <section className="flex flex-col gap-2.5">
                      <SectionLabel icon={<Weight className="h-3.5 w-3.5" />}>
                        {t.train.consist} ({consist.length})
                      </SectionLabel>

                      <ul className="flex flex-col gap-1.5">
                        {consist.map((vehicle, index) => (
                          <motion.li
                            key={`${vehicle.raw}-${index}`}
                            initial={{ opacity: 0, y: 6 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{
                              delay: Math.min(index * 0.025, 0.3),
                              duration: 0.22,
                              ease: [0.22, 1, 0.36, 1],
                            }}
                            className="flex items-center gap-2.5 rounded-lg border border-border bg-secondary/40 px-2.5 py-1.5"
                          >
                            <span className="w-16 shrink-0">
                              <VehicleArt vehicle={vehicle} className="text-foreground/45" />
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-[12px] font-medium">
                                {vehicle.model}
                              </span>
                              <span className="block truncate font-mono text-[10px] text-muted-foreground">
                                {vehicle.number ?? '—'}
                              </span>
                            </span>

                            {vehicle.cargo && (
                              <span
                                className="shrink-0 rounded-md bg-foreground/[0.06] px-1.5 py-0.5 text-[10px] text-muted-foreground"
                                title={
                                  vehicle.loadWeight
                                    ? `${t.train.loadWeight}: ${vehicle.loadWeight} t`
                                    : undefined
                                }
                              >
                                {cargoLabel(vehicle.cargo.kind, t)}
                                {vehicle.cargo.detail
                                  ? ` ${vehicle.cargo.detail}`
                                  : vehicle.loadWeight
                                    ? ` ${vehicle.loadWeight} t`
                                    : ''}
                              </span>
                            )}

                            {vehicle.brakeRegime && (
                              <span
                                className="grid h-4 w-4 shrink-0 place-items-center rounded border border-border font-mono text-[9px] font-semibold text-muted-foreground"
                                title={`${t.train.brakeRegime}: ${vehicle.brakeRegime}`}
                              >
                                {vehicle.brakeRegime}
                              </span>
                            )}

                            {vehicle.isTraction && (
                              <span
                                className="h-1.5 w-1.5 shrink-0 rounded-full"
                                style={{ background: CATEGORY_COLORS[vehicle.category] }}
                                title={t.train.traction}
                              />
                            )}
                          </motion.li>
                        ))}
                      </ul>
                    </section>
                  </>
                )}
              </div>
            </ScrollArea>
          </>
        )}
    </SidePanel>
  );
}

/* -------------------------------------------------------------------------- */

export function DriverCard({ train, driver }: { train: Train; driver: SteamProfile | undefined }) {
  const t = useT();

  if (!train.isPlayer) {
    return (
      <div className="flex items-center gap-3 rounded-xl border border-border bg-secondary/40 p-3">
        <div className="grid h-10 w-10 place-items-center rounded-full bg-secondary text-muted-foreground">
          <Bot className="h-5 w-5" />
        </div>
        <div className="min-w-0">
          <p className="text-sm font-medium">{t.train.aiDriver}</p>
          <p className="text-xs text-muted-foreground">{t.train.aiDriverDesc}</p>
        </div>
      </div>
    );
  }

  // Xbox players have no SteamID, so there is no profile to resolve — but they
  // are still human and must not be shown as a bot.
  if (!train.driverSteamId) {
    return (
      <div className="flex items-center gap-3 rounded-xl border border-emerald-500/20 bg-emerald-500/[0.06] p-3">
        <div className="grid h-10 w-10 place-items-center rounded-full bg-emerald-500/10 text-emerald-500">
          <Gamepad2 className="h-5 w-5" />
        </div>
        <div className="min-w-0">
          <p className="text-sm font-medium">{t.train.xbox}</p>
          <p className="text-xs text-muted-foreground">{t.train.xboxDesc}</p>
        </div>
      </div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
      className="flex items-center gap-3 rounded-xl border border-sky-500/20 bg-sky-500/[0.06] p-3"
    >
      <Avatar className="h-11 w-11">
        {driver?.avatar && <AvatarImage src={driver.avatar} alt={driver.name} />}
        <AvatarFallback>{driver ? initials(driver.name) : '··'}</AvatarFallback>
      </Avatar>

      <div className="min-w-0 flex-1">
        {driver ? (
          <p className="truncate text-sm font-medium">{driver.name}</p>
        ) : (
          <Skeleton className="h-4 w-28" />
        )}
        <p className="truncate font-mono text-[10.5px] text-muted-foreground">
          {train.driverSteamId}
        </p>
      </div>

      {driver?.profileUrl && (
        <Button asChild size="sm" variant="ghost" className="h-7 gap-1 px-2 text-xs">
          <a href={driver.profileUrl} target="_blank" rel="noopener noreferrer">
            {t.common.steamProfile}
            <ExternalLink className="h-3 w-3" />
          </a>
        </Button>
      )}
    </motion.div>
  );
}

/* -------------------------------------------------------------------------- */

export function RouteStrip({ train }: { train: Train }) {
  const t = useT();
  return (
    <div className="flex items-center gap-2 rounded-xl border border-border bg-secondary/40 px-3.5 py-3">
      <div className="min-w-0 flex-1">
        <p className="text-[10px] uppercase tracking-wider text-muted-foreground">{t.train.from}</p>
        <p className="truncate text-sm font-medium">{train.startStation}</p>
      </div>
      <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground" />
      <div className="min-w-0 flex-1 text-right">
        <p className="text-[10px] uppercase tracking-wider text-muted-foreground">{t.train.to}</p>
        <p className="truncate text-sm font-medium">{train.endStation}</p>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */

export function NextSignalCard({ train }: { train: Train }) {
  const t = useT();
  const signal = train.nextSignal;

  if (!signal) {
    return (
      <div className="rounded-xl border border-border bg-secondary/40 p-3.5 text-xs text-muted-foreground">
        {t.train.noSignal}
      </div>
    );
  }

  const text = aspectText(signal.aspect, t);
  const pkp = PKP_ASPECT[signal.aspect];

  return (
    <section className="flex flex-col gap-2">
      <SectionLabel icon={<MapPin className="h-3.5 w-3.5" />}>{t.train.nextSignal}</SectionLabel>

      <div className="flex items-center gap-4 rounded-xl border border-border bg-secondary/40 p-3.5">
        {/* The same `Semaphore` instance stays mounted across aspect changes
            (no key, no AnimatePresence) — it's a real signal head, not a
            sign being swapped for another one. Each lamp fades its own
            colour in and out on its own (see `Semaphore.tsx`), so what you
            see is one lamp dimming as another lights, not the whole frame
            disappearing and reappearing. */}
        <Semaphore aspect={signal.aspect} size="lg" />

        <div className="min-w-0 flex-1 space-y-2">
          <div>
            <p className="flex items-baseline gap-2 text-sm font-semibold">
              <span style={{ color: text.color }}>{text.label}</span>
              {pkp.code && (
                <span
                  className="font-board text-[0.95rem] font-semibold text-muted-foreground"
                  title="PKP PLK Ie-1"
                >
                  {pkp.code}
                </span>
              )}
            </p>
            <p className="text-[11px] leading-snug text-muted-foreground">{text.description}</p>
            {pkp.code && !PKP_EXACT_ASPECTS.has(signal.aspect) && signal.speedLimit !== null && (
              <p className="mt-1 text-[11px] leading-snug text-muted-foreground/80">
                {t.signal.classNote
                  .replace('{speed}', String(signal.speedLimit))
                  .replace('{code}', pkp.code)}
              </p>
            )}
          </div>

          <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px]">
            <dt className="text-muted-foreground">{t.train.indicated}</dt>
            <dd className="tabular text-right font-medium">
              {formatIndicatedSpeed(signal.rawSpeed, t)}
            </dd>
            <dt className="text-muted-foreground">{t.train.distance}</dt>
            <dd className="tabular text-right font-medium">{formatDistance(signal.distance)}</dd>
          </dl>

          <p className="truncate font-mono text-[10px] text-muted-foreground/70">{signal.label}</p>
        </div>
      </div>

      <SemaphoreCredit />
    </section>
  );
}

/* -------------------------------------------------------------------------- */

/** The semaphore art's author asked to be credited wherever it is shown. */
function SemaphoreCredit() {
  const t = useT();
  const [before, after = ''] = t.signal.artCredit.split('{author}');

  return (
    <p className="px-1 text-[10px] text-muted-foreground/80">
      {before}
      <a
        href={SEMAPHORE_ART_CREDIT.url}
        target="_blank"
        rel="noopener"
        className="underline decoration-muted-foreground/40 underline-offset-2 hover:text-foreground"
      >
        {SEMAPHORE_ART_CREDIT.author}
      </a>
      {after}
    </p>
  );
}

/* -------------------------------------------------------------------------- */

/** Real specs for the lead unit, from the vendored railcar table. */
function LeadSpecCard({ spec }: { spec: RailcarSpec }) {
  const t = useT();

  return (
    <div className="flex flex-col gap-2 rounded-xl border border-border bg-secondary/40 p-3.5">
      <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px]">
        <span className="flex items-center gap-1.5 text-muted-foreground">
          <Factory className="h-3 w-3" />
          {t.train.producer}
        </span>
        <span className="text-right font-medium">{spec.producer}</span>

        <span className="flex items-center gap-1.5 text-muted-foreground">
          <Calendar className="h-3 w-3" />
          {t.train.years}
        </span>
        <span className="text-right font-medium">{spec.yearsOfProduction}</span>

        <span className="flex items-center gap-1.5 text-muted-foreground">
          <Gauge className="h-3 w-3" />
          {t.train.maxSpeed}
        </span>
        <span className="tabular text-right font-medium">{spec.maxSpeed} km/h</span>

        <span className="flex items-center gap-1.5 text-muted-foreground">
          <Weight className="h-3 w-3" />
          {t.train.tareWeight}
        </span>
        <span className="tabular text-right font-medium">{spec.weight} t</span>
      </div>

      {spec.requiredDlcId && (
        <a
          href={steamDlcUrl(spec.requiredDlcId)}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-1.5 rounded-md bg-foreground/[0.05] px-2 py-1 text-[10px] text-muted-foreground transition-colors hover:text-foreground"
        >
          <Lock className="h-3 w-3" />
          {t.train.requiresDlc}
        </a>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */

function TimetableSection({
  loading,
  timetable,
  currentIndex,
  delayHistory,
}: {
  loading: boolean;
  timetable: Timetable | null;
  currentIndex: number;
  delayHistory: Map<number, Delay>;
}) {
  const t = useT();

  // Every point on the route, not just commercial stops — pass-throughs and
  // technical stops get their own small tag below rather than being dropped,
  // since a full run can genuinely include a lot of them.
  const stops = useMemo(() => timetable?.stops ?? [], [timetable]);

  if (loading) {
    return (
      <section className="flex flex-col gap-2">
        <SectionLabel icon={<Clock className="h-3.5 w-3.5" />}>{t.train.timetable}</SectionLabel>
        <div className="flex flex-col gap-2">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-9 w-full" />
          ))}
        </div>
      </section>
    );
  }

  if (!timetable || stops.length === 0) {
    return (
      <section className="flex flex-col gap-2">
        <SectionLabel icon={<Clock className="h-3.5 w-3.5" />}>{t.train.timetable}</SectionLabel>
        <p className="text-xs text-muted-foreground">{t.train.noTimetable}</p>
      </section>
    );
  }

  return (
    <section className="flex flex-col gap-2.5">
      <SectionLabel icon={<Clock className="h-3.5 w-3.5" />}>
        {t.train.timetable} · {timetable.locoType}
      </SectionLabel>

      <div className="flex gap-3 text-[11px] text-muted-foreground">
        <span>{Math.round(timetable.length)} m</span>
        <span>·</span>
        <span>{Math.round(timetable.weight)} t</span>
        {timetable.continuesAs && (
          <>
            <span>·</span>
            <span>
              {t.common.continuesAs} {timetable.continuesAs}
            </span>
          </>
        )}
      </div>

      <ol className="relative flex flex-col">
        <span className="absolute bottom-2 left-[5px] top-2 w-px bg-border" aria-hidden />

        {stops.map((stop, index) => {
          const passed = stop.index < currentIndex;
          const current = stop.index === currentIndex;
          const stopDelay = passed || current ? delayHistory.get(stop.index) : undefined;

          return (
            <motion.li
              key={`${stop.pointId}-${stop.index}`}
              initial={{ opacity: 0, x: -6 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{
                delay: Math.min(index * 0.02, 0.3),
                duration: 0.22,
                ease: [0.22, 1, 0.36, 1],
              }}
              className={cn(
                'relative flex items-center gap-3 py-1.5 pl-5',
                passed && 'opacity-45',
              )}
            >
              <span className="absolute left-0 grid h-[11px] w-[11px] place-items-center">
                {current && (
                  <span className="absolute h-[11px] w-[11px] animate-ping rounded-full bg-sky-400/60" />
                )}
                <span
                  className={cn(
                    'relative h-[11px] w-[11px] rounded-full border-2 transition-colors',
                    current
                      ? 'border-sky-400 bg-sky-400 shadow-[0_0_10px_theme(colors.sky.400)]'
                      : passed
                        ? 'border-border bg-border'
                        : 'border-border bg-background',
                  )}
                />
              </span>

              <div className="min-w-0 flex-1">
                <div className="flex min-w-0 items-center gap-1.5">
                  <p
                    className={cn(
                      'min-w-0 truncate text-[12.5px]',
                      current ? 'font-semibold text-foreground' : 'font-medium',
                    )}
                  >
                    {stop.displayName}
                  </p>
                  {stop.stopType !== 'CommercialStop' && (
                    <span className="shrink-0 rounded bg-foreground/[0.06] px-1 py-0.5 text-[8.5px] font-medium uppercase tracking-wide text-muted-foreground">
                      {stop.stopType === 'NoStopOver' ? t.train.passThrough : t.train.technicalStop}
                    </span>
                  )}
                </div>
                {(stop.platform || stop.track) && (
                  <p className="text-[10px] text-muted-foreground">
                    {stop.platform && `${t.common.platform} ${stop.platform}`}
                    {stop.platform && stop.track && ' · '}
                    {stop.track && `${t.common.track} ${stop.track}`}
                  </p>
                )}
              </div>

              <div className="tabular shrink-0 text-right text-[11px]">
                {stop.arrival && (
                  <div className="text-muted-foreground">{formatTime(stop.arrival)}</div>
                )}
                {stop.departure && <div className="font-medium">{formatTime(stop.departure)}</div>}
                {stopDelay && (
                  <div
                    className={cn(
                      'font-medium',
                      stopDelay.status === 'major'
                        ? 'text-red-400'
                        : stopDelay.status === 'minor'
                          ? 'text-amber-400'
                          : stopDelay.status === 'early'
                            ? 'text-sky-400'
                            : 'text-emerald-400',
                    )}
                  >
                    {stopDelay.status === 'on-time' ? t.train.onTime : formatDelay(stopDelay.minutes)}
                  </div>
                )}
              </div>
            </motion.li>
          );
        })}
      </ol>
    </section>
  );
}

/* -------------------------------------------------------------------------- */

/** Cargo type is encoded in the asset name after `@`, e.g. `…@Coal`. */
function cargoLabel(kind: CargoKind, t: Dictionary): string {
  const map: Record<CargoKind, string> = {
    coal: t.cargo.coal,
    ballast: t.cargo.ballast,
    sand: t.cargo.sand,
    wood: t.cargo.wood,
    petrol: t.cargo.petrol,
    ethanol: t.cargo.ethanol,
    gas: t.cargo.gas,
    containers: t.cargo.containers,
    other: t.cargo.other,
  };
  return map[kind];
}

function SectionLabel({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <h3 className="flex items-center gap-1.5 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
      {icon}
      {children}
    </h3>
  );
}

export function Metric({
  icon,
  label,
  value,
  unit,
  emphasis,
  note,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  unit?: string;
  emphasis?: boolean;
  /** Small line under the value, e.g. how long the train has been standing. */
  note?: string;
}) {
  return (
    <div className="rounded-xl border border-border bg-secondary/40 px-3.5 py-3">
      <p className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-muted-foreground">
        {icon}
        {label}
      </p>
      <p className="mt-1 flex items-baseline gap-1">
        {/* `popLayout` pulls the exiting value out of flow, mirroring the
            header StatsBar's live counters — this one ticks with the poll
            too (velocity, heading), so it gets the same little life. */}
        <span
          className={cn(
            'tabular relative inline-block font-board font-semibold',
            emphasis ? 'text-[1.75rem] leading-none' : 'text-xl leading-none',
          )}
        >
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.span
              key={value}
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 4 }}
              transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
              className="inline-block"
            >
              {value}
            </motion.span>
          </AnimatePresence>
        </span>
        {unit && <span className="text-[11px] text-muted-foreground">{unit}</span>}
      </p>
      {note && <p className="mt-1 text-[11px] text-muted-foreground">{note}</p>}
    </div>
  );
}
