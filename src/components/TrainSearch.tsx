'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Bot, Search, User } from 'lucide-react';

import { useT } from '@/lib/i18n';
import type { SteamProfile, Train } from '@/lib/simrail/types';
import { cn } from '@/lib/utils';

interface TrainSearchProps {
  trains: Train[];
  profiles: Map<string, SteamProfile>;
  onSelect: (train: Train) => void;
}

/**
 * Header icon-button + popover, matching `LayersMenu`/`SettingsMenu`: type a
 * train number to get a live-filtered list of matches with who's running it
 * (bot or a named player) and its route/speed, one tap away from the map.
 */
export function TrainSearch({ trains, profiles, onSelect }: TrainSearchProps) {
  const t = useT();
  const [open, setOpenState] = useState(false);
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return trains.filter((tr) => tr.number.toLowerCase().includes(q)).slice(0, 40);
  }, [trains, query]);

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

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={t.search.title}
        className={cn(
          'glass grid h-[38px] w-[38px] place-items-center rounded-xl transition-colors',
          open ? 'text-foreground' : 'text-muted-foreground hover:text-foreground',
        )}
      >
        <Search className="h-4 w-4" />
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
                  inputMode="numeric"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder={t.search.placeholder}
                  className="h-9 w-full rounded-lg border border-border bg-secondary/40 pl-8 pr-3 text-sm outline-none transition-colors placeholder:text-muted-foreground focus:border-ring/60"
                />
              </div>

              <div className="mt-2 max-h-[min(24rem,60vh)] overflow-y-auto">
                {query.trim() === '' && (
                  <p className="px-1 py-4 text-center text-xs text-muted-foreground">{t.search.hint}</p>
                )}
                {query.trim() !== '' && results.length === 0 && (
                  <p className="px-1 py-4 text-center text-xs text-muted-foreground">{t.search.noResults}</p>
                )}

                {results.length > 0 && (
                  <ul className="flex flex-col gap-1">
                    {results.map((train) => (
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
                  </ul>
                )}
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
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
      className="flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-left transition-colors hover:bg-white/[0.05]"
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

      <span className="tabular shrink-0 text-[11px] text-muted-foreground">
        {Math.round(train.velocity)} km/h
      </span>
    </button>
  );
}
