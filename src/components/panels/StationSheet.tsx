'use client';

import { useMemo, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  ArrowUp,
  Bot,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Crosshair,
  ExternalLink,
  Eye,
  MapPin,
  Signal,
  User,
} from 'lucide-react';

import { SidePanel, PanelTitle } from '@/components/ui/panel';
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
  ScrollArea,
  Skeleton,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/primitives';
import { Button } from '@/components/ui/button';
import { VehicleArt } from '@/components/vehicles/VehicleArt';

import type { Station, SteamProfile, Train } from '@/lib/simrail/types';
import { boardRows, type BoardMode, type BoardRow, type BoardStatus } from '@/lib/simrail/board';
import { useStationBoard } from '@/lib/simrail/hooks';
import { distanceMeters } from '@/lib/simrail/geo';
import { leadVehicle } from '@/lib/simrail/vehicles';
import { useT } from '@/lib/i18n';
import { useViewers } from '@/lib/presence';
import { useNow } from '@/lib/useNow';
import { cn, formatDistance, formatTime, initials } from '@/lib/utils';

/**
 * Station panel — the dispatcher's desk.
 *
 * Laid out like the station's own departure board rather than a profile
 * card: the name on a yellow board plate, who is on duty, and then what
 * matters at a signal box — which trains are coming, when, how late, and to
 * which platform. The board is built from every train's timetable
 * (`/api/simrail/board`) joined with the live train list, so each row also
 * says whether that train is still on its way, standing here, or gone.
 */

interface StationSheetProps {
  station: Station | null;
  dispatcher: SteamProfile | undefined;
  /** Trains within a few km, nearest first. */
  nearbyTrains: Train[];
  /** Every live train on the server, for the board's live status. */
  trains: Train[];
  serverCode: string | null;
  getGameTime: () => Date | null;
  onClose: () => void;
  onFocus: (station: Station) => void;
  onSelectTrain: (train: Train) => void;
}

type T = ReturnType<typeof useT>;

export function StationSheet({ station, onClose, ...rest }: StationSheetProps) {
  return (
    <SidePanel open={Boolean(station)} onClose={onClose} label={station?.name ?? 'Station'}>
      {station && <StationSheetContent key={station.id} station={station} {...rest} />}
    </SidePanel>
  );
}

/** Keyed per station, so photo index and board tab reset on a jump between stations. */
function StationSheetContent({
  station,
  dispatcher,
  nearbyTrains,
  trains,
  serverCode,
  getGameTime,
  onFocus,
  onSelectTrain,
}: Omit<StationSheetProps, 'station' | 'onClose'> & { station: Station }) {
  const t = useT();
  const [mode, setMode] = useState<BoardMode>('departures');
  // Re-render every 15 s so "in 3 min" and the clock keep moving between polls.
  useNow(15_000);
  const gameTime = getGameTime();

  const { board, error, isLoading } = useStationBoard(serverCode, station.name);
  // `gameTime` is a fresh Date every render; the board only moves by the minute.
  const gameMinute = gameTime ? Math.floor(gameTime.getTime() / 60_000) : null;
  const rows = useMemo(
    () =>
      board
        ? boardRows(board, trains, gameMinute === null ? null : new Date(gameMinute * 60_000), mode)
        : [],
    [board, trains, mode, gameMinute],
  );

  const next = rows.find((row) => row.status !== 'gone');
  const minutesToNext =
    next && gameTime ? Math.max(0, Math.round((next.expected.getTime() - gameTime.getTime()) / 60_000)) : null;

  return (
    <>
      <StationHeader station={station} onFocus={onFocus} t={t} />

      <ScrollArea className="flex-1">
        <div className="flex flex-col gap-4 px-5 pb-6 pt-4">
          <DutyCard station={station} dispatcher={dispatcher} t={t} />

          <dl className="grid grid-cols-3 divide-x divide-border rounded-xl border border-border bg-secondary/40">
            <Figure label={t.station.inArea} value={String(nearbyTrains.length)} />
            <Figure
              label={t.station.nextTrain}
              value={
                minutesToNext === null
                  ? '—'
                  : minutesToNext === 0
                    ? t.station.now
                    : t.station.inMin.replace('{min}', String(minutesToNext))
              }
            />
            <Figure label={t.station.gameTime} value={formatTime(gameTime)} />
          </dl>

          <section className="flex flex-col gap-2" aria-label={t.station[mode]}>
            <div role="tablist" className="grid grid-cols-2 gap-1 rounded-lg bg-secondary/60 p-1">
              {(['departures', 'arrivals'] as const).map((key) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={mode === key}
                  onClick={() => setMode(key)}
                  className={cn(
                    'rounded-md py-1.5 font-board text-[0.95rem] font-semibold tracking-wide transition-colors',
                    mode === key
                      ? 'bg-board text-board-ink shadow-sm'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  {t.station[key]}
                </button>
              ))}
            </div>

            <DepartureBoard
              rows={rows}
              mode={mode}
              loading={isLoading && !board}
              failed={Boolean(error) && !board}
              onSelectTrain={onSelectTrain}
              t={t}
            />
          </section>

          <NearbyList
            station={station}
            trains={nearbyTrains}
            onSelectTrain={onSelectTrain}
            t={t}
          />

          <CoordinatesRow station={station} t={t} />
        </div>
      </ScrollArea>
    </>
  );
}

/* -------------------------------------------------------------------------- */
/*  Header: photo strip + yellow name plate                                   */
/* -------------------------------------------------------------------------- */

function StationHeader({
  station,
  onFocus,
  t,
}: {
  station: Station;
  onFocus: (station: Station) => void;
  t: T;
}) {
  const gallery = useMemo(
    () => [station.images.main, ...station.images.additional].filter((url): url is string => Boolean(url)),
    [station.images.main, station.images.additional],
  );
  const [active, setActive] = useState(0);
  const reduceMotion = useReducedMotion();
  const viewers = useViewers('station', station.id);

  return (
    <header className="shrink-0">
      {gallery.length > 0 && (
        <div className="relative h-36 overflow-hidden bg-secondary">
          <AnimatePresence mode="wait" initial={false}>
            <motion.img
              key={gallery[active]}
              src={gallery[active]}
              alt={station.name}
              className="h-full w-full object-cover"
              loading="lazy"
              initial={reduceMotion ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.3 }}
            />
          </AnimatePresence>

          {gallery.length > 1 && (
            <div className="absolute bottom-2 right-2 flex items-center gap-1 rounded-full bg-black/45 p-0.5 text-white/90 backdrop-blur">
              <button
                type="button"
                onClick={() => setActive((i) => (i - 1 + gallery.length) % gallery.length)}
                aria-label={t.station.prevPhoto}
                className="grid h-6 w-6 place-items-center rounded-full hover:bg-white/15"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <span className="tabular px-0.5 text-[10px] font-medium">
                {active + 1}/{gallery.length}
              </span>
              <button
                type="button"
                onClick={() => setActive((i) => (i + 1) % gallery.length)}
                aria-label={t.station.nextPhoto}
                className="grid h-6 w-6 place-items-center rounded-full hover:bg-white/15"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* The station's name board. */}
      <div className={cn('bg-board px-5 pb-3.5 text-board-ink', gallery.length > 0 ? 'pt-3' : 'pt-5 pr-12')}>
        <div className="flex items-start gap-3">
          <PanelTitle className="min-w-0 flex-1 text-balance font-board text-[1.9rem] font-bold leading-[0.95] text-board-ink">
            {station.name}
          </PanelTitle>
          <Tooltip>
            <TooltipTrigger asChild>
              <span className="mt-0.5 shrink-0 cursor-default rounded-[4px] bg-board-ink px-2 py-1 font-board text-lg font-bold uppercase leading-none text-board">
                {station.prefix}
              </span>
            </TooltipTrigger>
            <TooltipContent>{t.station.prefixTip}</TooltipContent>
          </Tooltip>
        </div>

        <div className="mt-2.5 flex items-center gap-3">
          <Tooltip>
            <TooltipTrigger asChild>
              <span className="flex cursor-default items-center gap-1.5 text-[11px] font-medium text-board-ink/75">
                {t.station.difficulty}
                <span className="flex gap-[3px]" aria-label={`${station.difficulty}/5`}>
                  {[1, 2, 3, 4, 5].map((step) => (
                    <span
                      key={step}
                      className={cn(
                        'h-2 w-3.5 rounded-[2px]',
                        step <= station.difficulty ? 'bg-board-ink' : 'bg-board-ink/20',
                      )}
                    />
                  ))}
                </span>
              </span>
            </TooltipTrigger>
            <TooltipContent>{t.station.difficultyTip}</TooltipContent>
          </Tooltip>

          {viewers !== null && viewers > 1 && (
            <span
              className="tabular flex items-center gap-1 text-[11px] font-medium text-board-ink/75"
              title={t.watched.viewersTitle}
            >
              <Eye className="h-3.5 w-3.5" />
              {t.watched.watchingNow.replace('{n}', String(viewers))}
            </span>
          )}

          <Button
            size="sm"
            variant="ghost"
            className="ml-auto h-7 gap-1.5 px-2 text-xs text-board-ink hover:bg-board-ink/10 hover:text-board-ink"
            onClick={() => onFocus(station)}
          >
            <Crosshair className="h-3.5 w-3.5" />
            {t.train.centre}
          </Button>
        </div>
      </div>
    </header>
  );
}

/* -------------------------------------------------------------------------- */
/*  Who is on duty                                                            */
/* -------------------------------------------------------------------------- */

function DutyCard({
  station,
  dispatcher,
  t,
}: {
  station: Station;
  dispatcher: SteamProfile | undefined;
  t: T;
}) {
  if (station.isPlayerDispatched && station.dispatcherSteamId) {
    return (
      <div className="flex items-center gap-3 rounded-xl border border-amber-500/25 bg-amber-500/[0.07] p-3">
        <div className="relative">
          <Avatar className="h-11 w-11">
            {dispatcher?.avatar && <AvatarImage src={dispatcher.avatar} alt={dispatcher.name} />}
            <AvatarFallback>{dispatcher ? initials(dispatcher.name) : '··'}</AvatarFallback>
          </Avatar>
          <span className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-card bg-emerald-500" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1 text-[11px] font-medium text-amber-600 dark:text-amber-400">
            <User className="h-3 w-3" />
            {t.station.onDuty}
          </p>
          {dispatcher ? (
            <p className="truncate text-sm font-semibold">{dispatcher.name}</p>
          ) : (
            <Skeleton className="mt-0.5 h-4 w-28" />
          )}
        </div>
        {dispatcher?.profileUrl && (
          <Button asChild size="sm" variant="ghost" className="h-7 gap-1 px-2 text-xs">
            <a href={dispatcher.profileUrl} target="_blank" rel="noopener noreferrer">
              {t.common.steamProfile}
              <ExternalLink className="h-3 w-3" />
            </a>
          </Button>
        )}
      </div>
    );
  }

  return (
    <div className="flex items-center gap-3 rounded-xl border border-border bg-secondary/40 p-3">
      <div className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-secondary text-muted-foreground">
        <Bot className="h-5 w-5" />
      </div>
      <div className="min-w-0">
        <p className="text-sm font-semibold">{t.station.aiBox}</p>
        <p className="text-xs leading-snug text-muted-foreground">{t.station.aiBoxDesc}</p>
      </div>
    </div>
  );
}

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 px-3 py-2.5">
      <dt className="truncate text-[11px] text-muted-foreground">{label}</dt>
      <dd className="tabular mt-0.5 truncate font-board text-xl font-semibold leading-none">{value}</dd>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Departure / arrival board                                                 */
/* -------------------------------------------------------------------------- */

const BOARD_GRID = 'grid grid-cols-[3.4rem_minmax(0,1fr)_3.6rem] items-start gap-x-3';
const BOARD_LIMIT = 24;

const STATUS_STYLE: Record<BoardStatus, string> = {
  approaching: 'text-sky-300',
  here: 'text-emerald-300',
  gone: 'text-white/45',
  planned: 'text-white/55',
};

function statusLabel(status: BoardStatus, t: T): string {
  switch (status) {
    case 'approaching':
      return t.station.statusApproaching;
    case 'here':
      return t.station.statusHere;
    case 'gone':
      return t.station.statusGone;
    default:
      return t.station.statusPlanned;
  }
}

function platformText(row: BoardRow): string {
  const { platform, track } = row.entry;
  if (!platform && track === null) return '—';
  return `${platform ?? '–'} / ${track ?? '–'}`;
}

/**
 * Always dark navy with yellow times, in both UI themes — it stands for the
 * physical board on the platform, the same way the lobby does.
 */
function DepartureBoard({
  rows,
  mode,
  loading,
  failed,
  onSelectTrain,
  t,
}: {
  rows: BoardRow[];
  mode: BoardMode;
  loading: boolean;
  failed: boolean;
  onSelectTrain: (train: Train) => void;
  t: T;
}) {
  const shown = rows.slice(0, BOARD_LIMIT);

  return (
    <div className="overflow-hidden rounded-xl bg-board-ink text-white shadow-[inset_0_0_0_1px_rgb(255_255_255/0.06)]">
      <div className={cn(BOARD_GRID, 'border-b border-white/10 px-3 py-2 text-[10.5px] font-medium text-white/55')}>
        <span>{t.station.colTime}</span>
        <span>
          {t.station.colTrain} · {mode === 'departures' ? t.station.colTo : t.station.colFrom}
        </span>
        <span className="text-right">{t.station.colPlatform}</span>
      </div>

      {loading ? (
        <ul>
          {Array.from({ length: 4 }, (_, i) => (
            <li key={i} className={cn(BOARD_GRID, 'border-b border-white/[0.06] px-3 py-2.5 last:border-0')}>
              <span className="h-5 w-11 animate-pulse rounded bg-white/10" />
              <span className="h-4 w-40 animate-pulse rounded bg-white/10" />
              <span className="ml-auto h-4 w-8 animate-pulse rounded bg-white/10" />
            </li>
          ))}
        </ul>
      ) : failed ? (
        <p className="px-3 py-5 text-center text-xs text-white/60">{t.station.boardError}</p>
      ) : shown.length === 0 ? (
        <p className="px-3 py-5 text-center text-xs text-white/60">{t.station.boardEmpty}</p>
      ) : (
        <ul>
          {shown.map((row) => (
            <BoardRowItem
              key={`${row.entry.number}-${row.entry.firstIndex}`}
              row={row}
              mode={mode}
              onSelectTrain={onSelectTrain}
              t={t}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

function BoardRowItem({
  row,
  mode,
  onSelectTrain,
  t,
}: {
  row: BoardRow;
  mode: BoardMode;
  onSelectTrain: (train: Train) => void;
  t: T;
}) {
  const { entry, train, delay, status } = row;
  const late = delay !== null && delay >= 2 && status !== 'gone';
  const place = mode === 'departures' ? entry.to : entry.from;
  const clickable = Boolean(train);

  const body = (
    <>
      <span className="flex flex-col">
        <span
          className={cn(
            'tabular font-board text-[1.3rem] font-semibold leading-none',
            status === 'gone' ? 'text-board/45' : 'text-board',
          )}
        >
          {formatTime(row.scheduled)}
        </span>
        {late && (
          <span
            className={cn(
              'tabular mt-1 w-fit rounded-[3px] px-1 font-board text-[0.8rem] font-semibold leading-tight',
              delay > 5 ? 'bg-red-500/90 text-white' : 'bg-amber-400/90 text-board-ink',
            )}
          >
            +{delay}′
          </span>
        )}
      </span>

      <span className="min-w-0">
        <span className="flex items-baseline gap-1.5">
          <span className="shrink-0 rounded-[3px] bg-white/10 px-1 font-board text-[0.8rem] font-semibold leading-snug text-white/80">
            {entry.category}
          </span>
          <span className="tabular shrink-0 font-board text-[1rem] font-semibold leading-none">{entry.number}</span>
          {train?.isPlayer && <User className="h-3 w-3 shrink-0 self-center text-sky-300" aria-hidden="true" />}
        </span>
        <span
          className={cn(
            'mt-1 block truncate text-[13px] font-medium leading-tight',
            status === 'gone' ? 'text-white/45' : 'text-white',
          )}
        >
          {place}
        </span>
        <span className="mt-0.5 flex items-center gap-1.5 text-[11px] leading-tight">
          <span className={cn('flex items-center gap-1', STATUS_STYLE[status])}>
            {status === 'here' && <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />}
            {statusLabel(status, t)}
          </span>
          {row.passing && <span className="text-white/45">· {t.station.passing}</span>}
          {entry.point && (
            <span className="truncate text-white/45">· {t.station.via.replace('{point}', entry.point)}</span>
          )}
        </span>
      </span>

      <span
        className={cn(
          'tabular text-right font-board text-[1rem] font-semibold leading-none',
          status === 'gone' ? 'text-white/40' : 'text-white/90',
        )}
      >
        {platformText(row)}
      </span>
    </>
  );

  const rowClass = cn(BOARD_GRID, 'w-full px-3 py-2.5 text-left');

  return (
    <li className="border-b border-white/[0.06] last:border-0">
      {clickable ? (
        <button
          type="button"
          onClick={() => train && onSelectTrain(train)}
          className={cn(rowClass, 'transition-colors hover:bg-white/[0.05] focus-visible:bg-white/[0.07] focus-visible:outline-none')}
        >
          {body}
        </button>
      ) : (
        <div className={rowClass}>{body}</div>
      )}
    </li>
  );
}

/* -------------------------------------------------------------------------- */
/*  Trains in the area                                                        */
/* -------------------------------------------------------------------------- */

function NearbyList({
  station,
  trains,
  onSelectTrain,
  t,
}: {
  station: Station;
  trains: Train[];
  onSelectTrain: (train: Train) => void;
  t: T;
}) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
        <Signal className="h-3.5 w-3.5" />
        {t.station.nearby}
        <span className="tabular rounded-full bg-secondary px-1.5 text-[10px]">{trains.length}</span>
      </h3>

      {trains.length === 0 ? (
        <p className="text-xs text-muted-foreground">{t.station.noNearby}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-border overflow-hidden rounded-xl border border-border">
          {trains.map((train) => {
            const lead = leadVehicle(train.vehicles);
            const distance = distanceMeters(station.position, train.position);
            return (
              <li key={train.id}>
                <button
                  type="button"
                  onClick={() => onSelectTrain(train)}
                  className="flex w-full items-center gap-2.5 px-3 py-2 text-left transition-colors hover:bg-secondary/70"
                >
                  {lead ? (
                    <span className="h-7 w-10 shrink-0 overflow-hidden rounded-md bg-black/30">
                      <VehicleArt vehicle={lead} className="h-full w-full object-cover" />
                    </span>
                  ) : (
                    <span className="h-7 w-10 shrink-0 rounded-md bg-secondary" />
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5">
                      {train.isPlayer ? (
                        <User className="h-3 w-3 shrink-0 text-sky-500" />
                      ) : (
                        <Bot className="h-3 w-3 shrink-0 text-muted-foreground" />
                      )}
                      <span className="tabular font-board text-[0.95rem] font-semibold leading-none">
                        {train.number}
                      </span>
                    </span>
                    <span className="block truncate text-[11px] text-muted-foreground">
                      {train.startStation} → {train.endStation}
                    </span>
                  </span>
                  <span className="flex shrink-0 flex-col items-end gap-0.5">
                    <span className="tabular text-[11px] font-medium">
                      {Math.round(train.velocity)} km/h
                    </span>
                    <span className="tabular flex items-center gap-1 text-[10px] text-muted-foreground">
                      {train.bearing !== null && (
                        <ArrowUp className="h-2.5 w-2.5" style={{ transform: `rotate(${train.bearing}deg)` }} />
                      )}
                      {formatDistance(distance)}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function CoordinatesRow({ station, t }: { station: Station; t: T }) {
  const [copied, setCopied] = useState(false);
  const text = `${station.position.lat.toFixed(5)}, ${station.position.lng.toFixed(5)}`;

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          onClick={() => {
            void navigator.clipboard.writeText(text);
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1500);
          }}
          className="flex w-fit items-center gap-2 rounded-md px-1 py-0.5 text-[11px] text-muted-foreground transition-colors hover:text-foreground"
        >
          <MapPin className="h-3 w-3" />
          <span className="tabular font-mono">{text}</span>
          {copied ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
        </button>
      </TooltipTrigger>
      <TooltipContent>{copied ? t.station.copied : t.station.copyCoords}</TooltipContent>
    </Tooltip>
  );
}
