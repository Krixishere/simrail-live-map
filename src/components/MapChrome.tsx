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
import { HeaderPopover, PopoverSection } from '@/components/ui/header-popover';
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

type ToggleKey = keyof LayerState;

interface ToggleItem {
  key: ToggleKey;
  label: string;
  icon: React.ReactNode;
  /** The colour the layer has on the map, used when it is on. */
  color: string;
}

/**
 * Every layer toggle in one panel, grouped by source. Each switch is a tile
 * tinted with the colour that layer has on the map, so the menu doubles as
 * a key; the line legends follow for whichever line layers are on.
 */
export function LayersMenu({
  layers,
  onChange,
}: {
  layers: LayerState;
  onChange: (next: LayerState) => void;
}) {
  const t = useT();
  const activeCount = Object.values(layers).filter(Boolean).length;
  const toggle = (key: ToggleKey) => onChange({ ...layers, [key]: !layers[key] });

  const simrailItems: ToggleItem[] = [
    { key: 'stations', label: t.layers.stations, icon: <RadioTower className="h-4 w-4" />, color: '#f59e0b' },
    { key: 'bots', label: t.layers.bots, icon: <Bot className="h-4 w-4" />, color: '#94a3b8' },
    { key: 'gameNetwork', label: t.layers.gameNetwork, icon: <Spline className="h-4 w-4" />, color: '#ffc21a' },
    { key: 'trainRoute', label: t.layers.trainRoute, icon: <Route className="h-4 w-4" />, color: 'var(--accent-color, #38bdf8)' },
    { key: 'nonPlayableStations', label: t.layers.nonPlayableStations, icon: <MapPinned className="h-4 w-4" />, color: '#a1a1aa' },
    { key: 'remoteStations', label: t.layers.remoteStations, icon: <Radio className="h-4 w-4" />, color: '#2dd4bf' },
  ];

  const osmItems: ToggleItem[] = [
    { key: 'railwayTracks', label: t.layers.railwayTracks, icon: <OsmGlyph kind="tracks" />, color: '#f97316' },
    { key: 'railwaySignals', label: t.layers.railwaySignals, icon: <OsmGlyph kind="signals" />, color: '#22c55e' },
    { key: 'railwaySpeed', label: t.layers.railwaySpeed, icon: <OsmGlyph kind="speed" />, color: '#e879f9' },
  ];

  const showLegend = layers.gameNetwork || layers.trainRoute;

  return (
    <HeaderPopover
      title={t.layers.menuTitle}
      trigger={() => (
        <>
          <Layers className="h-4 w-4" />
          <span className="hidden sm:inline">{t.layers.menuTitle}</span>
          <span className="tabular grid h-4 min-w-4 place-items-center rounded-full bg-foreground/10 px-1 text-[10px]">
            {activeCount}
          </span>
        </>
      )}
    >
      {() => (
        <div className="flex flex-col gap-4">
          <PopoverSection label="SimRail">
            <div className="grid grid-cols-2 gap-1.5">
              {simrailItems.map((item) => (
                <LayerTile key={item.key} item={item} on={layers[item.key]} onToggle={toggle} />
              ))}
            </div>
          </PopoverSection>

          {showLegend && (
            <PopoverSection label={t.layers.legend}>
              <div className="flex flex-col gap-2 rounded-xl bg-secondary/50 px-3 py-2.5">
                {layers.gameNetwork && <NetworkLegend />}
                {layers.trainRoute && <RouteLegend />}
              </div>
            </PopoverSection>
          )}

          <PopoverSection label="OpenRailwayMap">
            <div className="grid grid-cols-3 gap-1.5">
              {osmItems.map((item) => (
                <LayerTile key={item.key} item={item} on={layers[item.key]} onToggle={toggle} compact />
              ))}
            </div>
            <p className="text-[10.5px] leading-relaxed text-muted-foreground">{t.layers.osmCaveat}</p>
          </PopoverSection>
        </div>
      )}
    </HeaderPopover>
  );
}

function LayerTile({
  item,
  on,
  onToggle,
  compact = false,
}: {
  item: ToggleItem;
  on: boolean;
  onToggle: (key: ToggleKey) => void;
  compact?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={() => onToggle(item.key)}
      className={cn(
        'group relative flex min-h-[4.25rem] flex-col items-start justify-between gap-2 rounded-xl border p-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        on ? 'text-foreground' : 'border-border text-muted-foreground hover:border-foreground/25 hover:text-foreground',
      )}
      style={
        on
          ? {
              borderColor: `color-mix(in srgb, ${item.color} 55%, transparent)`,
              background: `color-mix(in srgb, ${item.color} 13%, transparent)`,
            }
          : undefined
      }
    >
      <span className="flex w-full items-center justify-between">
        <span
          className={cn(
            'grid h-7 w-7 place-items-center rounded-lg transition-colors',
            on ? 'text-black/80' : 'bg-foreground/[0.07]',
          )}
          style={on ? { background: item.color } : undefined}
        >
          {item.icon}
        </span>
        {/* The state as a lamp, read at a glance without parsing colours. */}
        <span
          className={cn(
            'h-2 w-2 rounded-full transition-colors',
            on ? 'bg-signal-clear shadow-[0_0_6px] shadow-signal-clear' : 'bg-foreground/20',
          )}
        />
      </span>
      <span className={cn('font-medium leading-tight', compact ? 'text-[11px]' : 'text-[12.5px]')}>
        {item.label}
      </span>
    </button>
  );
}

/** Small pictures of what each OpenRailwayMap layer draws. */
function OsmGlyph({ kind }: { kind: 'tracks' | 'signals' | 'speed' }) {
  if (kind === 'signals') {
    return (
      <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
        <rect x="5" y="1" width="6" height="11" rx="3" fill="currentColor" opacity="0.85" />
        <circle cx="8" cy="4.2" r="1.4" fill="#ef4444" />
        <circle cx="8" cy="8.6" r="1.4" fill="#22c55e" />
        <rect x="7.25" y="12" width="1.5" height="3.5" fill="currentColor" opacity="0.85" />
      </svg>
    );
  }
  if (kind === 'speed') {
    return (
      <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
        <defs>
          <linearGradient id="osm-speed" x1="0" x2="1">
            <stop offset="0" stopColor="#2563eb" />
            <stop offset="0.5" stopColor="#16a34a" />
            <stop offset="1" stopColor="#dc2626" />
          </linearGradient>
        </defs>
        <path d="M1.5 12.5 C 5 12.5, 6 4, 14.5 3.5" stroke="url(#osm-speed)" strokeWidth="2.6" fill="none" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M1.5 13 L14.5 3" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" />
      <path d="M1.5 13 L14.5 3" stroke="#f97316" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

/** Key for `GameNetworkLayer`: bright = drivable, dashed grey = outside the game. */
function NetworkLegend() {
  const t = useT();
  return (
    <div className="flex flex-col gap-1 text-[11px] text-muted-foreground">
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
    <div className="flex flex-col gap-1 text-[11px] text-muted-foreground">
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
