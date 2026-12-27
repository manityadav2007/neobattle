'use client';

import { useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { UserPlus } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useIsApp } from '@/hooks/useIsApp';
import LogoAsset from '@/components/LogoAsset';

const ALLOWED_PUBLIC_APP_ROUTES = new Set([
  '/login',
  '/register',
  '/forgot-password',
  '/terms',
  '/privacy',
  '/refund',
  '/fair-play',
  '/prize-policy',
  '/disclaimer',
]);

export default function AppLoginGate({ children }: { children: ReactNode }) {
  const isApp = useIsApp();
  const { user, loading } = useAuth();
  const pathname = usePathname();

  // Cached login hint so logged-in users never see this screen or a flash of it
  const [cachedTokenHint, setCachedTokenHint] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return Boolean(localStorage.getItem('accessToken'));
    } catch {
      return false;
    }
  });

  // Update token hint if user logs in
  useEffect(() => {
    if (user) {
      setCachedTokenHint(true);
    }
  }, [user]);

  // If not running in installed app mode, don't gate: normal browser view unchanged
  if (!isApp) {
    return <>{children}</>;
  }

  // If user is already authenticated, allow through
  if (user) {
    return <>{children}</>;
  }

  // If user has a cached login token and auth is still verifying with server,
  // hold a clean black state so logged-in users never see the login gate or flash
  if (loading && cachedTokenHint) {
    return <div className="min-h-screen bg-black" />;
  }

  // If visiting an allowed auth or policy screen, let them through
  if (pathname && ALLOWED_PUBLIC_APP_ROUTES.has(pathname)) {
    return <>{children}</>;
  }

  // Otherwise in app mode with no valid session: show full-screen login gate
  return (
    <div className="fixed inset-0 z-[60] flex flex-col justify-between bg-black text-white px-6 py-8 overflow-y-auto select-none safe-top safe-bottom">
      {/* Background ambient gradient glow */}
      <div
        className="pointer-events-none fixed inset-0 opacity-40"
        style={{
          background:
            'radial-gradient(circle at 50% 30%, rgba(59, 130, 246, 0.15) 0%, rgba(249, 115, 22, 0.1) 40%, rgba(0, 0, 0, 0) 70%)',
        }}
        aria-hidden="true"
      />

      <div className="relative z-10 my-auto flex flex-col items-center max-w-sm mx-auto w-full">
        {/* Shield Logo with gentle glow */}
        <div className="relative mb-4 flex items-center justify-center">
          <div className="absolute w-28 h-28 rounded-full bg-fire-500/15 blur-xl pointer-events-none" />
          <div className="relative flex items-center justify-center w-20 h-20">
            <LogoAsset className="w-full h-full object-contain" />
          </div>
        </div>

        {/* Heading & Subtitle */}
        <h1 className="text-2xl sm:text-3xl font-display font-black text-white tracking-wide text-center">
          Welcome to <span className="gradient-text">NEOBATTLE</span>
        </h1>
        <p className="text-xs sm:text-sm text-zinc-400 mt-2 text-center max-w-xs leading-relaxed">
          Compete in elite Free Fire tournaments. Win prizes. Dominate the arena.
        </p>

        {/* Primary Auth Actions */}
        <div className="mt-6 w-full space-y-3">
          <Link
            href="/login"
            className="w-full btn-fire flex items-center justify-center py-3.5 px-4 rounded-xl text-sm font-bold text-white transition-all active:scale-[0.985]"
          >
            Sign In
          </Link>

          <Link
            href="/register"
            className="w-full flex items-center justify-center gap-2.5 py-3.5 px-4 rounded-xl border border-white/10 bg-white/[0.04] hover:bg-white/[0.08] text-sm font-semibold text-white transition-all active:scale-[0.985]"
          >
            <UserPlus className="w-4 h-4" />
            <span>Create Account</span>
          </Link>
        </div>
      </div>

      {/* Footer legal policies notice */}
      <div className="relative z-10 pt-6 pb-[calc(1.75rem+env(safe-area-inset-bottom,0px))] text-center text-xs text-zinc-200 leading-relaxed">
        By continuing, you agree to our{' '}
        <Link href="/terms" className="text-white font-semibold underline underline-offset-2 hover:text-fire-300 transition-colors">
          Terms
        </Link>{' '}
        &amp;{' '}
        <Link href="/privacy" className="text-white font-semibold underline underline-offset-2 hover:text-fire-300 transition-colors">
          Privacy Policy
        </Link>
        .
      </div>
    </div>
  );
}
