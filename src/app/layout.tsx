import type { Metadata, Viewport } from 'next';
import { GeistSans } from 'geist/font/sans';
import { GeistMono } from 'geist/font/mono';
import { I18nProvider } from '@/lib/i18n';
import { ThemeProvider } from '@/lib/theme';
import './globals.css';

export const metadata: Metadata = {
  title: 'SimRail Live Map',
  description:
    'Real-time map, timetables and signal tracking for SimRail — The Railway Simulator.',
  applicationName: 'SimRail Live Map',
  openGraph: {
    title: 'SimRail Live Map',
    description: 'Track every train, dispatcher and signal across SimRail servers in real time.',
    type: 'website',
  },
};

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
      </head>
      <body className="overflow-hidden">
        <ThemeProvider>
          <I18nProvider>{children}</I18nProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
