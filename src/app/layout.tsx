import type { Metadata, Viewport } from 'next';
import { GeistSans } from 'geist/font/sans';
import { GeistMono } from 'geist/font/mono';
import { I18nProvider } from '@/lib/i18n';
import { PresenceProvider } from '@/lib/presence';
import { ThemeProvider } from '@/lib/theme';
import { SITE_DESCRIPTION, SITE_KEYWORDS, SITE_NAME, SITE_URL } from '@/lib/site';
import './globals.css';

export const metadata: Metadata = {
  ...(SITE_URL ? { metadataBase: new URL(SITE_URL), alternates: { canonical: '/' } } : {}),
  title: {
    default: 'SimRail Map – Live Map of Trains, Dispatchers & Signals',
    template: '%s – SimRail Map',
  },
  description: SITE_DESCRIPTION,
  keywords: SITE_KEYWORDS,
  applicationName: SITE_NAME,
  category: 'games',
  robots: { index: true, follow: true },
  openGraph: {
    title: 'SimRail Map – Live Map',
    description: SITE_DESCRIPTION,
    siteName: SITE_NAME,
    type: 'website',
    images: [{ url: '/logo.png', alt: SITE_NAME }],
  },
  twitter: {
    card: 'summary',
    title: 'SimRail Map – Live Map',
    description: SITE_DESCRIPTION,
  },
};

/** Structured data, so search engines know this is a web app about SimRail. */
const JSON_LD = JSON.stringify({
  '@context': 'https://schema.org',
  '@type': 'WebApplication',
  name: SITE_NAME,
  alternateName: ['SimRail Map', 'Mapa SimRail'],
  ...(SITE_URL ? { url: SITE_URL } : {}),
  description: SITE_DESCRIPTION,
  applicationCategory: 'GameApplication',
  operatingSystem: 'Web',
  inLanguage: ['en', 'pl', 'de', 'cs', 'uk', 'fr', 'es', 'it', 'ru', 'zh'],
  keywords: SITE_KEYWORDS.join(', '),
  offers: { '@type': 'Offer', price: '0', priceCurrency: 'EUR' },
}).replace(/</g, '\\u003c');

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: dark)', color: '#0a1019' },
    { media: '(prefers-color-scheme: light)', color: '#ffffff' },
  ],
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
};

/**
 * Applied before paint so a stored light theme never flashes dark. Kept inline
 * and tiny — it runs ahead of hydration, where React state is not yet available.
 */
const THEME_BOOTSTRAP = `
(function () {
  try {
    var stored = localStorage.getItem('simrail-map:theme');
    var mode = stored === 'light' || stored === 'dark'
      ? stored
      : (window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark');
    var root = document.documentElement;
    root.classList.add(mode);
    root.style.colorScheme = mode;
    var accent = localStorage.getItem('simrail-map:accent');
    if (accent && /^#[0-9a-f]{6}$/i.test(accent)) {
      root.style.setProperty('--accent-color', accent);
    }
  } catch (e) {}
})();
`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${GeistSans.variable} ${GeistMono.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOTSTRAP }} />
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON_LD }} />
      </head>
      <body className="overflow-hidden">
        <ThemeProvider>
          <I18nProvider>
            <PresenceProvider>{children}</PresenceProvider>
          </I18nProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
