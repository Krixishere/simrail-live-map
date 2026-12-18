/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Baseline hardening headers. No X-Frame-Options/frame-ancestors on purpose:
  // the map is a reasonable thing to embed. The referrer policy keeps the
  // origin on tile requests — OpenStreetMap's tile policy requires it.
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
        ],
      },
    ];
  },
  images: {
    remotePatterns: [
      // Station thumbnails served by SimRail.
      { protocol: 'https', hostname: 'api1.aws.simrail.eu' },
      // Steam avatars.
      { protocol: 'https', hostname: 'avatars.steamstatic.com' },
      { protocol: 'https', hostname: 'avatars.akamai.steamstatic.com' },
      { protocol: 'https', hostname: 'steamcdn-a.akamaihd.net' },
    ],
  },
};

export default nextConfig;

// Makes `getCloudflareContext()` and bindings work in `next dev`.
// Guarded so a plain `next build` in CI without wrangler still succeeds.
if (process.env.NODE_ENV === 'development') {
  try {
    const { initOpenNextCloudflareForDev } = await import('@opennextjs/cloudflare');
    await initOpenNextCloudflareForDev();
  } catch {
    // @opennextjs/cloudflare not installed yet — plain Next dev still works.
  }
}
