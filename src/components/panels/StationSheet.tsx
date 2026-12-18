'use client';

import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowUp,
  Bot,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Crosshair,
  ExternalLink,
  Gauge,
  MapPin,
  Signal,
  User,
} from 'lucide-react';

import { SidePanel, PanelDescription, PanelHeader, PanelTitle } from '@/components/ui/panel';
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
  Badge,
  ScrollArea,
  Separator,
  Skeleton,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/primitives';
import { Button } from '@/components/ui/button';
import { VehicleArt } from '@/components/vehicles/VehicleArt';

import type { Station, SteamProfile, Train } from '@/lib/simrail/types';
import { leadVehicle } from '@/lib/simrail/vehicles';
import { useT } from '@/lib/i18n';
import { cn, initials } from '@/lib/utils';

interface StationSheetProps {
  station: Station | null;
  dispatcher: SteamProfile | undefined;
  /** Trains within a few km — gives the panel a sense of activity. */
  nearbyTrains: Train[];
  onClose: () => void;
  onFocus: (station: Station) => void;
  onSelectTrain: (train: Train) => void;
}

export function StationSheet({
  station,
  dispatcher,
  nearbyTrains,
  onClose,
  onFocus,
  onSelectTrain,
}: StationSheetProps) {
  const t = useT();

  return (
    <SidePanel open={Boolean(station)} onClose={onClose} label={station?.name ?? 'Station'}>
      {station && (
        <StationSheetContent
          key={station.id}
          station={station}
          dispatcher={dispatcher}
          nearbyTrains={nearbyTrains}
          onFocus={onFocus}
          onSelectTrain={onSelectTrain}
          t={t}
        />
      )}
    </SidePanel>
  );
}

/**
 * Split out so `key={station.id}` above remounts it per station — the image
 * gallery's `activeIndex` and the entrance animations should reset when you
 * jump straight from one station to another, not carry over.
 */
function StationSheetContent({
  station,
  dispatcher,
  nearbyTrains,
  onFocus,
  onSelectTrain,
  t,
}: {
  station: Station;
  dispatcher: SteamProfile | undefined;
  nearbyTrains: Train[];
  onFocus: (station: Station) => void;
  onSelectTrain: (train: Train) => void;
  t: ReturnType<typeof useT>;
}) {
  const gallery = useMemo(
    () => [station.images.main, ...station.images.additional].filter((url): url is string => Boolean(url)),
    [station.images.main, station.images.additional],
  );
  const [activeImage, setActiveImage] = useState(0);
  const [copied, setCopied] = useState(false);

  const copyCoordinates = () => {
    const text = `${station.position.lat.toFixed(5)}, ${station.position.lng.toFixed(5)}`;
    void navigator.clipboard.writeText(text);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  };

  return (
    <>
      {gallery.length > 0 && (
        <div className="relative z-0 h-44 shrink-0 overflow-hidden">
          <AnimatePresence mode="wait">
            <motion.img
              key={gallery[activeImage]}
              src={gallery[activeImage]}
              alt={station.name}
              className="h-full w-full object-cover"
              loading="lazy"
              initial={{ opacity: 0, scale: 1.04 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
            />
          </AnimatePresence>

          {/* Solid through the bottom third — where the header text sits —
              fading out higher up, so the photo never competes with the
              title/description for contrast. */}
          <div className="absolute inset-0 bg-gradient-to-t from-card from-40% via-card/85 via-60% to-transparent" />

          {gallery.length > 1 && (
            <>
              <button
                type="button"
                onClick={() => setActiveImage((i) => (i - 1 + gallery.length) % gallery.length)}
                aria-label={t.station.prevPhoto}
                className="absolute left-2 top-1/2 z-10 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-full bg-black/40 text-white/90 backdrop-blur transition-colors hover:bg-black/60"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setActiveImage((i) => (i + 1) % gallery.length)}
                aria-label={t.station.nextPhoto}
                className="absolute right-2 top-1/2 z-10 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-full bg-black/40 text-white/90 backdrop-blur transition-colors hover:bg-black/60"
              >
                <ChevronRight className="h-4 w-4" />
              </button>

              <div className="absolute right-2 top-2 z-10 rounded-full bg-black/40 px-2 py-0.5 text-[10px] font-medium text-white/90 backdrop-blur">
                {activeImage + 1}/{gallery.length}
              </div>

              <div className="absolute bottom-11 left-0 right-0 z-10 flex items-center justify-center gap-1.5">
                {gallery.map((url, index) => (
                  <button
                    key={url}
                    type="button"
                    onClick={() => setActiveImage(index)}
                    aria-label={`${t.station.photo} ${index + 1}`}
                    className={cn(
                      'h-1.5 rounded-full transition-all',
                      index === activeImage ? 'w-4 bg-white' : 'w-1.5 bg-white/50 hover:bg-white/75',
                    )}
                  />
                ))}
              </div>
            </>
          )}
        </div>
      )}

      <PanelHeader
        className={cn(
          'relative z-10 shrink-0 border-b border-border px-5 pb-4',
          gallery.length > 0 ? '-mt-11 pt-0' : 'pt-5',
        )}
      >
        <div className="flex items-start gap-3 pr-8">
          <Tooltip>
            <TooltipTrigger asChild>
              <div
                className={cn(
                  'grid h-11 w-11 shrink-0 place-items-center rounded-xl border',
                  station.isPlayerDispatched
                    ? 'border-amber-500/25 bg-amber-500/10 text-amber-500'
                    : 'border-border bg-secondary text-muted-foreground',
                )}
              >
                {station.isPlayerDispatched ? (
                  <User className="h-5 w-5" />
                ) : (
                  <Bot className="h-5 w-5" />
                )}
              </div>
            </TooltipTrigger>
            <TooltipContent>
              {station.isPlayerDispatched ? t.station.playerDispatcherTip : t.station.aiDispatcherTip}
            </TooltipContent>
          </Tooltip>

          <div className="min-w-0 flex-1">
            <PanelTitle className="truncate text-xl">{station.name}</PanelTitle>
            <Tooltip>
              <TooltipTrigger asChild>
                <PanelDescription className="w-fit cursor-default font-mono">
                  {station.prefix}
                </PanelDescription>
              </TooltipTrigger>
              <TooltipContent>{t.station.prefixTip}</TooltipContent>
            </Tooltip>
          </div>
        </div>

        <div className="flex items-center gap-2 pt-1">
          <Badge variant={station.isPlayerDispatched ? 'warning' : 'secondary'}>
            {station.isPlayerDispatched ? t.station.playerDispatcher : t.station.aiDispatcher}
          </Badge>
          <DifficultyBadge level={station.difficulty} label={t.station.difficulty} tip={t.station.difficultyTip} />
          <Button
            size="sm"
            variant="ghost"
            className="ml-auto h-7 gap-1.5 px-2 text-xs"
            onClick={() => onFocus(station)}
          >
            <Crosshair className="h-3.5 w-3.5" />
            {t.train.centre}
          </Button>
        </div>
      </PanelHeader>

      <ScrollArea className="flex-1">
        <div className="flex flex-col gap-5 px-5 py-5">
          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25, delay: 0.02, ease: [0.22, 1, 0.36, 1] }}
          >
            {station.isPlayerDispatched && station.dispatcherSteamId ? (
              <div className="flex items-center gap-3 rounded-xl border border-amber-500/20 bg-amber-500/[0.06] p-3">
                <Avatar className="h-11 w-11">
                  {dispatcher?.avatar && (
                    <AvatarImage src={dispatcher.avatar} alt={dispatcher.name} />
                  )}
                  <AvatarFallback>{dispatcher ? initials(dispatcher.name) : '··'}</AvatarFallback>
                </Avatar>

                <div className="min-w-0 flex-1">
                  <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
                    {t.station.onDuty}
                  </p>
                  {dispatcher ? (
                    <p className="truncate text-sm font-medium">{dispatcher.name}</p>
                  ) : (
                    <Skeleton className="mt-0.5 h-4 w-28" />
                  )}
                </div>

                {dispatcher?.profileUrl && (
                  <Button asChild size="sm" variant="ghost" className="h-7 gap-1 px-2 text-xs">
                    <a href={dispatcher.profileUrl} target="_blank" rel="noopener noreferrer">
                      {t.common.steamProfile}
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </Button>
                )}
              </div>
            ) : (
              <div className="flex items-center gap-3 rounded-xl border border-border bg-secondary/40 p-3">
                <div className="grid h-10 w-10 place-items-center rounded-full bg-secondary text-muted-foreground">
                  <Bot className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-sm font-medium">{t.station.aiBox}</p>
                  <p className="text-xs text-muted-foreground">{t.station.aiBoxDesc}</p>
                </div>
              </div>
            )}
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25, delay: 0.06, ease: [0.22, 1, 0.36, 1] }}
          >
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  onClick={copyCoordinates}
                  className="flex w-full items-center gap-2.5 rounded-xl border border-border bg-secondary/40 px-3.5 py-2.5 text-left transition-colors hover:bg-secondary"
                >
                  <MapPin className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                  <span className="tabular min-w-0 flex-1 truncate font-mono text-[11px] text-muted-foreground">
                    {station.position.lat.toFixed(5)}, {station.position.lng.toFixed(5)}
                  </span>
                  <AnimatePresence mode="wait" initial={false}>
                    <motion.span
                      key={copied ? 'copied' : 'copy'}
                      initial={{ opacity: 0, scale: 0.8 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.8 }}
                      transition={{ duration: 0.15 }}
                      className="shrink-0 text-muted-foreground"
                    >
                      {copied ? (
                        <Check className="h-3.5 w-3.5 text-emerald-500" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                    </motion.span>
                  </AnimatePresence>
                </button>
              </TooltipTrigger>
              <TooltipContent>{copied ? t.station.copied : t.station.copyCoords}</TooltipContent>
            </Tooltip>
          </motion.div>

          <Separator />

          <motion.section
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25, delay: 0.1, ease: [0.22, 1, 0.36, 1] }}
            className="flex flex-col gap-2"
          >
            <h3 className="flex items-center gap-1.5 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
              <Signal className="h-3.5 w-3.5" />
              {t.station.nearby} ({nearbyTrains.length})
              {nearbyTrains.length > 0 && (
                <span className="ml-auto h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />
              )}
            </h3>

            {nearbyTrains.length === 0 ? (
              <p className="text-xs text-muted-foreground">{t.station.noNearby}</p>
            ) : (
              <ul className="flex flex-col gap-1.5 font-mono">
                {nearbyTrains.map((train, index) => {
                  const moving = train.velocity > 1;
                  const lead = leadVehicle(train.vehicles);
                  return (
                    <motion.li
                      key={train.id}
                      initial={{ opacity: 0, x: -8 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{
                        delay: Math.min(index * 0.03, 0.3),
                        duration: 0.25,
                        ease: [0.22, 1, 0.36, 1],
                      }}
                    >
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.98 }}
                        onClick={() => onSelectTrain(train)}
                        className={cn(
                          'flex w-full items-center gap-2.5 rounded-lg border px-3 py-2 text-left transition-colors',
                          train.isPlayer
                            ? 'border-sky-500/20 bg-sky-500/[0.05] hover:border-sky-500/40 hover:bg-sky-500/[0.09]'
                            : 'border-border bg-secondary/40 hover:bg-secondary',
                        )}
                      >
                        <span
                          className={cn(
                            'h-1.5 w-1.5 shrink-0 rounded-full',
                            train.isPlayer ? 'bg-sky-400' : 'bg-zinc-500',
                            moving && 'animate-pulse',
                          )}
                          style={
                            train.isPlayer
                              ? { boxShadow: '0 0 6px rgb(56 189 248 / 0.7)' }
                              : undefined
                          }
                        />
                        {train.isPlayer ? (
                          <User className="h-3 w-3 shrink-0 text-sky-400" />
                        ) : (
                          <Bot className="h-3 w-3 shrink-0 text-muted-foreground" />
                        )}
                        {lead && (
                          <span className="h-6 w-9 shrink-0 overflow-hidden rounded-md bg-black/30">
                            <VehicleArt vehicle={lead} className="h-full w-full object-cover" />
                          </span>
                        )}
                        <span className="tabular shrink-0 text-xs font-semibold">
                          {train.number}
                        </span>
                        <span className="min-w-0 flex-1 truncate text-[11px] text-muted-foreground">
                          {train.startStation} → {train.endStation}
                        </span>
                        {train.bearing !== null && (
                          <ArrowUp
                            className="h-3 w-3 shrink-0 text-muted-foreground"
                            style={{ transform: `rotate(${train.bearing}deg)` }}
                          />
                        )}
                        <span className="tabular w-11 shrink-0 text-right text-[11px] text-muted-foreground">
                          <AnimatePresence mode="popLayout" initial={false}>
                            <motion.span
                              key={train.velocity}
                              initial={{ opacity: 0, y: -4 }}
                              animate={{ opacity: 1, y: 0 }}
                              exit={{ opacity: 0, y: 4 }}
                              transition={{ duration: 0.18 }}
                              className="inline-block"
                            >
                              {train.velocity}
                            </motion.span>
                          </AnimatePresence>{' '}
                          km/h
                        </span>
                      </motion.button>
                    </motion.li>
                  );
                })}
              </ul>
            )}
          </motion.section>
        </div>
      </ScrollArea>
    </>
  );
}

function DifficultyBadge({
  level,
  label,
  tip,
}: {
  level: number;
  label: string;
  tip: string;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Badge variant="outline" className="gap-1">
          <Gauge className="h-3 w-3" />
          <span className="flex gap-0.5">
            {[1, 2, 3, 4, 5].map((step) => (
              <span
                key={step}
                className={cn(
                  'h-1 w-1 rounded-full',
                  step <= level ? 'bg-foreground/70' : 'bg-foreground/20',
                )}
              />
            ))}
          </span>
        </Badge>
      </TooltipTrigger>
      <TooltipContent>
        {label} {level}/5 — {tip}
      </TooltipContent>
    </Tooltip>
  );
}
