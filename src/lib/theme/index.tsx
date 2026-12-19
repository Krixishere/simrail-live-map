'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

/**
 * Appearance state: UI theme, basemap style and accent colour.
 *
 * Map style is deliberately independent of the UI theme — a light basemap with
 * dark chrome is a legitimate choice for daytime use, and forcing them to match
 * would remove that.
 */

export type ThemeMode = 'dark' | 'light';
export type MapStyleId =
  | 'dark'
  | 'light'
  | 'voyager'
  | 'terrain'
  | 'satellite'
  | 'openrailwaymap'
  | 'satelliteRailway';

export interface MapStyle {
  id: MapStyleId;
  url: string;
  attribution: string;
  /** Applied to the tile pane so markers stay the brightest thing on screen. */
  filter: string;
  /** Backdrop shown before tiles load. */
  background: string;
  /** True when markers need dark outlines rather than light ones. */
  isLight: boolean;
  /**
   * A second tile layer drawn on top of `url`. OpenRailwayMap's own tiles are
   * rail infrastructure only, on a transparent background — their own site
   * composites them over a plain light base rather than serving a standalone
   * map, so this style does the same rather than pretending it's one tile set.
   */
  overlayUrl?: string;
  overlayAttribution?: string;
  /** Highest zoom the source has real tiles for; Leaflet upscales beyond it. */
  maxNativeZoom?: number;
}

/*
 * Basemap sources. CARTO's `basemaps.cartocdn.com` raster tiles (the previous
 * dark/light/Voyager sources) started answering keyless requests with an
 * "API KEY REQUIRED" watermark tile, so every style below now uses a source
 * that needs no key: Esri's Canvas basemaps (same server as the satellite
 * style), OpenStreetMap's own standard tiles, and OpenTopoMap.
 */
const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services';
const ESRI_CANVAS_ATTRIBUTION =
  'Tiles &copy; <a href="https://www.esri.com/">Esri</a> &mdash; Esri, HERE, Garmin, &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
const OSM_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

export const MAP_STYLES: Record<MapStyleId, MapStyle> = {
  dark: {
    id: 'dark',
    // Esri serves z/y/x, not z/x/y. The Canvas base has no labels of its own;
    // the matching reference layer adds place names on top.
    url: `${ESRI}/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}`,
    attribution: ESRI_CANVAS_ATTRIBUTION,
    overlayUrl: `${ESRI}/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}`,
    filter: 'brightness(0.9) saturate(0.75)',
    background: '#0a0a0a',
    isLight: false,
    maxNativeZoom: 16,
  },
  light: {
    id: 'light',
    url: `${ESRI}/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}`,
    attribution: ESRI_CANVAS_ATTRIBUTION,
    overlayUrl: `${ESRI}/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}`,
    filter: 'saturate(0.9)',
    background: '#f5f5f5',
    isLight: true,
    maxNativeZoom: 16,
  },
  voyager: {
    // Id kept so a saved preference still resolves; now the standard OSM
    // street map (the closest keyless match to CARTO Voyager's colourful style).
    id: 'voyager',
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: OSM_ATTRIBUTION,
    filter: 'saturate(0.85)',
    background: '#eae5de',
    isLight: true,
  },
  terrain: {
    id: 'terrain',
    url: 'https://tile.opentopomap.org/{z}/{x}/{y}.png',
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://opentopomap.org">OpenTopoMap</a> (CC-BY-SA)',
    filter: 'saturate(0.85)',
    background: '#e8e3d8',
    isLight: true,
    maxNativeZoom: 17,
  },
  satellite: {
    id: 'satellite',
    // Esri's free World Imagery — the standard no-API-key satellite basemap
    // for Leaflet. Note the tile path order: Esri serves z/y/x, not z/x/y.
    url: `${ESRI}/World_Imagery/MapServer/tile/{z}/{y}/{x}`,
    attribution:
      '&copy; <a href="https://www.esri.com/">Esri</a>, Maxar, Earthstar Geographics, and the GIS community',
    filter: 'brightness(0.9)',
    background: '#0a0a0a',
    isLight: false,
  },
  openrailwaymap: {
    id: 'openrailwaymap',
    // A plain light base, as openrailwaymap.org itself composites its overlay
    // onto — labels come from the overlay, so the label-free Canvas base suits.
    url: `${ESRI}/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}`,
    attribution: ESRI_CANVAS_ATTRIBUTION,
    overlayUrl: 'https://{s}.tiles.openrailwaymap.org/standard/{z}/{x}/{y}.png',
    overlayAttribution: '&copy; <a href="https://www.openrailwaymap.org/">OpenRailwayMap</a>',
    filter: 'saturate(0.9)',
    background: '#f5f5f5',
    isLight: true,
    maxNativeZoom: 16,
  },
  satelliteRailway: {
    id: 'satelliteRailway',
    // OpenRailwayMap's tracks, stations and line numbers over aerial imagery.
    url: `${ESRI}/World_Imagery/MapServer/tile/{z}/{y}/{x}`,
    attribution:
      '&copy; <a href="https://www.esri.com/">Esri</a>, Maxar, Earthstar Geographics, and the GIS community',
    overlayUrl: 'https://{s}.tiles.openrailwaymap.org/standard/{z}/{x}/{y}.png',
    overlayAttribution: '&copy; <a href="https://www.openrailwaymap.org/">OpenRailwayMap</a>',
    filter: 'brightness(0.9)',
    background: '#0a0a0a',
    isLight: false,
  },
};

/** Accent presets, plus any custom hex the user picks. */
export const ACCENT_PRESETS = [
  { id: 'sky', hex: '#38bdf8' },
  { id: 'emerald', hex: '#34d399' },
  { id: 'violet', hex: '#a78bfa' },
  { id: 'amber', hex: '#fbbf24' },
  { id: 'rose', hex: '#fb7185' },
  { id: 'cyan', hex: '#22d3ee' },
] as const;

export const DEFAULT_ACCENT = ACCENT_PRESETS[0].hex;

interface ThemeValue {
  mode: ThemeMode;
  mapStyle: MapStyleId;
  accent: string;
  setMode: (mode: ThemeMode) => void;
  setMapStyle: (style: MapStyleId) => void;
  setAccent: (hex: string) => void;
}

const ThemeContext = createContext<ThemeValue | null>(null);

const KEYS = {
  mode: 'simrail-map:theme',
  map: 'simrail-map:mapstyle',
  accent: 'simrail-map:accent',
} as const;

const HEX_PATTERN = /^#[0-9a-f]{6}$/i;

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [mode, setModeState] = useState<ThemeMode>('dark');
  const [mapStyle, setMapStyleState] = useState<MapStyleId>('openrailwaymap');
  const [accent, setAccentState] = useState<string>(DEFAULT_ACCENT);

  // Read persisted preferences after mount — see the note in I18nProvider.
  useEffect(() => {
    const storedMode = window.localStorage.getItem(KEYS.mode);
    const storedMap = window.localStorage.getItem(KEYS.map);
    const storedAccent = window.localStorage.getItem(KEYS.accent);

    const resolvedMode: ThemeMode =
      storedMode === 'light' || storedMode === 'dark'
        ? storedMode
        : window.matchMedia('(prefers-color-scheme: light)').matches
          ? 'light'
          : 'dark';

    // Reading browser-only storage after hydration is the point of this effect.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setModeState(resolvedMode);

    if (storedMap && storedMap in MAP_STYLES) {
      setMapStyleState(storedMap as MapStyleId);
    }
    // else: keep the `openrailwaymap` default from useState above — it reads
    // fine in both UI themes since it's a light basemap with a bold overlay,
    // so there's no need to branch on `resolvedMode` here.

    if (storedAccent && HEX_PATTERN.test(storedAccent)) setAccentState(storedAccent);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', mode === 'dark');
    root.classList.toggle('light', mode === 'light');
    root.style.colorScheme = mode;
  }, [mode]);

  useEffect(() => {
    document.documentElement.style.setProperty('--accent-color', accent);
  }, [accent]);

  const setMode = useCallback((next: ThemeMode) => {
    setModeState(next);
    window.localStorage.setItem(KEYS.mode, next);
  }, []);

  const setMapStyle = useCallback((next: MapStyleId) => {
    setMapStyleState(next);
    window.localStorage.setItem(KEYS.map, next);
  }, []);

  const setAccent = useCallback((hex: string) => {
    if (!HEX_PATTERN.test(hex)) return;
    setAccentState(hex);
    window.localStorage.setItem(KEYS.accent, hex);
  }, []);

  const value = useMemo<ThemeValue>(
    () => ({ mode, mapStyle, accent, setMode, setMapStyle, setAccent }),
    [mode, mapStyle, accent, setMode, setMapStyle, setAccent],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeValue {
  const context = useContext(ThemeContext);
  if (!context) throw new Error('useTheme must be used inside <ThemeProvider>');
  return context;
}
