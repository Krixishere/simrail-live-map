import L from 'leaflet';
import type { Station } from '@/lib/simrail/types';
import { hashHue } from '@/lib/utils';

/**
 * Marker factories.
 *
 * Leaflet markers are plain DOM, not React, so these build HTML strings. Every
 * value that originates from the API is escaped before interpolation — train
 * and station names are user-influenced content.
 */

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Only allow avatar URLs we expect, so a hostile value can't inject a scheme. */
export function safeImageUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:') return null;
    if (!parsed.hostname.endsWith('steamstatic.com') && !parsed.hostname.endsWith('akamaihd.net')) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

/* -------------------------------------------------------------------------- */
/*  Trains                                                                    */
/* -------------------------------------------------------------------------- */

/**
 * Deterministic bot face.
 *
 * Bots have no profile to show, so each one gets a stable generated avatar
 * derived from its train number — same train, same face, every session.
 */
export function botAvatarSvg(seed: string): string {
  const hue = hashHue(seed);
  const eye = `hsl(${hue}, 85%, 72%)`;
  const shell = `hsl(${hue}, 30%, 26%)`;
  const shellLight = `hsl(${hue}, 32%, 36%)`;

  return `
    <svg viewBox="0 0 32 32" width="100%" height="100%" aria-hidden="true">
      <rect width="32" height="32" rx="16" fill="${shell}"/>
      <rect x="6" y="9" width="20" height="16" rx="6" fill="${shellLight}"/>
      <circle cx="12" cy="16" r="2.6" fill="${eye}"/>
      <circle cx="20" cy="16" r="2.6" fill="${eye}"/>
      <rect x="12.5" y="20.5" width="7" height="1.8" rx="0.9" fill="${eye}" opacity="0.55"/>
      <path d="M16 5.5 V9" stroke="${shellLight}" stroke-width="1.6" stroke-linecap="round"/>
      <circle cx="16" cy="4.6" r="1.5" fill="${eye}"/>
    </svg>
  `;
}

/* Train markers are built and updated in place by `TrainsLayer.tsx`. */

/* -------------------------------------------------------------------------- */
/*  Stations                                                                  */
/* -------------------------------------------------------------------------- */

export interface StationIconOptions {
  isSelected: boolean;
  avatarUrl?: string | null;
  lightBasemap: boolean;
}

/**
 * Station icons are rebuilt every poll purely because `stations` gets a new
 * array reference (see `normalizeStation`) — the fields that actually change
 * the rendered HTML (dispatcher assignment, selection, avatar) move far less
 * often than that. Caching by those fields avoids rebuilding + swapping the
 * marker's DOM node for ~60 stations every ~20s when nothing visible changed.
 * Bounded by construction: a handful of states per station, not per poll.
 */
const stationIconCache = new Map<string, L.DivIcon>();

export function createStationIconCached(station: Station, options: StationIconOptions): L.DivIcon {
  const key = `${station.id}|${station.isPlayerDispatched}|${station.prefix}|${station.name}|${options.isSelected}|${options.avatarUrl ?? ''}|${options.lightBasemap}`;
  const cached = stationIconCache.get(key);
  if (cached) return cached;
  const icon = createStationIcon(station, options);
  stationIconCache.set(key, icon);
  return icon;
}

export function createStationIcon(station: Station, options: StationIconOptions): L.DivIcon {
  const isPlayer = station.isPlayerDispatched;
  // Bigger than trains now — stations are the fixed, load-bearing points on the
  // network, so they should read as more prominent than the many small trains.
  const size = isPlayer ? 32 : 24;
  const avatar = safeImageUrl(options.avatarUrl);

  // A staffed box shows the dispatcher's face; an AI box stays a quiet glyph,
  // so the human/bot split survives a glance at low zoom.
  const inner = isPlayer
    ? avatar
      ? `<img src="${escapeHtml(avatar)}" alt="" loading="lazy" decoding="async" />`
      : `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
           <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>
         </svg>`
    : `<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
         <rect x="6" y="6" width="12" height="12" rx="1.5"/><path d="M9 2v3M15 2v3M9 19v3M15 19v3M2 9h3M2 15h3M19 9h3M19 15h3"/>
       </svg>`;

  return L.divIcon({
    html: `
      <div class="srm-station ${isPlayer ? 'is-player' : 'is-bot'} ${options.isSelected ? 'is-selected' : ''} ${options.lightBasemap ? 'on-light' : ''}"
           style="--size:${size}px">
        ${isPlayer ? '<span class="srm-station__pulse"></span>' : ''}
        <span class="srm-station__body">${inner}</span>
        <span class="srm-station__label">${escapeHtml(station.prefix || station.name)}</span>
      </div>
    `,
    className: 'srm-marker',
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
}

/**
 * A stop with no controllable signal box — from the static network list, not
 * the live API (which never reports these). Deliberately the quietest marker
 * on the map: it exists for context, not for interaction.
 */
const staticIconCache = new Map<string, L.DivIcon>();

/** Static markers are identical per basemap brightness — build each once. */
function cachedStatic(key: string, build: () => L.DivIcon): L.DivIcon {
  let icon = staticIconCache.get(key);
  if (!icon) {
    icon = build();
    staticIconCache.set(key, icon);
  }
  return icon;
}

export function createNonPlayableStationIcon(lightBasemap: boolean): L.DivIcon {
  return cachedStatic(`np|${lightBasemap}`, () => buildNonPlayableStationIcon(lightBasemap));
}

function buildNonPlayableStationIcon(lightBasemap: boolean): L.DivIcon {
  const size = 10;
  return L.divIcon({
    html: `<div class="srm-station-static ${lightBasemap ? 'on-light' : ''}" style="--size:${size}px"></div>`,
    className: 'srm-marker',
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
}

/** A signal box physically staffed from a different, live dispatch post. */
export function createRemoteStationIcon(lightBasemap: boolean): L.DivIcon {
  return cachedStatic(`remote|${lightBasemap}`, () => buildRemoteStationIcon(lightBasemap));
}

function buildRemoteStationIcon(lightBasemap: boolean): L.DivIcon {
  const size = 15;
  return L.divIcon({
    html: `
      <div class="srm-station-remote ${lightBasemap ? 'on-light' : ''}" style="--size:${size}px">
        <svg viewBox="0 0 24 24" width="8.5" height="8.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
          <path d="M4 9a8 8 0 0 1 16 0"/><path d="M7.5 12a4.5 4.5 0 0 1 9 0"/><circle cx="12" cy="17" r="1.6" fill="currentColor" stroke="none"/>
        </svg>
      </div>
    `,
    className: 'srm-marker',
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
}
