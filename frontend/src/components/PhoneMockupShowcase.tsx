'use client';

import { useRef, useState, useCallback, useEffect } from 'react';
import { motion } from 'framer-motion';
import { Trophy, Crosshair, Wallet, ArrowUpRight, ImageIcon, ChevronLeft, ChevronRight } from 'lucide-react';
import { useIsApp } from '@/hooks/useIsApp';

export interface AppScreenshot {
  id: string;
  filename: string;
  src: string;
  title: string;
  caption: string;
  tag: string;
  accent: string;
  icon: typeof Trophy;
}

export const APP_SCREENSHOTS: AppScreenshot[] = [
  {
    id: 'home',
    filename: 'screen-home.png',
    src: '/screenshots/screen-home.png',
    title: 'Live Free Fire Tournaments',
    caption: 'Daily Solo, Duo & Squad lobbies ready to join',
    tag: 'HOME',
    accent: 'from-orange-500/30 via-amber-500/15 to-transparent',
    icon: Trophy,
  },
  {
    id: 'tournament',
    filename: 'screen-tournament.png',
    src: '/screenshots/screen-tournament.png',
    title: 'Instant Room ID & Squads',
    caption: 'Fast entry with auto-revealed Room ID & password',
    tag: 'MATCH',
    accent: 'from-blue-500/30 via-cyan-500/15 to-transparent',
    icon: Crosshair,
  },
  {
    id: 'wallet',
    filename: 'screen-wallet.png',
    src: '/screenshots/screen-wallet.png',
    title: 'Instant UPI Wallet & QR',
    caption: 'Automated QR deposits and transparent history',
    tag: 'WALLET',
    accent: 'from-emerald-500/30 via-teal-500/15 to-transparent',
    icon: Wallet,
  },
  {
    id: 'results',
    filename: 'screen-results.png',
    src: '/screenshots/screen-results.png',
    title: 'Per-Kill Verified Results',
    caption: 'Automated verification & instant withdrawals',
    tag: 'PAYOUTS',
    accent: 'from-purple-500/30 via-pink-500/15 to-transparent',
    icon: ArrowUpRight,
  },
];

function PhoneScreenContent({
  screen,
  failed,
  onError,
}: {
  screen: AppScreenshot;
  failed: boolean;
  onError: () => void;
}) {
  const Icon = screen.icon;

  return (
    <div className="relative h-full w-full overflow-hidden rounded-[1.55rem] bg-[#0a0a11]">
      {!failed ? (
        <img
          src={screen.src}
          alt={screen.title}
          loading="lazy"
          decoding="async"
          onError={onError}
          className="h-full w-full object-cover object-top select-none"
          draggable={false}
        />
      ) : (
        <div className="relative flex h-full w-full flex-col items-center justify-between p-4 text-center">
          {/* Ambient radial gradient backdrop */}
          <div className={`pointer-events-none absolute inset-0 bg-gradient-to-b ${screen.accent}`} />
          <div
            className="pointer-events-none absolute inset-0 opacity-20"
            style={{
              backgroundImage:
                'linear-gradient(rgba(255,255,255,0.08) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.08) 1px, transparent 1px)',
              backgroundSize: '20px 20px',
            }}
          />

          {/* Simulated phone status bar */}
          <div className="relative z-10 flex w-full items-center justify-between px-1 pt-5 text-[9px] font-semibold text-zinc-400">
            <span>NEOBATTLE</span>
            <span className="rounded-full border border-white/15 bg-white/5 px-1.5 py-0.5 text-[8px] tracking-wider text-orange-300">
              {screen.tag}
            </span>
          </div>

          {/* Crisp placeholder slot showing exact filename */}
          <div className="relative z-10 flex flex-col items-center gap-3 px-2">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-white/15 bg-white/[0.06] shadow-lg shadow-black/40 backdrop-blur-sm">
              <Icon className="h-6 w-6 text-orange-400" />
            </div>
            <div>
              <p className="font-display text-xs font-bold leading-snug text-white">
                {screen.title}
              </p>
              <p className="mt-1 text-[10px] leading-relaxed text-zinc-400">
                {screen.caption}
              </p>
            </div>
            <div className="mt-1 inline-flex items-center gap-1.5 rounded-lg border border-dashed border-orange-500/40 bg-black/50 px-2.5 py-1 text-[9px] font-mono text-orange-300">
              <ImageIcon className="h-3 w-3 shrink-0" />
              <span>{screen.filename}</span>
            </div>
          </div>

          {/* Simulated bottom skeleton bars */}
          <div className="relative z-10 w-full space-y-2 pb-2">
            <div className="h-2 w-3/4 mx-auto rounded-full bg-white/10" />
            <div className="h-7 w-full rounded-xl bg-gradient-to-r from-orange-500/25 via-amber-400/20 to-blue-500/20 border border-white/10" />
          </div>
        </div>
      )}

      {/* Subtle glass sheen across screen */}
      <div className="pointer-events-none absolute inset-0 rounded-[1.55rem] ring-1 ring-inset ring-white/10" />
    </div>
  );
}

function PhoneFrame({
  screen,
  failed,
  onError,
  className = '',
}: {
  screen: AppScreenshot;
  failed: boolean;
  onError: () => void;
  className?: string;
}) {
  return (
    <div
      className={`relative aspect-[9/19.2] w-full rounded-[2rem] border border-white/15 bg-gradient-to-b from-zinc-700/60 via-zinc-900 to-zinc-950 p-[7px] shadow-[0_24px_60px_-15px_rgba(0,0,0,0.9)] ${className}`}
    >
      {/* Dynamic island / speaker pill */}
      <div className="pointer-events-none absolute left-1/2 top-[13px] z-20 h-[14px] w-[58px] -translate-x-1/2 rounded-full bg-black/95 ring-1 ring-white/10" />
      <PhoneScreenContent screen={screen} failed={failed} onError={onError} />
      {/* Home indicator bar */}
      <div className="pointer-events-none absolute bottom-[12px] left-1/2 z-20 h-[3px] w-16 -translate-x-1/2 rounded-full bg-white/30" />
    </div>
  );
}

export default function PhoneMockupShowcase() {
  const isApp = useIsApp();
  const [activeIndex, setActiveIndex] = useState(0);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const markFailed = useCallback((id: string) => {
    setFailedImages((prev) => (prev[id] ? prev : { ...prev, [id]: true }));
  }, []);

  const scrollToSlide = useCallback((idx: number) => {
    const safeIdx = ((idx % APP_SCREENSHOTS.length) + APP_SCREENSHOTS.length) % APP_SCREENSHOTS.length;
    setActiveIndex(safeIdx);

    const container = scrollRef.current;
    if (!container) return;
    const child = container.children[safeIdx] as HTMLElement | undefined;
    if (child) {
      container.scrollTo({
        left: child.offsetLeft - (container.clientWidth - child.clientWidth) / 2,
        behavior: 'smooth',
      });
    }
  }, []);

  // Track active slide on mobile scroll-snap carousel
  useEffect(() => {
    const container = scrollRef.current;
    if (!container) return;

    let rafId: number | null = null;
    const onScroll = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        const center = container.scrollLeft + container.clientWidth / 2;
        let closest = 0;
        let minDist = Infinity;
        Array.from(container.children).forEach((el, idx) => {
          const child = el as HTMLElement;
          const childCenter = child.offsetLeft + child.clientWidth / 2;
          const dist = Math.abs(childCenter - center);
          if (dist < minDist) {
            minDist = dist;
            closest = idx;
          }
        });
        setActiveIndex(closest);
      });
    };

    container.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      container.removeEventListener('scroll', onScroll);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, []);

  // Never render download showcase inside Capacitor Android app / standalone PWA
  if (isApp) {
    return null;
  }

  const prevIdx = (activeIndex - 1 + APP_SCREENSHOTS.length) % APP_SCREENSHOTS.length;
  const nextIdx = (activeIndex + 1) % APP_SCREENSHOTS.length;
  const activeScreen = APP_SCREENSHOTS[activeIndex];
  const prevScreen = APP_SCREENSHOTS[prevIdx];
  const nextScreen = APP_SCREENSHOTS[nextIdx];

  return (
    <div className="w-full select-none">
      {/* ── DESKTOP: Angled / layered interactive phone deck ──────────────── */}
      <div className="hidden lg:flex flex-col items-center">
        <div className="relative flex h-[470px] w-full max-w-[540px] items-center justify-center">
          {/* Soft theme glow behind deck */}
          <div
            className="pointer-events-none absolute inset-x-10 inset-y-12 rounded-full bg-gradient-to-tr from-orange-500/20 via-amber-400/10 to-blue-500/20 blur-3xl"
            aria-hidden="true"
          />

          {/* Left angled phone */}
          <motion.button
            type="button"
            onClick={() => scrollToSlide(prevIdx)}
            aria-label={`Preview ${prevScreen.title}`}
            initial={{ opacity: 0, x: -30, rotate: -10 }}
            animate={{ opacity: 0.72, x: -135, rotate: -11, scale: 0.84 }}
            whileHover={{ opacity: 0.95, y: -8, rotate: -8, scale: 0.88 }}
            transition={{ type: 'spring', stiffness: 220, damping: 22 }}
            className="phone-float-delayed absolute z-10 w-[210px] cursor-pointer focus:outline-none"
          >
            <PhoneFrame
              screen={prevScreen}
              failed={Boolean(failedImages[prevScreen.id])}
              onError={() => markFailed(prevScreen.id)}
            />
          </motion.button>

          {/* Right angled phone */}
          <motion.button
            type="button"
            onClick={() => scrollToSlide(nextIdx)}
            aria-label={`Preview ${nextScreen.title}`}
            initial={{ opacity: 0, x: 30, rotate: 10 }}
            animate={{ opacity: 0.72, x: 135, rotate: 11, scale: 0.84 }}
            whileHover={{ opacity: 0.95, y: -8, rotate: 8, scale: 0.88 }}
            transition={{ type: 'spring', stiffness: 220, damping: 22 }}
            className="phone-float-delayed absolute z-10 w-[210px] cursor-pointer focus:outline-none"
          >
            <PhoneFrame
              screen={nextScreen}
              failed={Boolean(failedImages[nextScreen.id])}
              onError={() => markFailed(nextScreen.id)}
            />
          </motion.button>

          {/* Center focal phone */}
          <motion.div
            key={activeScreen.id}
            initial={{ opacity: 0, y: 18, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            whileHover={{ y: -8, rotate: -1, scale: 1.02 }}
            transition={{ type: 'spring', stiffness: 260, damping: 22 }}
            className="phone-float-slow relative z-20 w-[228px]"
          >
            <div
              className="pointer-events-none absolute -inset-3 rounded-[2.4rem] bg-gradient-to-tr from-orange-500/25 via-transparent to-blue-500/25 blur-xl"
              aria-hidden="true"
            />
            <PhoneFrame
              screen={activeScreen}
              failed={Boolean(failedImages[activeScreen.id])}
              onError={() => markFailed(activeScreen.id)}
              className="border-orange-400/40"
            />
          </motion.div>
        </div>

        {/* Active screen caption + controls */}
        <div className="mt-4 flex flex-col items-center gap-3 text-center">
          <div className="min-h-[44px]">
            <p className="font-display text-sm font-bold text-white">{activeScreen.title}</p>
            <p className="mt-0.5 text-xs text-zinc-400">{activeScreen.caption}</p>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => scrollToSlide(prevIdx)}
              aria-label="Previous screen"
              className="flex h-8 w-8 items-center justify-center rounded-full border border-white/10 bg-white/5 text-zinc-300 hover:border-orange-500/40 hover:text-white transition-colors cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>

            <div className="flex items-center gap-2">
              {APP_SCREENSHOTS.map((s, idx) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => scrollToSlide(idx)}
                  aria-label={`Show ${s.title}`}
                  className={`h-2 rounded-full transition-all duration-300 cursor-pointer ${
                    idx === activeIndex
                      ? 'w-7 bg-gradient-to-r from-orange-500 to-amber-400'
                      : 'w-2 bg-white/20 hover:bg-white/40'
                  }`}
                />
              ))}
            </div>

            <button
              type="button"
              onClick={() => scrollToSlide(nextIdx)}
              aria-label="Next screen"
              className="flex h-8 w-8 items-center justify-center rounded-full border border-white/10 bg-white/5 text-zinc-300 hover:border-orange-500/40 hover:text-white transition-colors cursor-pointer"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* ── MOBILE / TABLET: Swipeable horizontal carousel with dots ──────── */}
      <div className="lg:hidden">
        <div
          ref={scrollRef}
          className="no-scrollbar flex snap-x snap-mandatory gap-5 overflow-x-auto px-[14%] pb-4 pt-2"
        >
          {APP_SCREENSHOTS.map((screen, idx) => (
            <motion.div
              key={screen.id}
              initial={{ opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.3 }}
              transition={{ duration: 0.45, delay: idx * 0.06 }}
              className="flex w-[72vw] max-w-[235px] shrink-0 snap-center flex-col items-center"
            >
              <PhoneFrame
                screen={screen}
                failed={Boolean(failedImages[screen.id])}
                onError={() => markFailed(screen.id)}
                className={idx === activeIndex ? 'border-orange-400/40' : 'opacity-85'}
              />
              <div className="mt-3 text-center px-1">
                <p className="font-display text-sm font-bold text-white">{screen.title}</p>
                <p className="mt-0.5 text-[11px] leading-snug text-zinc-400">{screen.caption}</p>
              </div>
            </motion.div>
          ))}
        </div>

        {/* Dot indicators */}
        <div className="mt-1 flex items-center justify-center gap-2">
          {APP_SCREENSHOTS.map((s, idx) => (
            <button
              key={s.id}
              type="button"
              onClick={() => scrollToSlide(idx)}
              aria-label={`Show ${s.title}`}
              className={`h-2 rounded-full transition-all duration-300 ${
                idx === activeIndex
                  ? 'w-7 bg-gradient-to-r from-orange-500 to-amber-400'
                  : 'w-2 bg-white/25'
              }`}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
