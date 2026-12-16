import type { Metadata, Viewport } from 'next';
import { AppShell } from '@/components/AppShell';
import { PwaRegister } from '@/components/PwaRegister';
import './globals.css';

const APP_URL = (
  process.env.APP_URL?.trim() || 'https://www.liftshare-sa.co.za'
).replace(/\/+$/, '');

export const metadata: Metadata = {
  metadataBase: new URL(APP_URL),
  title: 'LiftShare SA — South Africa Ride & Fuel Cost-Sharing',
  description:
    'Share fuel costs and travel between towns and cities across South Africa. Connect directly with drivers and passengers in-app.',
  keywords: [
    'LiftShare SA',
    'lift share South Africa',
    'carpool South Africa',
    'split fuel costs',
    'rideshare SA',
    'intercity lifts South Africa',
  ],
  openGraph: {
    title: 'LiftShare SA — South Africa Ride & Fuel Cost-Sharing',
    description:
      'Find or offer inter-town lifts across South Africa and share petrol costs directly with fellow travellers.',
    url: APP_URL,
    siteName: 'LiftShare SA',
    locale: 'en_ZA',
    type: 'website',
  },
  twitter: {
    card: 'summary',
    title: 'LiftShare SA — South Africa Ride & Fuel Cost-Sharing',
    description:
      'Find or offer inter-town lifts across South Africa and share petrol costs directly.',
  },
  manifest: '/manifest.webmanifest',
  icons: {
    icon: [
      { url: '/favicon.ico', sizes: 'any' },
      { url: '/icons/icon-192.svg', type: 'image/svg+xml' },
    ],
    shortcut: '/favicon.ico',
    apple: '/icons/apple-touch-icon.png',
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'LiftShare SA',
  },
};

export const viewport: Viewport = {
  themeColor: '#0F5132',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>
        <PwaRegister />
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
