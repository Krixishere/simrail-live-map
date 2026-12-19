'use client';

import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Bot,
  Eye,
  Layers,
  MapPinned,
  Radio,
  RadioTower,
  Route,
  Spline,
  TrainFront,
  Users,
} from 'lucide-react';

import { Badge, Separator } from '@/components/ui/primitives';
import { Switch } from '@/components/ui/switch';
import { useT } from '@/lib/i18n';
import { useSiteOnline } from '@/lib/presence';
import { cn, formatTime } from '@/lib/utils';

/* -------------------------------------------------------------------------- */
/*  Layers menu                                                               */
/* -------------------------------------------------------------------------- */

export interface LayerState {
  stations: boolean;
  bots: boolean;
  /** Static lists the live API never reports — see `staticStations.ts`. */
  nonPlayableStations: boolean;
  remoteStations: boolean;
  /** Line along the selected train's path — see `TrainRouteLayer`. */
  trainRoute: boolean;
  /** SimRail's own lines, bright, with real-world rail greyed — `GameNetworkLayer`. */
  gameNetwork: boolean;
  /** OpenRailwayMap overlay — real-world OSM rail data, not SimRail-specific. */
  /** OpenRailwayMap's standard map (tracks, lines, stations) over any basemap. */
  railwayTracks: boolean;
  railwaySignals: boolean;
  railwaySpeed: boolean;
}

/**
 * Every layer toggle in one popover, grouped by source. This used to be two
 * rows of always-visible buttons in the header, which got long once the
 * station-tier and OpenRailwayMap toggles were added — a single menu keeps the
 * header short regardless of how many layers exist.
 */
export function LayersMenu({
  layers,
  onChange,
}: {
  layers: LayerState;
  onChange: (next: LayerState) => void;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);

  const activeCount = Object.values(layers).filter(Boolean).length;

  const simrailItems: { key: keyof LayerState; label: string; icon: React.ReactNode }[] = [
    { key: 'stations', label: t.layers.stations, icon: <RadioTower className="h-3.5 w-3.5" /> },
    { key: 'bots', label: t.layers.bots, icon: <Bot className="h-3.5 w-3.5" /> },
    {
      key: 'gameNetwork',
      label: t.layers.gameNetwork,
      icon: <Spline className="h-3.5 w-3.5" />,
    },
    {
      key: 'nonPlayableStations',
      label: t.layers.nonPlayableStations,
      icon: <MapPinned className="h-3.5 w-3.5" />,
    },
    {
      key: 'remoteStations',
      label: t.layers.remoteStations,
      icon: <Radio className="h-3.5 w-3.5" />,
    },
    {
      key: 'trainRoute',
      label: t.layers.trainRoute,
      icon: <Route className="h-3.5 w-3.5" />,
    },
  ];

  const osmItems: { key: 'railwayTracks' | 'railwaySignals' | 'railwaySpeed'; label: string }[] = [
    { key: 'railwayTracks', label: t.layers.railwayTracks },
    { key: 'railwaySignals', label: t.layers.railwaySignals },
    { key: 'railwaySpeed', label: t.layers.railwaySpeed },
  ];

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={t.layers.menuTitle}
        className={cn(
          'glass flex h-[38px] items-center gap-1.5 rounded-xl px-3 text-xs font-medium transition-colors',
          open ? 'text-foreground' : 'text-muted-foreground hover:text-foreground',
        )}
      >
        <Layers className="h-4 w-4" />
        <span className="hidden sm:inline">{t.layers.menuTitle}</span>
        <span className="tabular grid h-4 min-w-4 place-items-center rounded-full bg-foreground/10 px-1 text-[10px]">
          {activeCount}
        </span>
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
              className="glass absolute right-0 top-[calc(100%+8px)] z-[1500] w-[16rem] rounded-xl p-3.5 shadow-2xl"
            >
              <p className="mb-2 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                SimRail
              </p>
              <div className="flex flex-col gap-0.5">
                {simrailItems.map(({ key, label, icon }) => (
                  <div key={key}>
                    <label className="flex cursor-pointer items-center gap-2.5 rounded-lg px-1.5 py-1.5 text-sm transition-colors hover:bg-white/[0.04]">
                      <span className="text-muted-foreground">{icon}</span>
                      <span className="flex-1">{label}</span>
                      <Switch
                        checked={layers[key]}
                        onCheckedChange={(checked) => onChange({ ...layers, [key]: checked })}
                      />
                    </label>
                    {/* Each legend right under the toggle it explains. */}
                    {key === 'gameNetwork' && layers.gameNetwork && <NetworkLegend />}
                    {key === 'trainRoute' && layers.trainRoute && <RouteLegend />}
                  </div>
                ))}
              </div>

              <Separator className="my-3" />

              <p className="mb-1 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                OpenRailwayMap
              </p>
              <p className="mb-2 text-[10px] leading-relaxed text-muted-foreground/70">
                {t.layers.osmCaveat}
              </p>
              <div className="flex flex-col gap-0.5">
                {osmItems.map(({ key, label }) => (
                  <label
                    key={key}
                    className="flex cursor-pointer items-center gap-2.5 rounded-lg px-1.5 py-1.5 text-sm transition-colors hover:bg-white/[0.04]"
                  >
                    <span className="flex-1">{label}</span>
                    <Switch
                      checked={layers[key]}
                      onCheckedChange={(checked) => onChange({ ...layers, [key]: checked })}
                    />
                  </label>
                ))}
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}

/** Key for `GameNetworkLayer`: bright = drivable, dashed grey = outside the game. */
function NetworkLegend() {
  const t = useT();
  return (
    <div className="mb-1.5 ml-8 flex flex-col gap-1 text-[10px] text-muted-foreground">
      <span className="flex items-center gap-2">
        <svg width="22" height="8" aria-hidden="true">
          <line x1="1" y1="4" x2="21" y2="4" stroke="rgb(10 16 25 / 0.75)" strokeWidth="6" strokeLinecap="round" />
          <line x1="1" y1="4" x2="21" y2="4" stroke="#ffc21a" strokeWidth="3" strokeLinecap="round" />
        </svg>
        {t.layers.gameNetworkIn}
      </span>
      <span className="flex items-center gap-2">
        <svg width="22" height="8" aria-hidden="true">
          <line x1="1" y1="4" x2="21" y2="4" stroke="#8a93a3" strokeWidth="2.5" strokeDasharray="5 4" />
        </svg>
        {t.layers.gameNetworkOut}
      </span>
    </div>
  );
}

/** Key for the three line styles `TrainRouteLayer` draws. */
function RouteLegend() {
  const t = useT();
  const items = [
    { label: t.layers.routeAhead, stroke: 'var(--accent-color, #3b82f6)', dash: undefined, opacity: 1 },
    { label: t.layers.routeUnplayable, stroke: 'var(--accent-color, #3b82f6)', dash: '4 4', opacity: 0.8 },
    { label: t.layers.routePassed, stroke: 'currentColor', dash: undefined, opacity: 0.35 },
  ];
  return (
    <div className="mb-1.5 ml-8 flex flex-col gap-1 text-[10px] text-muted-foreground">
      {items.map(({ label, stroke, dash, opacity }) => (
        <span key={label} className="flex items-center gap-2">
          <svg width="22" height="6" aria-hidden="true">
            <line
              x1="1"
              y1="3"
              x2="21"
              y2="3"
              stroke={stroke}
              strokeWidth="3"
              strokeDasharray={dash}
              strokeLinecap="round"
              opacity={opacity}
            />
          </svg>
          {label}
        </span>
      ))}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Live stats                                                                */
/* -------------------------------------------------------------------------- */

export function StatsBar({
  playerTrains,
  botTrains,
  playerStations,
  totalStations,
  getGameTime,
}: {
  playerTrains: number;
  botTrains: number;
  playerStations: number;
  totalStations: number;
  getGameTime: () => Date | null;
}) {
  const t = useT();
  const siteOnline = useSiteOnline();
  const [clock, setClock] = useState<string>('—');

  // Ticks locally between polls so the clock never looks frozen.
  useEffect(() => {
    const update = () => setClock(formatTime(getGameTime()));
    update();
    const id = setInterval(update, 1_000);
    return () => clearInterval(id);
  }, [getGameTime]);

  return (
    <div className="glass flex items-center gap-3 rounded-xl px-3 py-2 text-xs">
      <Stat
        icon={<Users className="h-3.5 w-3.5 text-sky-500" />}
        value={playerTrains}
        label={t.header.drivers}
      />
      <Separator orientation="vertical" className="h-4" />
      <Stat
        icon={<TrainFront className="h-3.5 w-3.5 text-muted-foreground" />}
        value={botTrains}
        label={t.header.bots}
      />
      <Separator orientation="vertical" className="h-4" />
      <Stat
        icon={<RadioTower className="h-3.5 w-3.5 text-amber-500" />}
        value={`${playerStations}/${totalStations}`}
        label={t.header.boxes}
      />
      {siteOnline !== null && (
        <>
          <Separator orientation="vertical" className="h-4" />
          <Stat
            icon={<Eye className="h-3.5 w-3.5 text-emerald-500" />}
            value={siteOnline}
            label={t.common.onSite}
            title={t.common.onSiteTitle}
          />
        </>
      )}
      <Separator orientation="vertical" className="h-4" />
      <span
        className="tabular flex items-center gap-1.5 font-board text-[0.95rem] font-semibold"
        title={t.header.gameTime}
      >
        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-signal-clear" />
        {clock}
      </span>
    </div>
  );
}

function Stat({
  icon,
  value,
  label,
  title,
}: {
  icon: React.ReactNode;
  value: number | string;
  label: string;
  title?: string;
}) {
  return (
    <span className="flex items-center gap-1.5" title={title}>
      {icon}
      {/* `popLayout` pulls the exiting value out of flow, so it needs a
          positioned parent — otherwise the old and new numbers stack and the
          whole header shifts on every poll. */}
      <span className="tabular relative inline-block min-w-[1.25rem] font-board text-[0.95rem] font-semibold">
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.span
            key={String(value)}
            initial={{ opacity: 0, y: -5 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 5 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            className="inline-block"
          >
            {value}
          </motion.span>
        </AnimatePresence>
      </span>
      <span className="hidden text-muted-foreground xl:inline">{label}</span>
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/*  Connection banner                                                         */
/* -------------------------------------------------------------------------- */

export function ErrorBanner({ error }: { error: unknown }) {
  const t = useT();

  return (
    <AnimatePresence>
      {Boolean(error) && (
        <motion.div
          initial={{ opacity: 0, y: -12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -12 }}
          transition={{ type: 'spring', stiffness: 380, damping: 30 }}
          className="pointer-events-auto"
        >
          <Badge variant="danger" className="gap-1.5 px-3 py-1.5">
            <span className="h-1.5 w-1.5 rounded-full bg-red-400" />
            {t.common.connectionLost}
          </Badge>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
