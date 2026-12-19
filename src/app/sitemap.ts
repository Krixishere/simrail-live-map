import type { MetadataRoute } from 'next';

import { SITE_URL } from '@/lib/site';

/** Only the landing page: server and train pages are live, short-lived views. */
export default function sitemap(): MetadataRoute.Sitemap {
  if (!SITE_URL) return [];
  return [{ url: `${SITE_URL}/`, changeFrequency: 'always', priority: 1 }];
}
