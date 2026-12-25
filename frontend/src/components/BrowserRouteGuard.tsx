'use client';

import { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';

const MAIN_BROWSER_HOSTS = new Set(['neobattle.live', 'www.neobattle.live']);

const ALLOWED_BROWSER_EXACT = new Set([
  '/',
  '/download',
  '/privacy',
  '/terms',
  '/contact',
  '/fair-play',
]);

const ALLOWED_BROWSER_PREFIXES = ['/admin', '/download/', '/downloads/'];

function isNativeOrStandaloneApp(): boolean {
  if (typeof window === 'undefined') return false;

  try {
    const cap = (window as any).Capacitor;
    if (cap?.isNativePlatform?.() || typeof cap !== 'undefined') return true;

    const ua = window.navigator?.userAgent || '';
    if (ua.includes('NeoBattleApp') || ua.includes('Capacitor')) return true;

    const iosStandalone =
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
    const displayStandalone =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(display-mode: standalone)').matches;
    const androidReferrer =
      typeof document !== 'undefined' &&
      typeof document.referrer === 'string' &&
      document.referrer.startsWith('android-app://');

    return Boolean(iosStandalone || displayStandalone || androidReferrer);
  } catch {
    return false;
  }
}

export default function BrowserRouteGuard() {
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (typeof window === 'undefined' || !pathname) return;

    const hostname = window.location.hostname.toLowerCase();
    if (!MAIN_BROWSER_HOSTS.has(hostname)) return;

    if (isNativeOrStandaloneApp()) return;

    if (ALLOWED_BROWSER_EXACT.has(pathname)) return;
    if (ALLOWED_BROWSER_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(prefix))) {
      return;
    }

    // Permit owner browser login initiated from /admin (?from=admin)
    if (pathname === '/login') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('from') === 'admin') return;
    }

    // Normal browser visitor on an app route: send straight to the APK download landing page
    router.replace('/');
  }, [pathname, router]);

  return null;
}
