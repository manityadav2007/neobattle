'use client';

import { useEffect, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { useIsApp } from '@/hooks/useIsApp';

// Only /arena renders the fixed top <Navbar /> (h-16); other routes don't render Navbar,
// so they shouldn't reserve a phantom 64px top gap.
const ARENA_MAIN_CLASS =
  'min-h-screen pt-16 md:pl-20 pb-20 md:pb-0 max-w-full overflow-x-hidden';
const INNER_MAIN_CLASS =
  'min-h-screen pt-2 pb-16 md:pb-8 max-w-full overflow-x-hidden';

export default function AppMain({ children }: { children: ReactNode }) {
  const isApp = useIsApp();
  const pathname = usePathname();
  const isAppHome = isApp && (pathname === '/' || pathname === '/arena');
  const hasNavbar = pathname === '/arena' || pathname === '/arena/';

  useEffect(() => {
    const root = document.documentElement;

    if (isApp) {
      root.classList.add('app-mode');
      root.classList.toggle('app-home', isAppHome);
      return;
    }

    if (pathname !== '/') {
      root.classList.remove('app-home');
    }
  }, [isApp, isAppHome, pathname]);

  if (pathname === '/') {
    return (
      <main data-app-main="true" data-no-navbar="true" className="min-h-screen w-full overflow-x-hidden">
        {children}
      </main>
    );
  }

  return (
    <main
      data-app-main="true"
      data-has-navbar={hasNavbar ? 'true' : undefined}
      data-no-navbar={hasNavbar ? undefined : 'true'}
      className={hasNavbar ? ARENA_MAIN_CLASS : INNER_MAIN_CLASS}
    >
      {children}
    </main>
  );
}
