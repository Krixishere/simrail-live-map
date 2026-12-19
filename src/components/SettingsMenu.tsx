'use client';

import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, Code2, Moon, Palette, Settings2, Sun } from 'lucide-react';

import { Separator } from '@/components/ui/primitives';
import { LanguagePicker } from '@/components/LanguagePicker';
import { useT } from '@/lib/i18n';
import {
  ACCENT_PRESETS,
  MAP_STYLES,
  useTheme,
  type MapStyleId,
  type ThemeMode,
} from '@/lib/theme';
import { cn } from '@/lib/utils';

/**
 * Appearance popover: UI theme, basemap style, accent colour and language.
 *
 * Deliberately a plain popover rather than a Sheet — it is a quick settings
 * flyout, and pushing the map aside for it would be disproportionate.
 */
export function SettingsMenu() {
  const t = useT();
  const [open, setOpen] = useState(false);
  const { mode, setMode, mapStyle, setMapStyle, accent, setAccent } = useTheme();

  const mapLabels: Record<MapStyleId, string> = {
    dark: t.settings.mapDark,
    light: t.settings.mapLight,
    voyager: t.settings.mapVoyager,
    terrain: t.settings.mapTerrain,
    satellite: t.settings.mapSatellite,
    openrailwaymap: t.settings.mapOpenRailwayMap,
    satelliteRailway: t.settings.mapSatelliteRailway,
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={t.settings.title}
        className={cn(
          'glass grid h-[38px] w-[38px] place-items-center rounded-xl transition-colors',
          open ? 'text-foreground' : 'text-muted-foreground hover:text-foreground',
        )}
      >
        <Settings2 className="h-4 w-4" />
      </button>

      <AnimatePresence>
        {open && (
          <>
            {/* Click-away catcher; sits under the panel but over the map. */}
            <div className="fixed inset-0 z-[1450]" onClick={() => setOpen(false)} />

            <motion.div
              initial={{ opacity: 0, y: -8, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.97 }}
              transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
              className="glass absolute right-0 top-[calc(100%+8px)] z-[1500] w-[17rem] rounded-xl p-3.5 shadow-2xl"
            >
              <Field label={t.settings.appearance}>
                <div className="grid grid-cols-2 gap-1.5">
                  <ModeButton
                    active={mode === 'light'}
                    onClick={() => setMode('light' satisfies ThemeMode)}
                    icon={<Sun className="h-3.5 w-3.5" />}
                    label={t.settings.light}
                  />
                  <ModeButton
                    active={mode === 'dark'}
                    onClick={() => setMode('dark' satisfies ThemeMode)}
                    icon={<Moon className="h-3.5 w-3.5" />}
                    label={t.settings.dark}
                  />
                </div>
              </Field>

              <Separator className="my-3" />

              <Field label={t.settings.mapStyle}>
                <div className="grid grid-cols-2 gap-1.5">
                  {(Object.keys(MAP_STYLES) as MapStyleId[]).map((id) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setMapStyle(id)}
                      className={cn(
                        'flex items-center gap-2 rounded-lg border px-2.5 py-2 text-xs transition-colors',
                        // The one long name gets the full row rather than an ellipsis.
                        id === 'satelliteRailway' && 'col-span-2',
                        mapStyle === id
                          ? 'border-ring/50 bg-white/[0.07] text-foreground'
                          : 'border-border text-muted-foreground hover:bg-white/[0.04]',
                      )}
                    >
                      <span
                        className="h-3.5 w-3.5 shrink-0 rounded border border-white/15"
                        style={{ background: MAP_STYLES[id].background }}
                      />
                      <span className="truncate">{mapLabels[id]}</span>
                    </button>
                  ))}
                </div>
              </Field>

              <Separator className="my-3" />

              <Field label={t.settings.accent}>
                <div className="flex items-center gap-1.5">
                  {ACCENT_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => setAccent(preset.hex)}
                      aria-label={preset.id}
                      className="grid h-7 w-7 place-items-center rounded-full border border-white/15 transition-transform hover:scale-110"
                      style={{ background: preset.hex }}
                    >
                      {accent.toLowerCase() === preset.hex.toLowerCase() && (
                        <Check className="h-3.5 w-3.5 text-black/70" />
                      )}
                    </button>
                  ))}

                  {/* Native colour input covers "custom colours" without a
                      bespoke picker to maintain. */}
                  <label
                    className="relative grid h-7 w-7 cursor-pointer place-items-center rounded-full border border-dashed border-white/25 text-muted-foreground transition-colors hover:text-foreground"
                    title={t.settings.accent}
                  >
                    <Palette className="h-3.5 w-3.5" />
                    <input
                      type="color"
                      value={accent}
                      onChange={(event) => setAccent(event.target.value)}
                      className="absolute inset-0 cursor-pointer opacity-0"
                    />
                  </label>
                </div>
              </Field>

              <Separator className="my-3" />

              <Field label={t.settings.language}>
                <LanguagePicker className="w-full" />
              </Field>

              <SourceCodeLink />

              <p className="mt-3 text-center text-[10px] text-muted-foreground/60">
                {t.settings.madeBy} <span className="font-medium text-muted-foreground">Krix</span>
              </p>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}

/**
 * AGPL-3.0 section 13 requires offering this exact version's source to anyone
 * using it over a network. `NEXT_PUBLIC_SOURCE_URL` is inlined at build time —
 * set it to your fork's repository URL before deploying. Renders nothing when
 * unset, so a misconfigured deployment is silent rather than showing a wrong
 * link, but it does mean deploying without setting it leaves the obligation
 * unmet.
 */
function SourceCodeLink() {
  const t = useT();
  const url = process.env.NEXT_PUBLIC_SOURCE_URL;
  if (!url) return null;

  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="flex items-center gap-1.5 rounded-lg border border-border px-2.5 py-2 text-xs text-muted-foreground transition-colors hover:bg-white/[0.04] hover:text-foreground"
    >
      <Code2 className="h-3.5 w-3.5" />
      {t.settings.sourceCode}
    </a>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
        {label}
      </span>
      {children}
    </div>
  );
}

function ModeButton({
  active,
  onClick,
  icon,
  label,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs transition-colors',
        active
          ? 'border-ring/50 bg-white/[0.07] text-foreground'
          : 'border-border text-muted-foreground hover:bg-white/[0.04]',
      )}
    >
      {icon}
      {label}
    </button>
  );
}
