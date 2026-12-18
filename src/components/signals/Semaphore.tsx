'use client';

import { motion } from 'framer-motion';
import type { SignalAspect } from '@/lib/simrail/types';
import { ASPECT_META } from '@/lib/simrail/signals';
import { cn } from '@/lib/utils';

/**
 * PKP-style light semaphore — structure copied 1:1 from the reference PKP
 * signal simulator's own rendered component: a `Lens` box per chamber (Top,
 * Middle x3, Bottom, stacked via `clear: both; float: left` inside a
 * `display: table` wrapper), each holding a `Background` hood image and a
 * circular `Color` div positioned inside it via `--top`/`--left`/`--width`/
 * `--height` custom properties (see `.signal-lens*` in globals.css). The
 * hood art (`public/semaphore/lamp-{top,middle,bottom}.svg`) is vendored
 * from that same reference simulator, unmodified.
 *
 * IMPORTANT — how much of this is real:
 *   The SimRail API publishes no lamp states. It reports only the speed each
 *   signal indicates to the train approaching it, and that speed reliably
 *   falls into one of the standard PKP restriction classes — 40 / 50 / 60 /
 *   100 / 130 km/h, plus 0 (stop) and the 32767 "line speed" sentinel — see
 *   `aspectFromSpeed` in `lib/simrail/signals.ts`.
 *
 *   The lamp layout below is no longer a severity-ordering guess — it's
 *   built from actual PKP signalling references (Ie-4 instruction summaries):
 *
 *     - enkol.pl/Semafor (Wikipedia mirror): a station entry semaphore's five
 *       chambers have a FIXED colour per position, top to bottom — green,
 *       orange, red, orange, matte-white. Position 3 (red) matches the one
 *       data point already confirmed from the reference simulator's own S1
 *       markup, which is what makes the rest of this trustworthy: the lamp
 *       a real semaphore lights for a given aspect is always one of these
 *       five fixed-colour positions, never an arbitrary colour choice.
 *     - transportszynowy.pl/Kolej/sygnalizacjaswietlne: documents the actual
 *       aspects (S2 through S13a) — S2 "largest permitted speed" is green
 *       alone, steady; a *blinking* green means the same speed now but a
 *       reduction is coming at the next signal (used here for the 130 case,
 *       since our data has no "next signal" to show separately); a signal
 *       with two lamps lit always has the lower one as steady orange.
 *
 *   What's still a considered simplification rather than a cited example:
 *   PKP's own aspect set encodes *both* the current speed and a preview of
 *   the next signal (e.g. S7 = 100 now and 100 again next, S9 = 100 now and
 *   stop next) — SimRail's feed only ever gives us the current figure, so
 *   there is no "next signal" to preview and every aspect below is the
 *   plain, no-preview case. 50 km/h has no distinct chamber pattern in any
 *   source found, so it shares 60's — closer numerically than to 40, and the
 *   exact figure is still shown as text next to the graphic either way. 40 is
 *   placed on the *lower* orange (position 4, next to red) rather than the
 *   upper one (position 2, next to green) as a considered choice to keep it
 *   visually distinct from — and read as more restrictive than — the 100
 *   case, consistent with position 4 sitting closer to the stop lamp.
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

/**
 * Fixed position → colour, top to bottom, per enkol.pl: green, orange, red,
 * orange, matte-white. Position 5 (white) is for shunting/substitute signals
 * outside this app's scope, so it never lights up below.
 */
const ASPECT_LAMPS: Record<SignalAspect, PositionState[]> = {
  // Position 3 (red) — the one directly confirmed data point.
  stop: [DARK, DARK, { lit: true, color: 'red' }, DARK, DARK],
  // Position 4, the *lower* orange (next to red) — kept visually distinct
  // from, and more severe-reading than, the upper-orange 100 case below.
  limit40: [DARK, DARK, DARK, { lit: true, color: 'orange' }, DARK],
  // No distinct cited pattern for 50 — grouped with 60 (see module note).
  limit50: [DARK, { lit: true, color: 'orange' }, DARK, { lit: true, color: 'orange' }, DARK],
  // Both oranges together — a real PKP pattern (S9's "100 now, stop next"),
  // reused here as a distinct middle step between the 40 and 100 aspects.
  limit60: [DARK, { lit: true, color: 'orange' }, DARK, { lit: true, color: 'orange' }, DARK],
  // 80 is a newer class with no cited pattern either — it shares the plain
  // upper-orange look with 100 (the exact value is always shown as text).
  limit80: [DARK, { lit: true, color: 'orange' }, DARK, DARK, DARK],
  // Position 2, the upper orange (next to green) — matches S7 "100 now, 100
  // still at the next signal", the plain no-preview 100 case.
  limit100: [DARK, { lit: true, color: 'orange' }, DARK, DARK, DARK],
  // Blinking green — S3's real meaning is "top speed now, a reduction is
  // coming at the next signal", which is exactly what a 130 reading (below
  // most lines' unrestricted Vmax) implies without data on that next signal.
  limit130: [{ lit: true, color: 'green', blinking: true }, DARK, DARK, DARK, DARK],
  // Steady green alone — S2, "largest permitted speed", cited directly.
  clear: [{ lit: true, color: 'green' }, DARK, DARK, DARK, DARK],
  unknown: [DARK, DARK, DARK, DARK, DARK],
};

/** Chamber geometry in reference px — copied from the decoded markup's inline styles. */
const LENSES = [
  { bg: '/semaphore/lamp-top.svg', height: 78, colorTop: 25 },
  { bg: '/semaphore/lamp-middle.svg', height: 60, colorTop: 12 },
  { bg: '/semaphore/lamp-middle.svg', height: 60, colorTop: 12 },
  { bg: '/semaphore/lamp-middle.svg', height: 60, colorTop: 12 },
  { bg: '/semaphore/lamp-bottom.svg', height: 78, colorTop: 16 },
] as const;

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
  const positions = ASPECT_LAMPS[aspect];
  const scale = SIZES[size] / REF_WIDTH;

  return (
    <div className={cn('flex flex-col items-center gap-1.5', className)}>
      <div
        className="table"
        style={{ margin: '0 auto' }}
        role="img"
        aria-label={`Semaphore showing ${ASPECT_META[aspect].label}`}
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
