import type { Metadata } from 'next';

import { MapView } from '@/components/MapView';
import { SERVER_CODE_PATTERN } from '@/lib/simrail/endpoints';
import { SITE_URL } from '@/lib/site';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ server: string }>;
}): Promise<Metadata> {
  const { server } = await params;
  if (!SERVER_CODE_PATTERN.test(server)) return { robots: { index: false } };
  const code = server.toUpperCase();
  return {
    title: `${code} live map`,
    description: `Live SimRail map of server ${code}: trains, drivers, dispatchers and signals in real time. Mapa SimRail ${code} na żywo.`,
    ...(SITE_URL ? { alternates: { canonical: `/${server.toLowerCase()}` } } : {}),
  };
}

/**
 * Deep link into a specific server, e.g. `/pl3` — skips the picker entirely.
 * `MapView` re-validates the segment against the live server list itself
 * (a stale bookmark or typo falls back to the picker rather than a blank map).
 */
export default async function ServerPage({
  params,
}: {
  params: Promise<{ server: string }>;
}) {
  const { server } = await params;
  return <MapView initialServer={server} />;
}
