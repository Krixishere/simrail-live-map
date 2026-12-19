'use client';

import { motion } from 'framer-motion';
import { Check, Code2, Moon, Palette, Settings2, Sun } from 'lucide-react';

import { HeaderPopover, PopoverSection } from '@/components/ui/header-popover';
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
 * One real map tile per style, all of the same spot — the tracks around
 * Warszawa Zachodnia at zoom 13 — so the previews compare like for like.
 */
const PREVIEW_TILE = { z: 13, x: 4573, y: 2697 };

/** A tile server that refuses leaves the style's own background colour. */
function hideBrokenImage(event: React.SyntheticEvent<HTMLImageElement>) {
  event.currentTarget.style.visibility = 'hidden';
}

function tileUrl(template: string): string {
  const { z, x, y } = PREVIEW_TILE;
  return template
    .replace('{s}', 'a')
    .replace('{z}', String(z))
    .replace('{x}', String(x))
    .replace('{y}', String(y));
}

/**
 * Appearance panel: UI theme, basemap style, accent colour and language.
 *
 * A panel under the header rather than a Sheet — it is a quick settings
 * flyout, and pushing the map aside for it would be disproportionate.
 */
export function SettingsMenu() {
  const t = useT();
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

  const isPreset = ACCENT_PRESETS.some((preset) => preset.hex.toLowerCase() === accent.toLowerCase());

  return (
    <HeaderPopover
      title={t.settings.title}
      width="sm:w-[21rem]"
      triggerClassName="w-[38px] justify-center px-0"
      trigger={() => <Settings2 className="h-4 w-4" />}
    >
      {() => (
        <div className="flex flex-col gap-4">
          <PopoverSection label={t.settings.appearance}>
            <div className="relative grid grid-cols-2 rounded-xl bg-secondary/70 p-1" role="radiogroup">
              {(
                [
                  { id: 'light', icon: <Sun className="h-3.5 w-3.5" />, label: t.settings.light },
                  { id: 'dark', icon: <Moon className="h-3.5 w-3.5" />, label: t.settings.dark },
                ] as const
              ).map((option) => {
                const active = mode === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => setMode(option.id satisfies ThemeMode)}
                    className={cn(
                      'relative flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      active ? 'text-foreground' : 'text-muted-foreground hover:text-foreground',
                    )}
                  >
                    {active && (
                      <motion.span
                        layoutId="settings-mode-thumb"
                        className="absolute inset-0 rounded-lg bg-background shadow-sm ring-1 ring-border"
                        transition={{ type: 'spring', stiffness: 500, damping: 38 }}
                      />
                    )}
                    <span className="relative flex items-center gap-1.5">
                      {option.icon}
                      {option.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </PopoverSection>

          <PopoverSection label={t.settings.mapStyle} aside={mapLabels[mapStyle]}>
            <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label={t.settings.mapStyle}>
              {(Object.keys(MAP_STYLES) as MapStyleId[]).map((id) => {
                const style = MAP_STYLES[id];
                const active = mapStyle === id;
                return (
                  <button
                    key={id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => setMapStyle(id)}
                    title={mapLabels[id]}
                    className="group flex flex-col gap-1 text-left focus-visible:outline-none"
                  >
                    <span
                      className={cn(
                        'relative block aspect-[4/3] w-full overflow-hidden rounded-lg ring-1 transition-all',
                        active
                          ? 'ring-2 ring-board ring-offset-2 ring-offset-background'
                          : 'ring-border group-hover:ring-foreground/30 group-focus-visible:ring-2 group-focus-visible:ring-ring',
                      )}
                      style={{ background: style.background }}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={tileUrl(style.url)}
                        alt=""
                        loading="lazy"
                        decoding="async"
                        draggable={false}
                        onError={hideBrokenImage}
                        className="absolute inset-0 h-full w-full object-cover"
                        style={{ filter: style.filter }}
                      />
                      {style.overlayUrl && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={tileUrl(style.overlayUrl)}
                          alt=""
                          loading="lazy"
                          decoding="async"
                          draggable={false}
                        onError={hideBrokenImage}
                          className="absolute inset-0 h-full w-full object-cover"
                        />
                      )}
                      {active && (
                        <span className="absolute right-1 top-1 grid h-4 w-4 place-items-center rounded-full bg-board text-board-ink shadow">
                          <Check className="h-3 w-3" strokeWidth={3} />
                        </span>
                      )}
                    </span>
                    <span
                      className={cn(
                        'line-clamp-2 text-[10.5px] leading-tight',
                        active ? 'font-semibold text-foreground' : 'text-muted-foreground group-hover:text-foreground',
                      )}
                    >
                      {mapLabels[id]}
                    </span>
                  </button>
                );
              })}
            </div>
          </PopoverSection>

          <PopoverSection label={t.settings.accent}>
            <div className="flex items-center gap-2">
              {ACCENT_PRESETS.map((preset) => {
                const active = accent.toLowerCase() === preset.hex.toLowerCase();
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setAccent(preset.hex)}
                    aria-label={preset.id}
                    aria-pressed={active}
                    className={cn(
                      'grid h-7 w-7 place-items-center rounded-full transition-transform hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      active && 'ring-2 ring-foreground/70 ring-offset-2 ring-offset-background',
                    )}
                    style={{ background: preset.hex }}
                  >
                    {active && <Check className="h-3.5 w-3.5 text-black/70" strokeWidth={3} />}
                  </button>
                );
              })}

              {/* Native colour input covers "custom colours" without a
                  bespoke picker to maintain. */}
              <label
                className={cn(
                  'relative grid h-7 w-7 cursor-pointer place-items-center rounded-full border border-dashed border-foreground/30 text-muted-foreground transition-colors hover:text-foreground',
                  !isPreset && 'border-solid ring-2 ring-foreground/70 ring-offset-2 ring-offset-background',
                )}
                style={isPreset ? undefined : { background: accent }}
                title={t.settings.accent}
              >
                <Palette className={cn('h-3.5 w-3.5', !isPreset && 'text-black/70')} />
                <input
                  type="color"
                  value={accent}
                  onChange={(event) => setAccent(event.target.value)}
                  className="absolute inset-0 cursor-pointer opacity-0"
                />
              </label>
            </div>
          </PopoverSection>

          <PopoverSection label={t.settings.language}>
            <LanguagePicker className="w-full" />
          </PopoverSection>

          <div className="flex items-center gap-2 border-t border-border pt-3 text-[11px] text-muted-foreground">
            <span>
              {t.settings.madeBy} <span className="font-semibold text-foreground/80">Krix</span>
            </span>
            <SourceCodeLink />
          </div>
        </div>
      )}
    </HeaderPopover>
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
      className="ml-auto flex items-center gap-1.5 rounded-md px-1.5 py-1 transition-colors hover:bg-foreground/[0.06] hover:text-foreground"
    >
      <Code2 className="h-3.5 w-3.5" />
      {t.settings.sourceCode}
    </a>
  );
}
