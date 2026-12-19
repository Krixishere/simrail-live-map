'use client';

import { motion } from 'framer-motion';
import type { SignalAspect } from '@/lib/simrail/types';
import { ASPECT_META } from '@/lib/simrail/signals';
import { cn } from '@/lib/utils';

/**
 * PKP-style light semaphore.
 *
 * Artwork and structure: PITKOWA KOLEJ — "Aplikacja Semafor"
 * (https://pitkowakolej.pl/semafor-pl/), used with the author's permission
 * on condition of attribution. The hood and light-strip images in
 * `public/semaphore/` are the author's, unmodified; the layout below follows
 * the app's own component — one `Lens` box per chamber (stacked with
 * `clear: both; float: left` in a `display: table` wrapper), holding a
 * `Background` image laid over a round `Color` div whose place inside the
 * hood comes from `--top`/`--left`/`--width`/`--height` (see `.signal-lens*`
 * in globals.css). The credit is shown next to the graphic (see
 * `SEMAPHORE_ART_CREDIT`) and in the README; keep both if you reuse this.
 *
 * Aspects follow PKP PLK instruction Ie-1 (E-1), version in force from
 * 2026-01-17, § "Semafory świetlne nadają następujące sygnały":
 *
 *   S 1   Stój                          one red, steady
 *   S 2   Vmax                          one green, steady
 *   S 6   ≤100 km/h, then Vmax          upper green steady + lower orange
 *                                       steady + green light strip below
 *   S 10  ≤40 km/h, then Vmax           upper green steady + lower orange steady
 *   S 10a ≤60 km/h, then Vmax           as S 10 + orange light strip below
 *
 * Chambers top to bottom: green, orange (upper), red, orange (lower), white
 * (Sz), with the two light strips ("pasy świetlne", green over orange) in
 * boxes under the head.
 *
 * What the data allows, and what it doesn't:
 *   SimRail's API publishes no lamp states, only the speed the signal in
 *   front permits. Ie-1 signals exactly three restricted speeds — 40, 60 and
 *   100 km/h — so a reading is drawn as the class that contains it: 50 as
 *   the ≤60 aspect, 80 as ≤100, 130 as S 2 (above 100 km/h a PKP signal
 *   shows "largest permitted speed" and the figure comes from the timetable).
 *   The exact speed is always printed next to the graphic. The API also says
 *   nothing about the signal after this one, so each restriction is drawn in
 *   its "…then Vmax" form (S 6 / S 10 / S 10a) rather than guessing one of the
 *   flashing variants (S 3–S 5, S 7–S 9, S 11–S 13a) that preview it.
 */

type Color = 'green' | 'orange' | 'red' | 'white';

const LAMP_ON: Record<Color, string> = {
  green: 'rgb(0, 255, 128)',
  orange: 'rgb(255, 150, 0)',
  red: 'rgb(255, 0, 0)',
  white: 'rgb(255, 255, 255)',
};

const LAMP_GLOW: Record<Color, string> = {
  green: 'rgba(0, 255, 128, 0.6)',
  orange: 'rgba(255, 150, 0, 0.6)',
  red: 'rgba(255, 0, 0, 0.6)',
  white: 'rgba(255, 255, 255, 0.6)',
};

/** Unlit lamp colour, as decoded from the reference markup. */
const LAMP_OFF = 'rgb(58, 58, 58)';

interface PositionState {
  lit: boolean;
  color?: Color;
  blinking?: boolean;
}

const DARK: PositionState = { lit: false };
const GREEN: PositionState = { lit: true, color: 'green' };
const RED: PositionState = { lit: true, color: 'red' };
const ORANGE: PositionState = { lit: true, color: 'orange' };

type Strip = 'green' | 'orange' | null;

interface PkpAspect {
  /** Ie-1 signal code, e.g. `S 10a`. */
  code: string | null;
  /** Chambers top to bottom: green, orange, red, orange, white. */
  lamps: PositionState[];
  /** Horizontal light strip under the head: green = 100, orange = 60 km/h. */
  strip: Strip;
}

const S1: PkpAspect = { code: 'S 1', lamps: [DARK, DARK, RED, DARK, DARK], strip: null };
const S2: PkpAspect = { code: 'S 2', lamps: [GREEN, DARK, DARK, DARK, DARK], strip: null };
const S6: PkpAspect = { code: 'S 6', lamps: [GREEN, DARK, DARK, ORANGE, DARK], strip: 'green' };
const S10: PkpAspect = { code: 'S 10', lamps: [GREEN, DARK, DARK, ORANGE, DARK], strip: null };
const S10A: PkpAspect = { code: 'S 10a', lamps: [GREEN, DARK, DARK, ORANGE, DARK], strip: 'orange' };
const DARK_HEAD: PkpAspect = { code: null, lamps: [DARK, DARK, DARK, DARK, DARK], strip: null };

/** Which Ie-1 aspect draws each speed class — see the module note. */
export const PKP_ASPECT: Record<SignalAspect, PkpAspect> = {
  stop: S1,
  limit40: S10,
  limit50: S10A,
  limit60: S10A,
  limit80: S6,
  limit100: S6,
  limit130: S2,
  clear: S2,
  unknown: DARK_HEAD,
};

/** Speeds Ie-1 has an aspect of its own for; others are drawn by class. */
export const PKP_EXACT_ASPECTS: ReadonlySet<SignalAspect> = new Set([
  'stop',
  'limit40',
  'limit60',
  'limit100',
  'clear',
]);

/** Who drew the semaphore art — shown wherever the graphic is. */
export const SEMAPHORE_ART_CREDIT = {
  author: 'PITKOWA KOLEJ',
  url: 'https://pitkowakolej.pl/semafor-pl/',
} as const;

/** Chamber geometry in reference px, as in the author's app. */
const LENSES = [
  { bg: '/semaphore/lamp-top.svg', height: 78, colorTop: 25 },
  { bg: '/semaphore/lamp-middle.svg', height: 60, colorTop: 12 },
  { bg: '/semaphore/lamp-middle.svg', height: 60, colorTop: 12 },
  { bg: '/semaphore/lamp-middle.svg', height: 60, colorTop: 12 },
  { bg: '/semaphore/lamp-bottom.svg', height: 78, colorTop: 16 },
] as const;

/**
 * Light-strip boxes under the head, as in the author's app for a head with
 * both strips: green in the upper box, orange in the lower one (which also
 * carries the signal's name plate). Each strip is a 90 x 15 pill behind the
 * box's three windows.
 */
const STRIPS = [
  { color: 'green', bg: '/semaphore/bar-first.svg', height: 30, top: 8 },
  { color: 'orange', bg: '/semaphore/bar-second.svg', height: 78, top: 5 },
] as const;
const REF_STRIP_LEFT = 5;
const REF_STRIP_WIDTH = 90;
const REF_STRIP_HEIGHT = 15;

const REF_WIDTH = 100;
const REF_LAMP = 40;
const REF_LEFT = 30;

const SIZES = { sm: 40, md: 66, lg: 96, xl: 128 } as const;

interface SemaphoreProps {
  aspect: SignalAspect;
  label?: string;
  size?: keyof typeof SIZES;
  className?: string;
}

export function Semaphore({ aspect, label, size = 'md', className }: SemaphoreProps) {
  const { lamps: positions, strip, code } = PKP_ASPECT[aspect];
  const scale = SIZES[size] / REF_WIDTH;

  return (
    <div className={cn('flex flex-col items-center gap-1.5', className)}>
      <div
        className="table"
        style={{ margin: '0 auto' }}
        role="img"
        aria-label={`Semaphore showing ${code ?? ''} ${ASPECT_META[aspect].label}`.trim()}
      >
        {LENSES.map((lens, index) => {
          const state = positions[index]!;
          const on = state.lit && state.color;
          const color = on ? LAMP_ON[state.color!] : LAMP_OFF;
          const glow = on ? LAMP_GLOW[state.color!] : 'transparent';

          return (
            <div
              key={index}
              className="signal-lens"
              style={
                {
                  '--width': `${REF_WIDTH * scale}px`,
                  '--height': `${lens.height * scale}px`,
                } as React.CSSProperties
              }
            >
              <div className="signal-lens-bg" style={{ backgroundImage: `url(${lens.bg})` }} />
              <motion.div
                className="signal-lens-color"
                style={
                  {
                    '--top': `${lens.colorTop * scale}px`,
                    '--left': `${REF_LEFT * scale}px`,
                    '--width': `${REF_LAMP * scale}px`,
                    '--height': `${REF_LAMP * scale}px`,
                  } as React.CSSProperties
                }
                initial={false}
                animate={{
                  backgroundColor: color,
                  // A zero-radius, transparent shadow rather than the literal
                  // string `'none'` — both `color` and this stay numeric/color
                  // values the whole time, so framer-motion actually tweens
                  // the glow up and down instead of snapping it on the last
                  // frame the way an interpolation into `'none'` would.
                  boxShadow: on ? `0 0 ${10 * scale}px ${glow}` : `0 0 0px transparent`,
                  opacity: state.lit && state.blinking ? [1, 0.3, 1] : 1,
                }}
                transition={
                  state.lit && state.blinking
                    ? { duration: 1.3, repeat: Infinity, ease: 'easeInOut' }
                    : { duration: 0.45, ease: 'easeInOut' }
                }
              />
            </div>
          );
        })}

        {/* Light strips ("pasy świetlne") under the head. */}
        {STRIPS.map((box) => {
          const on = strip === box.color;
          return (
            <div
              key={box.color}
              className="signal-lens"
              style={
                {
                  '--width': `${REF_WIDTH * scale}px`,
                  '--height': `${box.height * scale}px`,
                } as React.CSSProperties
              }
            >
              <div className="signal-lens-bg" style={{ backgroundImage: `url(${box.bg})` }} />
              <motion.div
                className="signal-lens-color"
                style={
                  {
                    '--top': `${box.top * scale}px`,
                    '--left': `${REF_STRIP_LEFT * scale}px`,
                    '--width': `${REF_STRIP_WIDTH * scale}px`,
                    '--height': `${REF_STRIP_HEIGHT * scale}px`,
                  } as React.CSSProperties
                }
                initial={false}
                animate={{
                  backgroundColor: on ? LAMP_ON[box.color] : LAMP_OFF,
                  boxShadow: on
                    ? `0 0 ${10 * scale}px ${LAMP_GLOW[box.color]}`
                    : '0 0 0px transparent',
                }}
                transition={{ duration: 0.45, ease: 'easeInOut' }}
              />
            </div>
          );
        })}
      </div>

      {label && (
        <span className="max-w-[11rem] truncate font-mono text-[10px] tracking-tight text-muted-foreground">
          {label}
        </span>
      )}
    </div>
  );
}

/** Compact indicator for lists, legends and map tooltips. */
export function SemaphoreDot({
  aspect,
  className,
}: {
  aspect: SignalAspect;
  className?: string;
}) {
  const meta = ASPECT_META[aspect];
  return (
    <span className={cn('relative inline-flex h-2.5 w-2.5 shrink-0', className)}>
      <span
        className="absolute inset-0 rounded-full"
        style={{ backgroundColor: meta.color, boxShadow: `0 0 8px ${meta.color}` }}
      />
      {aspect === 'stop' && (
        <span
          className="absolute inset-0 animate-pulse-ring rounded-full"
          style={{ backgroundColor: meta.color }}
        />
      )}
    </span>
  );
}
