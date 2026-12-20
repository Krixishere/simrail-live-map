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
  Eye,
  Gamepad2,
  Gauge,
  Lock,
  Locate,
  MapPin,
  Maximize2,
  Route,
  SearchX,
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
  parseConsist,
  type CargoKind,
  type VehicleInfo,
} from '@/lib/simrail/vehicles';
import { steamDlcUrl } from '@/lib/simrail/railcarSpecs';
import type { VehiclePhotoCredit } from '@/lib/simrail/wagonPhotos';
import {
  TRAIN_KIND_COLORS,
  consistTotals,
  groupConsist,
  trainKind,
  vehicleLength,
  type ConsistGroup,
  type TrainKind,
} from '@/lib/simrail/trainKind';
import { aspectText, formatIndicatedSpeed } from '@/lib/simrail/signals';
import { useT } from '@/lib/i18n';
import { useViewers } from '@/lib/presence';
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

  const consist = useMemo(() => (train ? parseConsist(train.vehicles) : []), [train]);
  const lead = useMemo(() => consist.find((v) => v.isTraction) ?? consist[0] ?? null, [consist]);
  const kind = useMemo(() => trainKind(train?.name, consist), [train?.name, consist]);
  const viewers = useViewers('train', train?.id);

  return (
    <SidePanel open={Boolean(train)} onClose={onClose} label={train?.number ?? 'Train'}>
        {train && (
          <>
            <TrainHero lead={lead} kind={kind} code={train.name} />

            <PanelHeader className="shrink-0 border-b border-border px-5 pb-4 pt-3">
              <div className="flex items-start gap-3 pr-8">
                <div className="min-w-0 flex-1">
                  <PanelTitle className="flex items-center gap-2 text-xl">
                    <span className="tabular font-board text-[1.75rem] font-bold leading-none">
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
                  {consist.length > 0 && (
                    <PanelDescription className="truncate">
                      {formationText(consist, lead, t)}
                    </PanelDescription>
                  )}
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
                {viewers !== null && viewers > 1 && (
                  <Badge variant="outline" className="tabular gap-1" title={t.watched.viewersTitle}>
                    <Eye className="h-3 w-3 text-emerald-500" />
                    {t.watched.watchingNow.replace('{n}', String(viewers))}
                  </Badge>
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

                <ConsistSection consist={consist} kind={kind} timetable={timetable} />

                <NextSignalCard train={train} />

                <Separator />

                <TimetableSection
                  loading={timetableLoading}
                  timetable={timetable}
                  currentIndex={train.timetableIndex}
                  delayHistory={delayHistory}
                />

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
export function SemaphoreCredit() {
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

/**
 * The lead unit's photo with a plate saying what kind of train this is, in
 * the colour of that kind. Without a photo the box says so instead of
 * standing in a drawing.
 */
export function TrainHero({
  lead,
  kind,
  code,
}: {
  lead: VehicleInfo | null;
  kind: TrainKind;
  code: string;
}) {
  const t = useT();

  return (
    <div className="relative h-40 shrink-0 overflow-hidden bg-secondary/40">
      {lead ? (
        <VehicleArt
          key={lead.raw}
          vehicle={lead}
          animated
          missingLabel={t.train.photoNotFound}
          className="h-full w-full rounded-none border-0 bg-transparent object-cover text-xs"
        />
      ) : (
        <div className="grid h-full place-items-center text-muted-foreground/40">
          <SearchX className="h-8 w-8" aria-hidden />
        </div>
      )}

      <div
        className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-card via-card/50 to-transparent"
        aria-hidden
      />

      <div className="absolute bottom-3 left-5 flex items-stretch overflow-hidden rounded-md shadow-[0_2px_10px_rgba(0,0,0,0.3)]">
        {code && (
          <span
            className="grid place-items-center px-2 font-board text-[15px] font-bold leading-none tracking-wide text-white"
            style={{ background: TRAIN_KIND_COLORS[kind] }}
          >
            {code}
          </span>
        )}
        <span className="bg-card/90 px-2.5 py-1 text-[12.5px] font-semibold leading-tight backdrop-blur">
          {t.train.kinds[kind]}
        </span>
      </div>

      {lead?.imageCredit && (
        <PhotoCredit
          credit={lead.imageCredit}
          className="absolute right-12 top-2.5 max-w-[60%] truncate rounded bg-black/55 px-1.5 py-0.5 text-white/85"
        />
      )}
    </div>
  );
}

/** One line under the train number: what pulls it and how much it pulls. */
function formationText(
  consist: VehicleInfo[],
  lead: VehicleInfo | null,
  t: Dictionary,
): string | null {
  if (!lead || consist.length === 0) return null;

  const traction = consist.filter((v) => v.isTraction);
  const wagons = consist.length - traction.length;
  const models = [...new Set(traction.map((v) => v.model))];
  const model =
    traction.length > 1 && models.length === 1
      ? `${traction.length}× ${models[0]}`
      : models.join(' + ') || lead.model;

  if (wagons === 0) {
    return traction.every((v) => v.category === 'emu')
      ? t.train.formationEmu.replace('{model}', model)
      : t.train.formationLight.replace('{model}', model);
  }
  if (traction.length === 0) return `${t.train.vehicles}: ${consist.length}`;
  return t.train.formationHauled.replace('{model}', model).replace('{count}', String(wagons));
}

/* -------------------------------------------------------------------------- */

/**
 * The whole train at a glance: totals, a to-scale strip of every vehicle, and
 * the vehicles grouped by type with their photos.
 */
export function ConsistSection({
  consist,
  kind,
  timetable,
}: {
  consist: VehicleInfo[];
  kind: TrainKind;
  timetable: Timetable | null;
}) {
  const t = useT();
  const groups = useMemo(() => groupConsist(consist), [consist]);
  const totals = useMemo(() => consistTotals(consist), [consist]);

  if (consist.length === 0) {
    return (
      <section className="flex flex-col gap-2">
        <SectionLabel icon={<Weight className="h-3.5 w-3.5" />}>{t.train.consist}</SectionLabel>
        <div className="flex items-center gap-3 rounded-xl border border-dashed border-foreground/15 p-3.5">
          <SearchX className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden />
          <div className="min-w-0">
            <p className="text-sm font-medium">{t.train.consistNotFound}</p>
            <p className="text-xs text-muted-foreground">{t.train.consistNotFoundDesc}</p>
          </div>
        </div>
      </section>
    );
  }

  // The timetable's own figures are the dispatcher's, so they win; the sums
  // from the spec table are only a fallback and are marked as approximate
  // when a vehicle was missing from it.
  const length = timetable?.length ? timetable.length : totals.length;
  const mass = timetable?.weight ? timetable.weight : totals.mass;
  const approx = !timetable?.length && !totals.exact ? '≈ ' : '';

  return (
    <section className="flex flex-col gap-2.5">
      <SectionLabel icon={<Weight className="h-3.5 w-3.5" />}>{t.train.consist}</SectionLabel>

      <div className="rounded-xl border border-border bg-secondary/40 p-3.5">
        <dl className="grid grid-cols-3 divide-x divide-border text-center">
          <ConsistFigure label={t.train.vehicles} value={String(consist.length)} />
          <ConsistFigure label={t.train.length} value={`${approx}${Math.round(length)}`} unit="m" />
          <ConsistFigure label={t.train.mass} value={`${approx}${Math.round(mass)}`} unit="t" />
        </dl>

        <ConsistStrip consist={consist} kind={kind} />
      </div>

      <ul className="flex flex-col gap-1.5">
        {groups.map((group, index) => (
          <ConsistGroupRow
            key={`${group.key}-${group.from}`}
            group={group}
            kind={kind}
            index={index}
          />
        ))}
      </ul>
    </section>
  );
}

function ConsistFigure({ label, value, unit }: { label: string; value: string; unit?: string }) {
  return (
    <div className="px-1">
      <dt className="text-[10px] text-muted-foreground">{label}</dt>
      <dd className="tabular mt-0.5 font-board text-[1.35rem] font-semibold leading-none">
        {value}
        {unit && <span className="ml-0.5 text-[11px] font-normal text-muted-foreground">{unit}</span>}
      </dd>
    </div>
  );
}

/**
 * Every vehicle as a block as wide as it is long, front of the train on the
 * left. Traction in its own colour, loaded wagons darker than empty ones.
 */
function ConsistStrip({ consist, kind }: { consist: VehicleInfo[]; kind: TrainKind }) {
  const t = useT();

  return (
    <div className="mt-3.5">
      <div className="flex h-3.5 items-stretch gap-px" aria-hidden>
        {consist.map((vehicle, index) => (
          <span
            key={`${vehicle.raw}-${index}`}
            title={`${index + 1}. ${vehicle.designation ?? vehicle.model}${
              vehicle.loadWeight ? ` · ${vehicle.loadWeight} t` : ''
            }`}
            className={cn(
              'min-w-[2px] first:rounded-l-[4px] last:rounded-r-[2px]',
              !vehicle.isTraction &&
                (vehicle.category === 'passenger-car'
                  ? 'opacity-60'
                  : vehicle.loadWeight === 0
                    ? 'bg-foreground/15'
                    : 'bg-foreground/45'),
            )}
            style={{
              flex: `${vehicleLength(vehicle)} 1 0`,
              background:
                vehicle.isTraction
                  ? CATEGORY_COLORS[vehicle.category]
                  : vehicle.category === 'passenger-car'
                    ? TRAIN_KIND_COLORS[kind]
                    : undefined,
            }}
          />
        ))}
      </div>
      <p className="mt-1 text-[10px] text-muted-foreground">← {t.train.front}</p>
    </div>
  );
}

function ConsistGroupRow({
  group,
  kind,
  index,
}: {
  group: ConsistGroup;
  kind: TrainKind;
  index: number;
}) {
  const t = useT();
  const vehicle = group.vehicle;
  const spec = vehicle.spec;
  const title = vehicle.isTraction ? vehicle.model : (vehicle.designation ?? vehicle.model);

  const details = [
    vehicle.isTraction ||
    !vehicle.designation ||
    vehicle.designation.toLowerCase() === vehicle.typeCode.toLowerCase()
      ? null
      : vehicle.typeCode,
    vehicle.isTraction || group.count === 1 ? vehicle.number : null,
    spec?.producer || null,
  ].filter(Boolean);

  const lastPosition = group.from + group.count - 1;

  return (
    <motion.li
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{
        delay: Math.min(index * 0.03, 0.3),
        duration: 0.22,
        ease: [0.22, 1, 0.36, 1],
      }}
      className="flex gap-3 rounded-lg border border-border bg-secondary/40 p-2"
    >
      <div className="w-[6.75rem] shrink-0">
        <VehicleArt
          vehicle={vehicle}
          missingLabel={t.train.photoNotFound}
          className="aspect-[480/203] h-auto text-[9px]"
        />
        {vehicle.imageCredit && (
          <PhotoCredit credit={vehicle.imageCredit} className="mt-0.5 block text-muted-foreground/80" />
        )}
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-1.5">
          {group.count > 1 && (
            <span
              className="tabular font-board text-[15px] font-bold leading-tight"
              style={{ color: TRAIN_KIND_COLORS[kind] }}
            >
              {group.count}×
            </span>
          )}
          <span className="min-w-0 truncate font-board text-[15px] font-semibold leading-tight">
            {title}
          </span>
          <span className="tabular ml-auto shrink-0 text-[10px] text-muted-foreground">
            {group.count > 1 ? `${group.from}–${lastPosition}` : `${group.from}.`}
          </span>
        </div>

        {details.length > 0 && (
          <p className="truncate text-[10.5px] text-muted-foreground">{details.join(' · ')}</p>
        )}

        <div className="mt-1 flex flex-wrap items-center gap-1">
          {vehicle.isTraction && (
            <span className="flex items-center gap-1 rounded-md bg-foreground/[0.06] px-1.5 py-0.5 text-[10px] text-muted-foreground">
              <span
                className="h-1.5 w-1.5 rounded-full"
                style={{ background: CATEGORY_COLORS[vehicle.category] }}
              />
              {t.train.traction}
            </span>
          )}

          {vehicle.loadWeight === 0 ? (
            <span className="rounded-md border border-dashed border-foreground/20 px-1.5 py-0.5 text-[10px] text-muted-foreground">
              {t.train.emptyLoad}
            </span>
          ) : (
            vehicle.cargo && (
              <span
                className="rounded-md bg-foreground/[0.06] px-1.5 py-0.5 text-[10px] text-muted-foreground"
                title={group.load ? `${t.train.loadWeight}: ${group.load} t` : undefined}
              >
                {cargoLabel(vehicle.cargo.kind, t)}
                {vehicle.cargo.detail ? ` ${vehicle.cargo.detail}` : ''}
                {group.load ? ` · ${group.load} t` : ''}
              </span>
            )
          )}

          {vehicle.brakeRegime && (
            <span
              className="grid h-4 w-4 place-items-center rounded border border-border font-mono text-[9px] font-semibold text-muted-foreground"
              title={`${t.train.brakeRegime}: ${vehicle.brakeRegime}`}
            >
              {vehicle.brakeRegime}
            </span>
          )}
        </div>

        {vehicle.isTraction && spec && (
          <p className="tabular mt-1 flex flex-wrap gap-x-2.5 text-[10.5px] text-muted-foreground">
            <span title={t.train.maxSpeed}>
              <Gauge className="mr-0.5 inline h-3 w-3 align-[-2px]" />
              {spec.maxSpeed} km/h
            </span>
            <span title={t.train.tareWeight}>
              <Weight className="mr-0.5 inline h-3 w-3 align-[-2px]" />
              {spec.weight} t
            </span>
            {spec.yearsOfProduction && (
              <span title={t.train.years}>
                <Calendar className="mr-0.5 inline h-3 w-3 align-[-2px]" />
                {spec.yearsOfProduction}
              </span>
            )}
          </p>
        )}

        {vehicle.isTraction && spec?.requiredDlcId && (
          <a
            href={steamDlcUrl(spec.requiredDlcId)}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-1 inline-flex items-center gap-1 text-[10px] text-muted-foreground transition-colors hover:text-foreground"
          >
            <Lock className="h-3 w-3" />
            {t.train.requiresDlc}
          </a>
        )}
      </div>
    </motion.li>
  );
}

/** Commons photos ask for their author and licence wherever they are shown. */
function PhotoCredit({ credit, className }: { credit: VehiclePhotoCredit; className?: string }) {
  const t = useT();
  const text = t.train.photoBy
    .replace('{author}', credit.author)
    .replace('{license}', credit.license);

  return (
    <a
      href={credit.sourceUrl}
      target="_blank"
      rel="noopener"
      title={text}
      className={cn('text-[9px] leading-tight hover:underline', className)}
    >
      {text}
    </a>
  );
}

/* -------------------------------------------------------------------------- */

export function TimetableSection({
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
