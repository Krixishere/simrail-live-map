'use client';

import * as React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * A push-layout side panel: slides in from the right and, because it's a
 * normal flex sibling rather than a fixed-position overlay, the map container
 * next to it shrinks to make room instead of being covered. There is
 * deliberately no backdrop — the map stays fully interactive while a panel is
 * open, which is the point of a panel over a modal.
 *
 * Replaces the earlier Radix-Dialog-based `Sheet`: that rendered as a fixed
 * overlay with a dimming backdrop, which blocked map interaction until
 * dismissed. `PanelHeader`/`PanelTitle`/`PanelDescription` below are plain
 * elements (not Radix `Dialog.Title`/`Description`) since those require a
 * `Dialog.Root` ancestor to avoid throwing — this panel intentionally has none.
 */

interface SidePanelProps {
  open: boolean;
  onClose: () => void;
  children: React.ReactNode;
  /** aria-label for the close button and the panel's accessible name. */
  label: string;
}

const MOBILE_QUERY = '(max-width: 639px)';

function subscribeMobile(onChange: () => void) {
  const query = window.matchMedia(MOBILE_QUERY);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}

/** Phone-width layout, read straight from the media query (SSR: desktop). */
function useIsMobile(): boolean {
  return React.useSyncExternalStore(
    subscribeMobile,
    () => window.matchMedia(MOBILE_QUERY).matches,
    () => false,
  );
}

export function SidePanel({ open, onClose, children, label }: SidePanelProps) {
  // On a phone a 27rem side column is the whole screen: the map (and the
  // selected train's route on it) disappeared entirely and the map's header
  // controls wrapped down over the panel. There the panel becomes a bottom
  // sheet instead, and the map keeps the top of the screen. The parent's flex
  // container switches to a column at the same breakpoint.
  const isMobile = useIsMobile();
  const size = isMobile ? 'var(--panel-height)' : 'var(--panel-width)';
  const axis = isMobile ? 'height' : 'width';

  return (
    <AnimatePresence initial={false}>
      {open && (
        <motion.aside
          key={axis}
          initial={{ [axis]: 0, opacity: 0 }}
          animate={{ [axis]: size, opacity: 1 }}
          exit={{ [axis]: 0, opacity: 0 }}
          transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
          className={cn(
            'relative shrink-0 overflow-hidden bg-card',
            isMobile ? 'w-full border-t border-border' : 'h-full border-l border-border',
          )}
          style={{
            ['--panel-width' as string]: 'min(27rem, 100vw)',
            ['--panel-height' as string]: '58dvh',
          }}
          aria-label={label}
        >
          <div
            className={cn(
              'flex flex-col',
              isMobile ? 'h-[58dvh] w-full' : 'h-full w-[min(27rem,100vw)]',
            )}
          >
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="absolute right-4 top-4 z-10 rounded-md bg-card/75 p-1.5 text-muted-foreground backdrop-blur transition-all hover:bg-accent hover:text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
            >
              <X className="h-4 w-4" />
            </button>
            {children}
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}

export function PanelHeader({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('flex flex-col space-y-1.5', className)} {...props} />;
}

export function PanelTitle({ className, ...props }: React.HTMLAttributes<HTMLHeadingElement>) {
  return (
    <h2
      className={cn('text-lg font-semibold tracking-tight text-foreground', className)}
      {...props}
    />
  );
}

export function PanelDescription({ className, ...props }: React.HTMLAttributes<HTMLParagraphElement>) {
  return <p className={cn('text-sm text-muted-foreground', className)} {...props} />;
}
