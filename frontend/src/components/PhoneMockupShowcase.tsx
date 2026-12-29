'use client';

import { useRef, useState, useCallback } from 'react';
import { Trophy, Crosshair, Wallet, ArrowUpRight, ImageIcon } from 'lucide-react';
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
          <div className={`pointer-events-none absolute inset-0 bg-gradient-to-b ${screen.accent}`} />
          <div
            className="pointer-events-none absolute inset-0 opacity-20"
            style={{
              backgroundImage:
                'linear-gradient(rgba(255,255,255,0.08) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.08) 1px, transparent 1px)',
              backgroundSize: '20px 20px',
            }}
          />

          <div className="relative z-10 flex w-full items-center justify-between px-1 pt-5 text-[9px] font-semibold text-zinc-400">
            <span>NEOBATTLE</span>
            <span className="rounded-full border border-white/15 bg-white/5 px-1.5 py-0.5 text-[8px] tracking-wider text-orange-300">
              {screen.tag}
            </span>
          </div>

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

          <div className="relative z-10 w-full space-y-2 pb-2">
            <div className="mx-auto h-2 w-3/4 rounded-full bg-white/10" />
            <div className="h-7 w-full rounded-xl border border-white/10 bg-gradient-to-r from-orange-500/25 via-amber-400/20 to-blue-500/20" />
          </div>
        </div>
      )}

      <div className="pointer-events-none absolute inset-0 rounded-[1.55rem] ring-1 ring-inset ring-white/10" />
    </div>
  );
}

/**
 * Computes shortest circular slot offset for 4 screens:
 *  0  -> Center (active)
 * -1  -> Left background (previous)
 * +1  -> Right background (next)
 *  2  -> Hidden behind stack
 */
function getRelativeOffset(index: number, activeIndex: number, total: number): number {
  let diff = (index - activeIndex) % total;
  if (diff < 0) diff += total;
  if (diff === total - 1) return -1;
  return diff;
}

export default function PhoneMockupShowcase() {
  const isApp = useIsApp();
  const [activeIndex, setActiveIndex] = useState(0);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const touchStartXRef = useRef<number | null>(null);
  const touchStartYRef = useRef<number | null>(null);

  const total = APP_SCREENSHOTS.length;

  const markFailed = useCallback((id: string) => {
    setFailedImages((prev) => (prev[id] ? prev : { ...prev, [id]: true }));
  }, []);

  const goTo = useCallback(
    (idx: number) => {
      setActiveIndex(((idx % total) + total) % total);
    },
    [total]
  );

  const handleTouchStart = useCallback((e: React.TouchEvent<HTMLDivElement>) => {
    touchStartXRef.current = e.touches[0].clientX;
    touchStartYRef.current = e.touches[0].clientY;
  }, []);

  const handleTouchEnd = useCallback(
    (e: React.TouchEvent<HTMLDivElement>) => {
      if (touchStartXRef.current === null || touchStartYRef.current === null) return;
      const dx = e.changedTouches[0].clientX - touchStartXRef.current;
      const dy = e.changedTouches[0].clientY - touchStartYRef.current;
      touchStartXRef.current = null;
      touchStartYRef.current = null;

      // Only trigger horizontal carousel swipe when horizontal movement dominates
      if (Math.abs(dx) >= 40 && Math.abs(dx) > Math.abs(dy)) {
        if (dx < 0) {
          goTo(activeIndex + 1);
        } else {
          goTo(activeIndex - 1);
        }
      }
    },
    [activeIndex, goTo]
  );

  // Never render download showcase inside Capacitor Android app / standalone PWA
  if (isApp) {
    return null;
  }

  const activeScreen = APP_SCREENSHOTS[activeIndex];

  return (
    <div className="w-full select-none overflow-hidden">
      {/* 3D Stacked / Coverflow Stage */}
      <div
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        className="relative mx-auto flex h-[430px] sm:h-[490px] lg:h-[530px] w-full max-w-[600px] items-center justify-center overflow-hidden touch-pan-y"
        aria-label="NeoBattle app screenshots showcase"
      >
        {/* Ambient radial glow behind the stack */}
        <div
          className="pointer-events-none absolute inset-x-10 inset-y-12 rounded-full bg-gradient-to-tr from-orange-500/20 via-amber-400/10 to-blue-500/20 blur-3xl"
          aria-hidden="true"
        />

        {APP_SCREENSHOTS.map((screen, idx) => {
          const offset = getRelativeOffset(idx, activeIndex, total);
          const isCenter = offset === 0;
          const isLeft = offset === -1;
          const isRight = offset === 1;

          let positionClasses =
            'translate-x-0 scale-[0.72] opacity-0 z-0 rotate-0 pointer-events-none';
          if (isCenter) {
            positionClasses =
              'translate-x-0 scale-100 opacity-100 z-20 rotate-0 cursor-default';
          } else if (isLeft) {
            positionClasses =
              '-translate-x-[55%] scale-[0.82] opacity-55 z-10 -rotate-3 cursor-pointer hover:opacity-80 hover:scale-[0.85]';
          } else if (isRight) {
            positionClasses =
              'translate-x-[55%] scale-[0.82] opacity-55 z-10 rotate-3 cursor-pointer hover:opacity-80 hover:scale-[0.85]';
          }

          return (
            <button
              key={screen.id}
              type="button"
              onClick={() => {
                if (!isCenter) goTo(idx);
              }}
              tabIndex={isCenter ? -1 : 0}
              aria-label={isCenter ? screen.title : `View ${screen.title}`}
              aria-current={isCenter ? 'true' : undefined}
              className={`absolute w-[188px] sm:w-[218px] lg:w-[242px] transform-gpu transition-all duration-500 ease-out focus:outline-none ${positionClasses}`}
            >
              {/* Crisp rim glow for active center phone */}
              {isCenter && (
                <div
                  className="pointer-events-none absolute -inset-3 rounded-[2.5rem] bg-gradient-to-tr from-orange-500/28 via-transparent to-blue-500/25 blur-2xl transition-opacity duration-500"
                  aria-hidden="true"
                />
              )}

              <div
                className={`relative aspect-[9/19.2] w-full rounded-[2rem] border bg-gradient-to-b from-zinc-700/60 via-zinc-900 to-zinc-950 p-[7px] transition-all duration-500 ease-out ${
                  isCenter
                    ? 'border-orange-400/45 shadow-[0_28px_70px_-15px_rgba(0,0,0,0.95),0_0_40px_-12px_rgba(249,115,22,0.3)]'
                    : 'border-white/10 shadow-[0_20px_50px_-18px_rgba(0,0,0,0.85)]'
                }`}
              >
                {/* Speaker / Dynamic Island */}
                <div className="pointer-events-none absolute left-1/2 top-[13px] z-20 h-[14px] w-[56px] -translate-x-1/2 rounded-full bg-black/95 ring-1 ring-white/10" />

                <div
                  className={`h-full w-full transition-all duration-500 ease-out ${
                    isCenter ? 'blur-0 brightness-100' : 'blur-[0.6px] brightness-75'
                  }`}
                >
                  <PhoneScreenContent
                    screen={screen}
                    failed={Boolean(failedImages[screen.id])}
                    onError={() => markFailed(screen.id)}
                  />
                </div>

                {/* Home indicator bar */}
                <div className="pointer-events-none absolute bottom-[12px] left-1/2 z-20 h-[3px] w-16 -translate-x-1/2 rounded-full bg-white/30" />
              </div>
            </button>
          );
        })}
      </div>

      {/* Active screen caption (no arrows, no dots) */}
      <div className="mt-2 min-h-[48px] px-4 text-center">
        <p
          key={activeScreen.id}
          className="font-display text-sm sm:text-base font-bold text-white transition-opacity duration-300"
        >
          {activeScreen.title}
        </p>
        <p className="mt-0.5 text-xs sm:text-sm text-zinc-400">
          {activeScreen.caption}
        </p>
      </div>
    </div>
  );
}
