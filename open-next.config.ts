import { defineCloudflareConfig } from '@opennextjs/cloudflare';

/**
 * Adapter config for deploying this Next.js app to Cloudflare.
 *
 * No incremental cache is configured: every route here is either static or
 * `force-dynamic`, and the freshness that matters lives in the edge cache
 * headers set by the proxy route handler.
 */
const config = {
  ...defineCloudflareConfig({}),
  // `npm run build` is the OpenNext build itself (so Cloudflare Workers
  // Builds' default build command produces `.open-next/worker.js` for the
  // deploy step). OpenNext would otherwise call `npm run build` back for the
  // inner Next.js build and recurse — point it at plain `next build` instead.
  buildCommand: 'npm run build:next',
};

export default config;
