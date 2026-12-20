'use client';

import { useEffect, useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Eye, Loader2, PowerOff, RotateCcw, Search, X } from 'lucide-react';

import { Skeleton } from '@/components/ui/primitives';
import { LanguagePicker } from '@/components/LanguagePicker';
import { useT } from '@/lib/i18n';
import { useSiteOnline } from '@/lib/presence';
import type { ServerKick } from '@/lib/simrail/serverWatch';
import type { Server } from '@/lib/simrail/types';
import { cn } from '@/lib/utils';

/**
 * Full-screen server picker shown before the map.
 *
 * Laid out as a station departure board: a yellow timetable-poster header, then
 * one row per server with its code on a platform-number plate. Choosing a
 * server is not optional — every data hook is keyed by it — so it is a gate
 * rather than a control tucked into the header. Selecting a row enters the map
 * immediately; there is no separate confirm step.
 */

interface ServerGateProps {
  servers: Server[];
  isLoading: boolean;
  onSelect: (code: string) => void;
  /** Current accent hex, e.g. `"#38bdf8"` — marks the row being entered. */
  accent: string;
  /** Why the map just sent the viewer back here, if it did. */
  notice?: ServerKick | null;
  onDismissNotice?: () => void;
}

const ALL_REGIONS = '__all__';

/** Shared by the column header and the rows so they always line up. */
const ROW_GRID =
  'grid grid-cols-[4.75rem_minmax(0,1fr)_auto] items-center gap-x-4 sm:grid-cols-[5.5rem_minmax(0,1fr)_11rem_7.5rem] sm:gap-x-6';

const formatRegion = (region: string) => region.replace(/_/g, ' ');

export function ServerGate({
  servers,
  isLoading,
  onSelect,
  accent,
  notice,
  onDismissNotice,
}: ServerGateProps) {
  const t = useT();
  const siteOnline = useSiteOnline();
  const reduceMotion = useReducedMotion();
  const [query, setQuery] = useState('');
  const [region, setRegion] = useState(ALL_REGIONS);
  const [entering, setEntering] = useState<string | null>(null);

  // The board "refreshes" row by row once, when the list first arrives — not
  // again on every keystroke in the search box.
  const [revealed, setRevealed] = useState(false);
  const animateRows = !reduceMotion && !revealed;

  const regions = useMemo(() => [...new Set(servers.map((s) => s.region))].sort(), [servers]);
  const onlineCount = useMemo(() => servers.filter((s) => s.isActive).length, [servers]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return servers
      .filter((s) => {
        if (region !== ALL_REGIONS && s.region !== region) return false;
        if (!q) return true;
        return (
          s.name.toLowerCase().includes(q) ||
          s.code.toLowerCase().includes(q) ||
          s.region.toLowerCase().includes(q)
        );
      })
      // Online first, like a board that lists running services above cancelled
      // ones; the API order is kept within each group.
      .sort((a, b) => Number(b.isActive) - Number(a.isActive));
  }, [servers, query, region]);

  // Let the row light up before the map mounts and steals the frame.
  const handleSelect = (code: string) => {
    if (entering) return;
    setEntering(code);
    window.setTimeout(() => onSelect(code), reduceMotion ? 0 : 220);
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Enter' && filtered.length === 1 && filtered[0]?.isActive) {
        handleSelect(filtered[0].code);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filtered]);

  return (
    <div className="flex h-dvh flex-col overflow-y-auto overscroll-contain bg-background">
      <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col px-3 pb-10 pt-4 sm:px-8 sm:pt-8">
        <div className="mb-4 flex items-center justify-between gap-3 sm:mb-6">
          <span className="flex items-center gap-2.5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo.png" alt="" className="h-8 w-8 rounded-md object-contain" />
            <span className="font-board text-lg font-semibold tracking-wide">SimRail</span>
          </span>
          <LanguagePicker />
        </div>

        {notice && (
          <KickNotice
            notice={notice}
            canRejoin={
              notice.reason === 'reset' && servers.some((s) => s.code === notice.server && s.isActive)
            }
            onRejoin={() => handleSelect(notice.server)}
            onDismiss={onDismissNotice}
          />
        )}

        <section
          aria-labelledby="gate-title"
          className="overflow-hidden rounded-xl border border-border bg-card shadow-[0_24px_60px_-30px_rgba(0,0,0,0.55)]"
        >
          {/* Timetable-poster header: the one loud surface on the page. */}
          <header className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4 bg-board px-5 pb-5 pt-6 text-board-ink sm:px-8 sm:pb-7 sm:pt-9">
            <div className="min-w-0 max-w-xl">
              <h1
                id="gate-title"
                className="text-balance font-board text-[2.6rem] font-bold leading-[0.92] sm:text-[4.25rem]"
              >
                {t.gate.title}
              </h1>
              <p className="mt-3 max-w-md text-pretty text-sm leading-snug text-board-ink/75 sm:text-[0.95rem]">
                {t.gate.subtitle}
              </p>
            </div>

            {(servers.length > 0 || siteOnline !== null) && (
              <div className="flex flex-col items-start gap-2">
                {servers.length > 0 && (
                  <p className="flex items-baseline gap-2 font-board leading-none">
                    <span className="tabular text-4xl font-semibold sm:text-6xl">{onlineCount}</span>
                    <span className="text-base font-medium text-board-ink/70 sm:text-lg">
                      / {servers.length} {t.gate.online.toLowerCase()}
                    </span>
                  </p>
                )}
                {siteOnline !== null && (
                  <p
                    className="flex items-center gap-1.5 text-sm font-medium text-board-ink/75"
                    title={t.common.onSiteTitle}
                  >
                    <Eye className="h-4 w-4" aria-hidden />
                    <span className="tabular font-board text-lg font-semibold leading-none text-board-ink">
                      {siteOnline}
                    </span>
                    {t.common.onSite}
                  </p>
                )}
              </div>
            )}
          </header>

          {/* Filters. */}
          <div className="flex flex-col gap-3 border-b border-border px-3 py-3 sm:flex-row sm:items-center sm:px-6">
            <label className="relative flex-1">
              <span className="sr-only">{t.gate.search}</span>
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={t.gate.search}
                autoFocus
                className="h-10 w-full rounded-lg border border-input bg-background pl-9 pr-3 text-sm outline-none transition-colors placeholder:text-muted-foreground focus-visible:border-ring/70 focus-visible:ring-2 focus-visible:ring-ring/25"
              />
            </label>

            {regions.length > 1 && (
              <div
                role="radiogroup"
                aria-label={t.gate.region}
                className="no-scrollbar flex shrink-0 gap-1 overflow-x-auto rounded-lg bg-secondary/70 p-1"
              >
                <RegionOption
                  active={region === ALL_REGIONS}
                  onClick={() => setRegion(ALL_REGIONS)}
                  label={t.gate.allRegions}
                />
                {regions.map((r) => (
                  <RegionOption
                    key={r}
                    active={region === r}
                    onClick={() => setRegion(r)}
                    label={formatRegion(r)}
                  />
                ))}
              </div>
            )}
          </div>

          {/* Column headings, as printed above a departure list. */}
          <div
            aria-hidden
            className={cn(
              ROW_GRID,
              'border-b border-border px-3 py-2 text-xs font-medium text-muted-foreground sm:px-6',
            )}
          >
            <span>{t.gate.colServer}</span>
            <span>{t.gate.colName}</span>
            <span className="hidden sm:block">{t.gate.region}</span>
            <span className="text-right">{t.gate.colStatus}</span>
          </div>

          {isLoading && servers.length === 0 && <GateSkeleton label={t.gate.loading} />}

          {!isLoading && filtered.length === 0 && (
            <p className="px-6 py-12 text-center text-sm text-muted-foreground">
              {t.gate.noResults}
            </p>
          )}

          <ul className="divide-y divide-border">
            {filtered.map((server, index) => (
              <motion.li
                key={server.code}
                initial={animateRows ? { opacity: 0, y: -6 } : false}
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  duration: 0.28,
                  delay: animateRows ? Math.min(index * 0.035, 0.5) : 0,
                  ease: [0.22, 1, 0.36, 1],
                }}
                onAnimationComplete={
                  index === filtered.length - 1 && !revealed ? () => setRevealed(true) : undefined
                }
              >
                <ServerRow
                  server={server}
                  isEntering={entering === server.code}
                  onSelect={() => handleSelect(server.code)}
                  onlineLabel={t.gate.online}
                  offlineLabel={t.gate.offline}
                  accent={accent}
                />
              </motion.li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}

function RegionOption({
  active,
  onClick,
  label,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      onClick={onClick}
      className={cn(
        'shrink-0 rounded-md px-3 py-1.5 text-xs font-medium capitalize outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring/40',
        active
          ? 'bg-card text-foreground shadow-sm'
          : 'text-muted-foreground hover:text-foreground',
      )}
    >
      {label}
    </button>
  );
}

function ServerRow({
  server,
  isEntering,
  onSelect,
  onlineLabel,
  offlineLabel,
  accent,
}: {
  server: Server;
  isEntering: boolean;
  onSelect: () => void;
  onlineLabel: string;
  offlineLabel: string;
  accent: string;
}) {
  const online = server.isActive;

  return (
    <button
      type="button"
      disabled={!online}
      onClick={onSelect}
      aria-label={`${server.code.toUpperCase()} ${server.name} — ${online ? onlineLabel : offlineLabel}`}
      className={cn(
        ROW_GRID,
        'group relative w-full px-3 py-3 text-left outline-none transition-colors sm:px-6 sm:py-3.5',
        'focus-visible:bg-secondary/70 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/40',
        online ? 'hover:bg-secondary/60' : 'cursor-not-allowed',
        isEntering && 'bg-secondary/80',
      )}
    >
      {/* Accent edge: shows on hover/focus, stays lit on the row being entered. */}
      <span
        aria-hidden
        className={cn(
          'absolute inset-y-0 left-0 w-[3px] transition-opacity',
          isEntering ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100',
          !online && 'hidden',
        )}
        style={{ background: accent }}
      />

      {/* Platform-number plate. */}
      <span
        className={cn(
          'grid h-10 w-full place-items-center rounded-[5px] font-board text-[1.35rem] font-bold uppercase leading-none sm:h-11 sm:text-2xl',
          online
            ? 'bg-board text-board-ink'
            : 'border border-dashed border-border text-muted-foreground',
        )}
      >
        {server.code}
      </span>

      <span className={cn('min-w-0', !online && 'opacity-50')}>
        <span className="block truncate text-[0.95rem] font-medium sm:text-base">
          {server.name}
        </span>
        <span className="block truncate text-xs capitalize text-muted-foreground sm:hidden">
          {formatRegion(server.region)}
        </span>
      </span>

      <span
        className={cn(
          'hidden truncate text-sm capitalize text-muted-foreground sm:block',
          !online && 'opacity-50',
        )}
      >
        {formatRegion(server.region)}
      </span>

      <span className="flex items-center justify-end gap-2 text-sm">
        {isEntering ? (
          <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
        ) : (
          <span
            aria-hidden
            className={cn(
              'h-2 w-2 rounded-full',
              online ? 'bg-signal-clear shadow-[0_0_8px_hsl(var(--signal-clear))]' : 'bg-muted-foreground/40',
            )}
          />
        )}
        <span className={cn('hidden sm:inline', online ? 'text-foreground' : 'text-muted-foreground')}>
          {online ? onlineLabel : offlineLabel}
        </span>
      </span>
    </button>
  );
}

function GateSkeleton({ label }: { label: string }) {
  return (
    <div className="divide-y divide-border" role="status" aria-label={label}>
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <div key={i} className={cn(ROW_GRID, 'px-3 py-3 sm:px-6 sm:py-3.5')}>
          <Skeleton className="h-10 w-full rounded-[5px] sm:h-11" />
          <Skeleton className="h-4 w-40 max-w-full" />
          <Skeleton className="hidden h-4 w-20 sm:block" />
          <Skeleton className="ml-auto h-4 w-14" />
        </div>
      ))}
    </div>
  );
}

/**
 * Why the map came back here: a station-style service notice above the
 * board. A restart offers the way straight back; a shutdown does not.
 */
function KickNotice({
  notice,
  canRejoin,
  onRejoin,
  onDismiss,
}: {
  notice: ServerKick;
  canRejoin: boolean;
  onRejoin: () => void;
  onDismiss?: () => void;
}) {
  const t = useT();
  const reduceMotion = useReducedMotion();
  const code = notice.server.toUpperCase();
  const isReset = notice.reason === 'reset';
  const title = { offline: t.kick.offlineTitle, reset: t.kick.resetTitle, unavailable: t.kick.unavailableTitle }[
    notice.reason
  ];
  const body = { offline: t.kick.offlineBody, reset: t.kick.resetBody, unavailable: t.kick.unavailableBody }[
    notice.reason
  ];

  return (
    <motion.div
      role="alert"
      data-kick-notice={notice.reason}
      initial={reduceMotion ? false : { opacity: 0, y: -10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
      className={cn(
        'relative mb-4 flex items-start gap-3.5 overflow-hidden rounded-xl border bg-card py-4 pl-5 pr-12 sm:mb-6 sm:items-center sm:gap-4 sm:pl-6',
        isReset ? 'border-amber-500/40' : 'border-signal-stop/40',
      )}
    >
      {/* The coloured edge reads like the stripe on a disruption notice. */}
      <span
        aria-hidden
        className={cn('absolute inset-y-0 left-0 w-1.5', isReset ? 'bg-amber-500' : 'bg-signal-stop')}
      />
      <span
        aria-hidden
        className={cn(
          'grid h-10 w-10 shrink-0 place-items-center rounded-full',
          isReset ? 'bg-amber-500/15 text-amber-500' : 'bg-signal-stop/15 text-signal-stop',
        )}
      >
        {isReset ? <RotateCcw className="h-5 w-5" /> : <PowerOff className="h-5 w-5" />}
      </span>

      <div className="min-w-0 flex-1">
        <p className="font-board text-xl font-bold leading-tight sm:text-2xl">
          {title.replace('{server}', code)}
        </p>
        <p className="mt-0.5 text-pretty text-sm leading-snug text-muted-foreground">{body}</p>
        {canRejoin && (
          <button
            type="button"
            onClick={onRejoin}
            className="mt-3 inline-flex h-9 items-center gap-2 rounded-lg bg-board px-3.5 font-board text-base font-bold text-board-ink transition-transform hover:-translate-y-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:hidden"
          >
            <RotateCcw className="h-4 w-4" />
            {t.kick.rejoin.replace('{server}', code)}
          </button>
        )}
      </div>

      {canRejoin && (
        <button
          type="button"
          onClick={onRejoin}
          className="hidden h-10 shrink-0 items-center gap-2 rounded-lg bg-board px-4 font-board text-lg font-bold text-board-ink transition-transform hover:-translate-y-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:inline-flex"
        >
          <RotateCcw className="h-4 w-4" />
          {t.kick.rejoin.replace('{server}', code)}
        </button>
      )}

      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label={t.common.close}
          className="absolute right-2.5 top-2.5 grid h-8 w-8 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-foreground/[0.07] hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <X className="h-4 w-4" />
        </button>
      )}
    </motion.div>
  );
}
