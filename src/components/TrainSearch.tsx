'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Bot, RadioTower, Search, User } from 'lucide-react';

import { useT } from '@/lib/i18n';
import type { Station, SteamProfile, Train } from '@/lib/simrail/types';
import { cn, formatStoppedFor } from '@/lib/utils';
import { useNow } from '@/lib/useNow';

interface TrainSearchProps {
  trains: Train[];
  stations: Station[];
  profiles: Map<string, SteamProfile>;
  onSelect: (train: Train) => void;
  onSelectStation: (station: Station) => void;
}

const MAX_TRAINS = 30;
const MAX_STATIONS = 12;

/** Case- and accent-insensitive form, so "lodz" finds "Łódź Kaliska". */
function fold(value: string): string {
  return value
    .toLowerCase()
    .replace(/ł/g, 'l')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

/**
 * Header search + popover, matching `LayersMenu`/`SettingsMenu`. One box finds
 * trains (by number or by the driver's Steam name) and stations (by name,
 * prefix or the dispatcher on duty), grouped, one tap away from the map.
 */
export function TrainSearch({ trains, stations, profiles, onSelect, onSelectStation }: TrainSearchProps) {
  const t = useT();
  const [open, setOpenState] = useState(false);
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  const results = useMemo(() => {
    const q = fold(query.trim());
    if (!q) return { trains: [] as Train[], stations: [] as Station[] };

    const nameOf = (steamId: string | null) =>
      steamId ? fold(profiles.get(steamId)?.name ?? '') : '';

    const matchedTrains = trains
      .filter((tr) => fold(tr.number).includes(q) || nameOf(tr.driverSteamId).includes(q))
      // Numbers that start with what was typed first, then players before bots.
      .sort(
        (a, b) =>
          Number(fold(b.number).startsWith(q)) - Number(fold(a.number).startsWith(q)) ||
          Number(b.isPlayer) - Number(a.isPlayer),
      )
      .slice(0, MAX_TRAINS);

    const matchedStations = stations
      .filter(
        (st) =>
          fold(st.name).includes(q) ||
          fold(st.prefix) === q ||
          nameOf(st.dispatcherSteamId).includes(q),
      )
      .sort((a, b) => Number(fold(b.name).startsWith(q)) - Number(fold(a.name).startsWith(q)))
      .slice(0, MAX_STATIONS);

    return { trains: matchedTrains, stations: matchedStations };
  }, [trains, stations, profiles, query]);

  const hasResults = results.trains.length > 0 || results.stations.length > 0;

  // Closing always clears the query, so the next open starts fresh.
  const setOpen = (next: boolean | ((current: boolean) => boolean)) => {
    setOpenState((current) => {
      const value = typeof next === 'function' ? next(current) : next;
      if (!value) setQuery('');
      return value;
    });
  };

  useEffect(() => {
    if (!open) return;
    // Let the popover mount before stealing focus.
    const id = window.setTimeout(() => inputRef.current?.focus(), 10);
    return () => window.clearTimeout(id);
  }, [open]);

  const handlePick = (train: Train) => {
    onSelect(train);
    setOpen(false);
  };

  const handlePickStation = (station: Station) => {
    onSelectStation(station);
    setOpen(false);
  };

  const pickFirst = () => {
    const station = results.stations[0];
    const train = results.trains[0];
    // A station whose name starts with the query beats a loose train match.
    if (station && (!train || fold(station.name).startsWith(fold(query.trim())))) {
      handlePickStation(station);
    } else if (train) {
      handlePick(train);
    }
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={t.search.title}
        className={cn(
          'glass flex h-[38px] min-w-[38px] items-center justify-center gap-2 rounded-xl px-2.5 text-sm transition-colors lg:w-[15rem] lg:justify-start lg:px-3',
          open ? 'text-foreground' : 'text-muted-foreground hover:text-foreground',
        )}
      >
        <Search className="h-4 w-4 shrink-0" />
        {/* On wide screens the button reads as a search field, so it is
            obvious that players and stations can be found too. */}
        <span className="hidden truncate lg:inline">{t.search.placeholder}</span>
      </button>

      <AnimatePresence>
        {open && (
          <>
            <div className="fixed inset-0 z-[1450]" onClick={() => setOpen(false)} />

            <motion.div
              initial={{ opacity: 0, y: -8, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.97 }}
              transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
              className="glass absolute left-0 top-[calc(100%+8px)] z-[1500] w-[min(22rem,calc(100vw-2rem))] rounded-xl p-3 shadow-2xl"
            >
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                <input
                  ref={inputRef}
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') pickFirst();
                    if (event.key === 'Escape') setOpen(false);
                  }}
                  placeholder={t.search.placeholder}
                  className="h-9 w-full rounded-lg border border-border bg-secondary/40 pl-8 pr-3 text-sm outline-none transition-colors placeholder:text-muted-foreground focus:border-ring/60"
                />
              </div>

              <div className="mt-2 max-h-[min(24rem,60vh)] overflow-y-auto">
                {query.trim() === '' && (
                  <p className="px-2 py-4 text-center text-xs leading-relaxed text-muted-foreground">
                    {t.search.hint}
                  </p>
                )}
                {query.trim() !== '' && !hasResults && (
                  <p className="px-1 py-4 text-center text-xs text-muted-foreground">{t.search.noResults}</p>
                )}

                {results.stations.length > 0 && (
                  <ResultGroup label={t.search.groupStations}>
                    {results.stations.map((station) => (
                      <li key={station.id}>
                        <StationResult
                          station={station}
                          dispatcherName={
                            station.dispatcherSteamId
                              ? profiles.get(station.dispatcherSteamId)?.name
                              : undefined
                          }
                          aiLabel={t.station.aiDispatcher}
                          onSelect={() => handlePickStation(station)}
                        />
                      </li>
                    ))}
                  </ResultGroup>
                )}

                {results.trains.length > 0 && (
                  <ResultGroup label={t.search.groupTrains}>
                    {results.trains.map((train) => (
                      <li key={train.id}>
                        <TrainResult
                          train={train}
                          driverName={
                            train.driverSteamId ? profiles.get(train.driverSteamId)?.name : undefined
                          }
                          botLabel={t.header.bots}
                          onSelect={() => handlePick(train)}
                        />
                      </li>
                    ))}
                  </ResultGroup>
                )}
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}

function ResultGroup({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <section className="mt-1 first:mt-0">
      <h3 className="px-2 pb-1 pt-2 text-[11px] font-medium text-muted-foreground">{label}</h3>
      <ul className="flex flex-col gap-0.5">{children}</ul>
    </section>
  );
}

function StationResult({
  station,
  dispatcherName,
  aiLabel,
  onSelect,
}: {
  station: Station;
  dispatcherName: string | undefined;
  aiLabel: string;
  onSelect: () => void;
}) {
  const manned = station.dispatcherSteamId !== null;
  return (
    <button
      type="button"
      onClick={onSelect}
      className="flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-left outline-none transition-colors hover:bg-secondary/70 focus-visible:bg-secondary/70"
    >
      <RadioTower
        className={cn('h-3.5 w-3.5 shrink-0', manned ? 'text-amber-500' : 'text-muted-foreground')}
      />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          <span className="truncate text-xs font-semibold">{station.name}</span>
          <span className="shrink-0 text-[11px] text-muted-foreground">{station.prefix}</span>
        </span>
        <span className="flex items-center gap-1 truncate text-[11px] text-muted-foreground">
          {manned ? (
            <>
              <User className="h-3 w-3 shrink-0 text-sky-400" />
              {dispatcherName ?? '···'}
            </>
          ) : (
            aiLabel
          )}
        </span>
      </span>
    </button>
  );
}

function StoppedFor({ since, exact }: { since: number; exact: boolean }) {
  const t = useT();
  const now = useNow();
  return <>{t.train.stoppedFor.replace('{time}', formatStoppedFor(since, exact, now))}</>;
}

function TrainResult({
  train,
  driverName,
  botLabel,
  onSelect,
}: {
  train: Train;
  driverName: string | undefined;
  botLabel: string;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className="flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-left outline-none transition-colors hover:bg-secondary/70 focus-visible:bg-secondary/70"
    >
      {train.isPlayer ? (
        <User className="h-3.5 w-3.5 shrink-0 text-sky-400" />
      ) : (
        <Bot className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
      )}

      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          <span className="tabular shrink-0 text-xs font-semibold">{train.number}</span>
          <span className="truncate text-[11px] text-muted-foreground">
            {train.isPlayer ? (driverName ?? '···') : botLabel}
          </span>
        </span>
        <span className="block truncate text-[11px] text-muted-foreground">
          {train.startStation} → {train.endStation}
        </span>
      </span>

      <span className="tabular shrink-0 text-right text-[11px] text-muted-foreground">
        {train.stoppedSince !== null ? (
          <StoppedFor since={train.stoppedSince} exact={train.stoppedSinceExact} />
        ) : (
          `${Math.round(train.velocity)} km/h`
        )}
      </span>
    </button>
  );
}
