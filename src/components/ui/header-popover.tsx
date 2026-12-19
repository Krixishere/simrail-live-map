'use client';

import { useEffect, useId, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';

import { useT } from '@/lib/i18n';
import { cn } from '@/lib/utils';

/**
 * A header button that opens a panel under it — the shared frame of the
 * layers, settings and most-watched menus.
 *
 * From tablet width up the panel hangs from the button's right edge. On a
 * phone the buttons sit in the middle of a narrow bar, so a panel anchored
 * to one would run off the left of the screen; there it spans the width
 * under the bar instead. Escape or a click on the map closes it.
 */
export function HeaderPopover({
  title,
  subtitle,
  trigger,
  triggerClassName,
  width = 'sm:w-[20rem]',
  children,
}: {
  title: string;
  subtitle?: React.ReactNode;
  /** Button content; `open` lets it change while the panel is up. */
  trigger: (open: boolean) => React.ReactNode;
  triggerClassName?: string;
  /** Panel width from `sm` up, as a Tailwind class. */
  width?: string;
  children: (close: () => void) => React.ReactNode;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const close = () => setOpen(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={title}
        title={title}
        className={cn(
          'glass flex h-[38px] items-center gap-1.5 rounded-xl px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
          open ? 'text-foreground' : 'text-muted-foreground hover:text-foreground',
          triggerClassName,
        )}
      >
        {trigger(open)}
      </button>

      <AnimatePresence>
        {open && (
          <>
            {/* Click-away catcher; sits under the panel but over the map. */}
            <div className="fixed inset-0 z-[1450]" onClick={close} />

            <motion.div
              id={panelId}
              role="dialog"
              aria-label={title}
              initial={{ opacity: 0, y: -6, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -6, scale: 0.98 }}
              transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
              className={cn(
                'glass fixed inset-x-3 top-[3.75rem] z-[1500] flex max-h-[calc(100dvh-4.75rem)] origin-top-right flex-col overflow-hidden rounded-2xl shadow-2xl',
                'sm:absolute sm:inset-x-auto sm:right-0 sm:top-[calc(100%+8px)] sm:max-h-[calc(100dvh-6rem)]',
                width,
              )}
            >
              <div className="flex shrink-0 items-start gap-3 px-4 pb-2.5 pt-3.5">
                <div className="min-w-0 flex-1">
                  <p className="font-board text-xl font-bold leading-none">{title}</p>
                  {subtitle && (
                    <div className="mt-1 text-[11px] leading-snug text-muted-foreground">{subtitle}</div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={close}
                  aria-label={t.common.close}
                  className="-mr-1.5 -mt-1 grid h-7 w-7 shrink-0 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-foreground/[0.07] hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-4">
                {children(close)}
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}

/** A labelled group inside a header panel. */
export function PopoverSection({
  label,
  aside,
  children,
  className,
}: {
  label: string;
  aside?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={cn('flex flex-col gap-2 border-t border-border pt-3 first:border-t-0 first:pt-0', className)}>
      <div className="flex items-baseline gap-2">
        <h3 className="text-xs font-semibold text-foreground/80">{label}</h3>
        {aside && <span className="ml-auto text-[10px] text-muted-foreground">{aside}</span>}
      </div>
      {children}
    </section>
  );
}
