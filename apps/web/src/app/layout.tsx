import { DISCLAIMER } from '@volatility/core';
import type { Metadata, Viewport } from 'next';
import { NavBar } from '@/components/NavBar';
import './globals.css';

export const metadata: Metadata = {
  title: 'Volatility Engine — Earnings IV Crush',
  description:
    'Detect, structure, and size earnings-based Long Calendar Spread options trades by capitalizing on implied-volatility crush.',
};

export const viewport: Viewport = {
  themeColor: '#0b0f17',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-elevated focus:px-4 focus:py-2 focus:text-ink"
        >
          Skip to content
        </a>
        <NavBar />
        <main id="main" className="mx-auto w-full max-w-[1400px] px-4 pb-20 pt-6 sm:px-6">
          {children}
        </main>
        <footer className="border-t border-panel-border px-4 py-6 text-center text-xs text-muted sm:px-6">
          Volatility Engine · {DISCLAIMER}
        </footer>
      </body>
    </html>
  );
}
