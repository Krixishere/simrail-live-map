'use client';

import { useState } from 'react';
import { motion } from 'framer-motion';
import { ImageOff } from 'lucide-react';
import { CATEGORY_COLORS, type VehicleInfo } from '@/lib/simrail/vehicles';
import { cn } from '@/lib/utils';

/**
 * Rolling-stock illustration: a real photo when one is available, a generated
 * side-profile silhouette otherwise.
 *
 * SimRail's own API hosts photographs for stations but not for vehicles.
 * `vehicle.imageUrl` (see `lib/simrail/railcarSpecs.ts`) is set only for the
 * ~110 locomotives/EMUs covered by the vendored `railcars.json` — everything
 * else, including every wagon, falls back to the generated silhouette below.
 */

interface VehicleArtProps {
  vehicle: VehicleInfo;
  className?: string;
  /** Adds a subtle idle animation — used for the hero card. */
  animated?: boolean;
  /**
   * What to show without a photo: the generated silhouette, or a plain
   * "no photo found" box. `missingLabel` is the box's text.
   */
  missingLabel?: string;
}

export function VehicleArt({ vehicle, className, animated, missingLabel }: VehicleArtProps) {
  // Keyed by URL, so a new photo after a failed one gets its own chance.
  const [failedUrl, setFailedUrl] = useState<string | null>(null);

  if (vehicle.imageUrl && failedUrl !== vehicle.imageUrl) {
    const url = vehicle.imageUrl;
    return (
      <motion.img
        src={url}
        alt={vehicle.designation ?? vehicle.model}
        loading="lazy"
        decoding="async"
        className={cn('w-full rounded-md object-cover', className)}
        initial={animated ? { opacity: 0, x: -12 } : false}
        animate={animated ? { opacity: 1, x: 0 } : undefined}
        transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
        onError={() => setFailedUrl(url)}
      />
    );
  }

  if (missingLabel) {
    return <PhotoMissing vehicle={vehicle} label={missingLabel} className={className} />;
  }

  return <GeneratedVehicleArt vehicle={vehicle} className={className} animated={animated} />;
}

/**
 * Said plainly instead of drawn: a made-up silhouette looks like a picture of
 * the vehicle, and it is not one.
 */
function PhotoMissing({
  vehicle,
  label,
  className,
}: {
  vehicle: VehicleInfo;
  label: string;
  className?: string;
}) {
  return (
    <div
      role="img"
      aria-label={`${vehicle.designation ?? vehicle.model}: ${label}`}
      className={cn(
        'flex w-full flex-col items-center justify-center gap-1 rounded-md border border-dashed border-foreground/15 bg-foreground/[0.03] px-1.5 text-center text-muted-foreground',
        className,
      )}
    >
      <ImageOff className="h-[1.1em] w-[1.1em] shrink-0 opacity-70" aria-hidden />
      <span className="leading-tight">{label}</span>
    </div>
  );
}

function GeneratedVehicleArt({ vehicle, className, animated }: VehicleArtProps) {
  const color = CATEGORY_COLORS[vehicle.category];

  return (
    <motion.svg
      viewBox="0 0 200 64"
      className={cn('w-full', className)}
      fill="none"
      role="img"
      aria-label={vehicle.model}
      initial={animated ? { opacity: 0, x: -12 } : false}
      animate={animated ? { opacity: 1, x: 0 } : undefined}
      transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
    >
      <defs>
        <linearGradient id={`veh-body-${vehicle.category}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.9" />
          <stop offset="55%" stopColor={color} stopOpacity="0.55" />
          <stop offset="100%" stopColor={color} stopOpacity="0.3" />
        </linearGradient>
        <linearGradient id={`veh-glass-${vehicle.category}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.55" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0.15" />
        </linearGradient>
      </defs>

      {/* Rail */}
      <rect x="0" y="56" width="200" height="1.5" rx="0.75" fill="currentColor" opacity="0.18" />

      <Shape vehicle={vehicle} />
    </motion.svg>
  );
}

/** Body style per category — the wagon types come straight from the API data. */
function Shape({ vehicle }: { vehicle: VehicleInfo }) {
  const c = vehicle.category;
  switch (c) {
    case 'emu':
      return <EmuShape category={c} />;
    case 'electric-loco':
      return <ElectricLocoShape category={c} />;
    case 'diesel-loco':
      return <DieselLocoShape category={c} />;
    case 'tank-wagon':
      return <TankWagonShape category={c} />;
    case 'hopper':
      return <HopperShape category={c} />;
    case 'flat-wagon':
      return <FlatWagonShape category={c} cargo={vehicle.cargo?.kind ?? null} />;
    case 'open-wagon':
    case 'freight-car':
      return <OpenWagonShape category={c} />;
    default:
      return <PassengerCarShape category={c} />;
  }
}

type ShapeProps = { category: VehicleInfo['category'] };

function Bogies({ positions }: { positions: number[] }) {
  return (
    <g>
      {positions.map((x) => (
        <g key={x}>
          <circle cx={x} cy={52} r={4} fill="#3f3f46" stroke="#52525b" strokeWidth="1" />
          <circle cx={x + 11} cy={52} r={4} fill="#3f3f46" stroke="#52525b" strokeWidth="1" />
          <rect x={x - 3} y={46} width={20} height={4} rx="1.5" fill="#27272a" />
        </g>
      ))}
    </g>
  );
}

/** Pantograph, drawn folded-up as on a running electric unit. */
function Pantograph({ x }: { x: number }) {
  return (
    <g stroke="#a1a1aa" strokeWidth="1.2" fill="none" strokeLinecap="round">
      <path d={`M ${x} 18 L ${x + 8} 8 L ${x + 18} 8`} />
      <path d={`M ${x + 16} 18 L ${x + 8} 8`} />
      <rect x={x + 4} y={6} width={18} height={1.6} rx="0.8" fill="#d4d4d8" stroke="none" />
    </g>
  );
}

function EmuShape({ category }: ShapeProps) {
  const fill = `url(#veh-body-${category})`;
  return (
    <g>
      <Pantograph x={78} />
      {/* Streamlined cab at both ends — EN57-style multiple unit. */}
      <path
        d="M 8 46 L 8 28 Q 10 20 22 19 L 178 19 Q 190 20 192 28 L 192 46 Z"
        fill={fill}
        stroke="currentColor"
        strokeOpacity="0.25"
        strokeWidth="0.8"
      />
      {/* Cab windscreens */}
      <path d="M 12 27 Q 14 23 22 22.5 L 34 22.5 L 34 32 L 12 32 Z" fill={`url(#veh-glass-${category})`} />
      <path d="M 188 27 Q 186 23 178 22.5 L 166 22.5 L 166 32 L 188 32 Z" fill={`url(#veh-glass-${category})`} />
      {/* Passenger windows */}
      {[44, 62, 80, 98, 116, 134, 152].map((x) => (
        <rect key={x} x={x} y={24} width={12} height={9} rx="1.5" fill={`url(#veh-glass-${category})`} />
      ))}
      {/* Door recesses */}
      {[38, 158].map((x) => (
        <rect key={x} x={x} y={22} width={4} height={22} rx="1" fill="#000000" opacity="0.25" />
      ))}
      <rect x="8" y="42" width="184" height="4" fill="#000000" opacity="0.2" />
      <Bogies positions={[24, 84, 152]} />
    </g>
  );
}

function ElectricLocoShape({ category }: ShapeProps) {
  const fill = `url(#veh-body-${category})`;
  return (
    <g>
      <Pantograph x={48} />
      <Pantograph x={124} />
      <path
        d="M 22 46 L 22 24 Q 24 18 34 17 L 166 17 Q 176 18 178 24 L 178 46 Z"
        fill={fill}
        stroke="currentColor"
        strokeOpacity="0.25"
        strokeWidth="0.8"
      />
      {/* Cab windows at both ends */}
      <path d="M 26 25 Q 28 21 36 20.5 L 50 20.5 L 50 30 L 26 30 Z" fill={`url(#veh-glass-${category})`} />
      <path d="M 174 25 Q 172 21 164 20.5 L 150 20.5 L 150 30 L 174 30 Z" fill={`url(#veh-glass-${category})`} />
      {/* Machine-room louvres */}
      {[62, 72, 82, 118, 128, 138].map((x) => (
        <rect key={x} x={x} y={24} width={5} height={14} rx="1" fill="#000000" opacity="0.22" />
      ))}
      <rect x="22" y="42" width="156" height="4" fill="#000000" opacity="0.22" />
      <Bogies positions={[38, 140]} />
    </g>
  );
}

function DieselLocoShape({ category }: ShapeProps) {
  const fill = `url(#veh-body-${category})`;
  return (
    <g>
      {/* Long hood with a raised cab — classic road-switcher profile. */}
      <path
        d="M 20 46 L 20 30 L 76 30 L 76 20 Q 78 17 86 17 L 116 17 Q 124 17 126 20 L 126 30 L 180 30 L 180 46 Z"
        fill={fill}
        stroke="currentColor"
        strokeOpacity="0.25"
        strokeWidth="0.8"
      />
      <rect x="84" y="21" width="30" height="8" rx="1.5" fill={`url(#veh-glass-${category})`} />
      {/* Exhaust stack */}
      <rect x="44" y="26" width="7" height="5" rx="1" fill="#3f3f46" />
      {/* Radiator grilles */}
      {[30, 40, 140, 150, 160].map((x) => (
        <rect key={x} x={x} y={33} width={6} height={8} rx="1" fill="#000000" opacity="0.24" />
      ))}
      <rect x="20" y="42" width="160" height="4" fill="#000000" opacity="0.22" />
      <Bogies positions={[36, 140]} />
    </g>
  );
}

function PassengerCarShape({ category }: ShapeProps) {
  const fill = `url(#veh-body-${category})`;
  return (
    <g>
      <rect
        x="12"
        y="19"
        width="176"
        height="27"
        rx="3"
        fill={fill}
        stroke="currentColor"
        strokeOpacity="0.25"
        strokeWidth="0.8"
      />
      {[24, 42, 60, 78, 96, 114, 132, 150, 168].map((x) => (
        <rect key={x} x={x} y={24} width={12} height={9} rx="1.5" fill={`url(#veh-glass-${category})`} />
      ))}
      <rect x="12" y="42" width="176" height="4" fill="#000000" opacity="0.2" />
      <Bogies positions={[30, 148]} />
    </g>
  );
}

/** Open wagon / gondola — the `…W` classes, typically coal or ballast. */
function OpenWagonShape({ category }: ShapeProps) {
  const fill = `url(#veh-body-${category})`;
  return (
    <g>
      <path
        d="M 14 46 L 14 26 L 186 26 L 186 46 Z"
        fill={fill}
        stroke="currentColor"
        strokeOpacity="0.25"
        strokeWidth="0.8"
      />
      {[30, 52, 74, 96, 118, 140, 162].map((x) => (
        <rect key={x} x={x} y={26} width={3} height={20} fill="#000000" opacity="0.2" />
      ))}
      <rect x="14" y="26" width="172" height="2.5" fill="#ffffff" opacity="0.15" />
      <Bogies positions={[30, 148]} />
    </g>
  );
}

/** Self-discharging hopper — the `…V` classes. Sloped underframe. */
function HopperShape({ category }: ShapeProps) {
  const fill = `url(#veh-body-${category})`;
  return (
    <g>
      <path
        d="M 14 24 L 186 24 L 186 38 L 168 48 L 32 48 L 14 38 Z"
        fill={fill}
        stroke="currentColor"
        strokeOpacity="0.25"
        strokeWidth="0.8"
      />
      <rect x="14" y="24" width="172" height="2.5" fill="#ffffff" opacity="0.15" />
      {[60, 100, 140].map((x) => (
        <path key={x} d={`M ${x} 38 L ${x + 12} 38 L ${x + 7} 46 L ${x + 5} 46 Z`} fill="#000000" opacity="0.25" />
      ))}
      <Bogies positions={[26, 152]} />
    </g>
  );
}

/** Tank wagon — the `…Ra` classes. Cylindrical barrel with end domes. */
function TankWagonShape({ category }: ShapeProps) {
  const fill = `url(#veh-body-${category})`;
  return (
    <g>
      <rect x="12" y="44" width="176" height="3" rx="1.5" fill="#000000" opacity="0.3" />
      <rect
        x="18"
        y="24"
        width="164"
        height="20"
        rx="10"
        fill={fill}
        stroke="currentColor"
        strokeOpacity="0.25"
        strokeWidth="0.8"
      />
      {/* Highlight along the top of the barrel. */}
      <rect x="26" y="27" width="148" height="2.5" rx="1.25" fill="#ffffff" opacity="0.22" />
      {/* Filling dome and walkway. */}
      <rect x="92" y="19" width="16" height="6" rx="1.5" fill="#3f3f46" />
      <rect x="88" y="17.5" width="24" height="2" rx="1" fill="#52525b" />
      <Bogies positions={[30, 148]} />
    </g>
  );
}

/** Container flat — the `…Z` classes. Stacks boxes when carrying containers. */
function FlatWagonShape({ category, cargo }: ShapeProps & { cargo: string | null }) {
  const fill = `url(#veh-body-${category})`;
  const hasBoxes = cargo === 'containers' || cargo === 'gas';

  return (
    <g>
      {hasBoxes && (
        <g>
          <rect x="26" y="20" width="70" height="20" rx="1.5" fill="#3f6212" opacity="0.85" />
          <rect x="102" y="20" width="70" height="20" rx="1.5" fill="#7c2d12" opacity="0.85" />
          {[34, 42, 50, 58, 66, 74, 82, 110, 118, 126, 134, 142, 150, 158].map((x) => (
            <rect key={x} x={x} y={22} width={1.5} height={16} fill="#000000" opacity="0.28" />
          ))}
        </g>
      )}
      <rect x="12" y="40" width="176" height="6" rx="1" fill={fill} stroke="currentColor" strokeOpacity="0.25" strokeWidth="0.8" />
      <Bogies positions={[28, 150]} />
    </g>
  );
}
