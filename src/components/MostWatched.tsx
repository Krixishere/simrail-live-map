'use client';

import { useMemo } from 'react';
import { Eye, Flame } from 'lucide-react';

import { HeaderPopover } from '@/components/ui/header-popover';
import { useT } from '@/lib/i18n';
import { useMostWatched } from '@/lib/presence';
import { TRAIN_KIND_COLORS, trainKind } from '@/lib/simrail/trainKind';
import type { Station, Train } from '@/lib/simrail/types';
import { cn } from '@/lib/utils';

type Row =
  | { kind: 'train'; viewers: number; train: Train }
  | { kind: 'station'; viewers: number; station: Station };

/**
 * The trains and stations the most people have open right now on this
 * server, from the presence Durable Object.
 *
 * The server only sends ids. They are matched against this tab's own live
 * trains and stations, and anything that is not there (a train that just
 * finished, a made-up id) is left out.
 */
export function MostWatched({
  serverCode,
  trains,
  stations,
  onSelectTrain,
  onSelectStation,
}: {
  serverCode: string;
  trains: Train[];
  stations: Station[];
  onSelectTrain: (train: Train) => void;
  onSelectStation: (station: Station) => void;
}) {
  const t = useT();
  const watched = useMostWatched(serverCode);

  const rows = useMemo(() => {
    const trainById = new Map(trains.map((train) => [train.id, train]));
    const stationById = new Map(stations.map((station) => [station.id, station]));
    const out: Row[] = [];
    for (const item of watched) {
      if (item.kind === 'train') {
        const train = trainById.get(item.id);
        if (train) out.push({ kind: 'train', viewers: item.viewers, train });
      } else {
        const station = stationById.get(item.id);
        if (station) out.push({ kind: 'station', viewers: item.viewers, station });
      }
    }
    return out;
  }, [watched, trains, stations]);

  const top = rows[0]?.viewers ?? 0;

  return (
    <HeaderPopover
      title={t.watched.title}
      subtitle={t.watched.hint.replace('{server}', serverCode.toUpperCase())}
      trigger={() => (
        <>
          <Flame className={cn('h-4 w-4', top > 1 && 'text-orange-500')} />
          <span className="hidden lg:inline">{t.watched.button}</span>
          {top > 0 && (
            <span className="tabular grid h-4 min-w-4 place-items-center rounded-full bg-foreground/10 px-1 text-[10px]">
              {top}
            </span>
          )}
        </>
      )}
    >
      {(close) =>
        rows.length === 0 ? (
          <p className="rounded-xl bg-secondary/50 px-3 py-4 text-center text-xs leading-relaxed text-muted-foreground">
            {t.watched.empty}
          </p>
        ) : (
          <ol className="-mx-1.5 flex flex-col gap-0.5">
            {rows.map((row, index) => (
              <li key={row.kind === 'train' ? `t${row.train.id}` : `s${row.station.id}`}>
                <button
                  type="button"
                  onClick={() => {
                    close();
                    if (row.kind === 'train') onSelectTrain(row.train);
                    else onSelectStation(row.station);
                  }}
                  className="group flex w-full items-center gap-2.5 rounded-lg px-1.5 py-1.5 text-left transition-colors hover:bg-foreground/[0.05] focus-visible:bg-foreground/[0.05] focus-visible:outline-none"
                >
                  <span
                    className={cn(
                      'tabular w-4 shrink-0 text-center font-board text-base font-bold',
                      index === 0 ? 'text-orange-500' : 'text-muted-foreground/70',
                    )}
                  >
                    {index + 1}
                  </span>
                  {row.kind === 'train' ? (
                    <TrainLabel train={row.train} />
                  ) : (
                    <StationLabel station={row.station} />
                  )}
                  <span className="flex shrink-0 flex-col items-end gap-1" title={t.watched.viewersTitle}>
                    <span className="tabular flex items-center gap-1 font-board text-[0.95rem] font-semibold leading-none">
                      <Eye className="h-3 w-3 text-emerald-500" />
                      {row.viewers}
                    </span>
                    {/* Share of the leader's audience. */}
                    <span className="h-[3px] w-10 overflow-hidden rounded-full bg-foreground/10">
                      <span
                        className="block h-full rounded-full bg-emerald-500/80"
                        style={{ width: `${(row.viewers / top) * 100}%` }}
                      />
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ol>
        )
      }
    </HeaderPopover>
  );
}

function TrainLabel({ train }: { train: Train }) {
  const color = TRAIN_KIND_COLORS[trainKind(train.name, [])];
  return (
    <span className="flex min-w-0 flex-1 items-center gap-2">
      <span
        className="grid h-7 min-w-[3.4rem] shrink-0 place-items-center rounded-[5px] px-1.5 font-board text-[0.95rem] font-bold leading-none text-white"
        style={{ backgroundColor: color }}
      >
        {train.number}
      </span>
      <span className="min-w-0">
        <span className="block truncate text-[13px] font-medium leading-tight">
          {train.startStation} – {train.endStation}
        </span>
        <span className="block truncate text-[11px] leading-tight text-muted-foreground">
          {train.name}
        </span>
      </span>
    </span>
  );
}

function StationLabel({ station }: { station: Station }) {
  return (
    <span className="flex min-w-0 flex-1 items-center gap-2">
      <span className="grid h-7 min-w-[3.4rem] shrink-0 place-items-center rounded-[5px] bg-board px-1.5 font-board text-[0.95rem] font-bold uppercase leading-none text-board-ink">
        {station.prefix}
      </span>
      <span className="block min-w-0 truncate text-[13px] font-medium leading-tight">
        {station.name}
      </span>
    </span>
  );
}
