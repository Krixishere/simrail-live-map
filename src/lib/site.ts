/**
 * Public site facts shared by metadata, robots.txt and the sitemap.
 *
 * `NEXT_PUBLIC_SITE_URL` (e.g. `https://simrail-map.example.com`) is optional:
 * without it the pages still get titles, descriptions and keywords, but no
 * canonical URL or sitemap, since those must be absolute. It is read at build
 * time, so on Cloudflare Workers Builds set it as a build variable.
 */
export const SITE_NAME = 'SimRail Live Map';

export const SITE_URL: string | null = (() => {
  const raw = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (!raw) return null;
  try {
    return new URL(raw).origin;
  } catch {
    return null;
  }
})();

export const SITE_DESCRIPTION =
  'SimRail map: a live map of every train, driver, dispatcher and signal on SimRail servers. ' +
  'Mapa SimRail na żywo – pociągi, maszyniści, dyżurni ruchu i semafory w czasie rzeczywistym.';

/** What people type into a search engine to find this. */
export const SITE_KEYWORDS = [
  'simrail',
  'simrail map',
  'simrail live map',
  'map',
  'live map',
  'mapa simrail',
  'simrail mapa',
  'simrail mapa na żywo',
  'simrail trains',
  'simrail dispatcher',
  'simrail servers',
  'simrail timetable',
  'train simulator map',
  'mapa pociągów',
  'dyżurny ruchu',
];
