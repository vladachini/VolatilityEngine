'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cx } from '@/components/ui';

const LINKS = [
  { href: '/', label: 'Dashboard' },
  { href: '/scanner', label: 'Scanner' },
  { href: '/backtest', label: 'Backtest' },
  { href: '/monte-carlo', label: 'Monte Carlo' },
];

export function NavBar() {
  const pathname = usePathname();

  return (
    <header className="sticky top-0 z-40 border-b border-panel-border bg-bg/85 backdrop-blur">
      <div className="mx-auto flex w-full max-w-[1400px] flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3 sm:px-6">
        <Link href="/" className="focusable flex items-baseline gap-2">
          <span className="text-sm font-bold tracking-tight text-ink">Volatility Engine</span>
          <span className="hidden text-[0.7rem] text-muted sm:inline">Earnings IV crush</span>
        </Link>

        <nav aria-label="Primary" className="flex flex-1 flex-wrap gap-1">
          {LINKS.map((link) => {
            const active = pathname === link.href;
            return (
              <Link
                key={link.href}
                href={link.href}
                aria-current={active ? 'page' : undefined}
                className={cx(
                  'focusable rounded-lg px-3 py-1.5 text-sm transition-colors',
                  active ? 'bg-panel text-ink' : 'text-muted hover:text-ink',
                )}
              >
                {link.label}
              </Link>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
