import Script from 'next/script';
import type { Metadata, Viewport } from 'next';
import './globals.css';
import { Inter, JetBrains_Mono } from 'next/font/google';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { AudioProvider, AudioPlayerBar } from '@/components/AudioPlayer';
import { ThemeProvider } from '@/components/ThemeProvider';
import ThemeFavicon from '@/components/ThemeFavicon';
import { PWAInstallPrompt } from '@/components/PWAInstallPrompt';
import { MiniClass } from '@/components/MiniClass';
import { PlayTestBanner } from '@/components/PlayTestBanner';
import { TesterSurvey } from '@/components/TesterSurvey';
import { ErrorMonitor } from '@/components/ErrorMonitor';
import { ReadingReminderProvider } from '@/components/ReadingReminderProvider';
import { AuthProvider } from '@/components/AuthProvider';
import { IncomingCall } from '@/components/chat/IncomingCall';
import { CallHost } from '@/components/chat/CallHost';
import { BackButton } from '@/components/BackButton';
import { PublicOnly, NotInChat } from '@/components/PublicChrome';
import { themeBootstrapScript } from '@/lib/themes';
import { preferencesBootstrapScript } from '@/lib/preferences';
import { websiteSchema, organizationSchema } from '@/lib/schema';
import { CATALOGUE } from '@/lib/catalogueStats';
import { ADSENSE_CLIENT } from '@/lib/adsense';

export const metadata: Metadata = {
  title: {
    default: `ANYFREEBOOK — ${CATALOGUE.liveBooksShort} Free Books & Live Open-Access Results`,
    template: '%s | ANYFREEBOOK',
  },
  description: `A free book aggregator. ${CATALOGUE.liveBooks} free books and papers from ${CATALOGUE.fields} fields, searched live across ${CATALOGUE.sources} open-access sources. Download PDF, EPUB, and more — verified free and legal.`,
  keywords: ['free books', 'free textbooks', 'free ebooks', 'free audiobooks', 'free PDF books', 'download free books', 'open access books', 'free college textbooks'],
  authors: [{ name: 'ANYFREEBOOK' }],
  creator: 'ANYFREEBOOK',
  metadataBase: new URL('https://anyfreebook.com'),
  openGraph: {
    type: 'website',
    locale: 'en_US',
    url: 'https://anyfreebook.com',
    siteName: 'ANYFREEBOOK',
    title: `ANYFREEBOOK — ${CATALOGUE.liveBooksShort} Free Books & Live Open-Access Results`,
    description: `A free book aggregator. Download free books across ${CATALOGUE.categories} categories.`,
    images: [{ url: '/api/og', width: 1200, height: 630, alt: 'ANYFREEBOOK — Free Books for Every Profession' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: `ANYFREEBOOK — ${CATALOGUE.liveBooksShort} Free Books`,
    description: "A free book aggregator.",
    images: ['/api/og'],
    creator: '@anyfreebook',
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-video-preview': -1,
      'max-image-preview': 'large',
      'max-snippet': -1,
    },
  },
  alternates: {
    types: { 'application/rss+xml': 'https://anyfreebook.com/feed.xml' },
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

// Self-hosted at build time. A Google Fonts <link> in the head was rewritten by Cloudflare Fonts into a <style>,
// so the head no longer matched what React rendered and every page re-rendered from scratch (React error 418).
const inter = Inter({ subsets: ['latin'], display: 'swap', variable: '--font-inter' });
const mono = JetBrains_Mono({ subsets: ['latin'], display: 'swap', variable: '--font-mono' });

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const schemas = [websiteSchema(), organizationSchema()];

  return (
    <html lang="en" className={`scroll-smooth ${inter.variable} ${mono.variable}`} suppressHydrationWarning>
      <head>
        <link rel="manifest" href="/manifest.json" />
        <meta name="theme-color" content="#050F26" />
        <link rel="icon" href="/favicon.ico" sizes="any" />
        <link rel="apple-touch-icon" href="/apple-touch-icon.png" sizes="180x180" />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="default" />
        <meta name="apple-mobile-web-app-title" content="ANYFREEBOOK" />
        <meta name="google-adsense-account" content={ADSENSE_CLIENT} />
        {/* adverts load after the page is ready, so they never hold up reading */}
        <Script
          id="adsense"
          strategy="lazyOnload"
          src={`https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${ADSENSE_CLIENT}`}
          crossOrigin="anonymous"
        />
        {schemas.map((schema, i) => (
          <script
            key={`schema-${i}`}
            type="application/ld+json"
            dangerouslySetInnerHTML={{ __html: JSON.stringify(schema) }}
          />
        ))}
        {/* open the connection to the database early, so the first data arrives sooner */}
        <link rel="preconnect" href={process.env.NEXT_PUBLIC_SUPABASE_URL} crossOrigin="anonymous" />
      </head>
      <body className="min-h-screen flex flex-col antialiased">
        {/* Applies the saved theme before the first paint. Without it the page
            paints with the light :root defaults and then repaints dark once
            ThemeProvider hydrates — a white flash on every load. */}
        <script dangerouslySetInnerHTML={{ __html: themeBootstrapScript() }} />
        {/* Applies the saved appearance preferences (font size, animations) before
            the first paint, so the page never renders at the wrong size and jumps. */}
        <script dangerouslySetInnerHTML={{ __html: preferencesBootstrapScript() }} />
        <AuthProvider>
          <ThemeProvider>
            <ThemeFavicon />
            <AudioProvider>
            <CallHost>
              <Navbar />
              <main className="flex-1">
                <PublicOnly><BackButton /></PublicOnly>
                {children}
              </main>
              <MiniClass />
              <PublicOnly><AudioPlayerBar /></PublicOnly>
              <PublicOnly><PWAInstallPrompt /></PublicOnly>
              <PublicOnly><PlayTestBanner /></PublicOnly>
              <TesterSurvey />
              <ErrorMonitor />
              <PublicOnly><IncomingCall /></PublicOnly>
              <PublicOnly><ReadingReminderProvider /></PublicOnly>
              <PublicOnly><NotInChat><Footer /></NotInChat></PublicOnly>
            </CallHost>
            </AudioProvider>
          </ThemeProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
