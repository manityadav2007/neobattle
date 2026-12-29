'use client';

import { useRef, useState, useCallback } from 'react';
import {
  Wallet,
  Trophy,
  Flame,
  ArrowDownLeft,
  ArrowUpRight,
  ShieldCheck,
  CheckCircle2,
  Crosshair,
  Crown,
  Medal,
  Users,
  Zap,
  ChevronLeft,
} from 'lucide-react';
import { useIsApp } from '@/hooks/useIsApp';

interface MockScreen {
  id: string;
  title: string;
  caption: string;
  render: () => React.ReactNode;
}

/* ── Screen 1: Home / Arena ──────────────────────────────────────────────── */
function HomeArenaScreen() {
  return (
    <div className="pointer-events-none flex h-full w-full flex-col bg-[#08080f] px-2.5 pb-3 pt-7 text-left text-white select-none overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1">
          <div className="flex h-4 w-4 items-center justify-center rounded-md bg-gradient-to-br from-orange-500 to-amber-400">
            <Flame className="h-2.5 w-2.5 text-black" />
          </div>
          <span className="font-display text-[9px] font-black tracking-wider text-white">
            NEOBATTLE
          </span>
        </div>
        <div className="inline-flex items-center gap-1 rounded-full border border-emerald-500/35 bg-emerald-500/15 px-1.5 py-0.5 text-[7.5px] font-bold text-emerald-300">
          <Wallet className="h-2 w-2" />
          <span>₹250</span>
        </div>
      </div>

      {/* Greeting */}
      <div className="mt-2">
        <p className="text-[7px] text-zinc-500">Good evening, Player</p>
        <p className="font-display text-[11px] font-extrabold leading-tight text-white">
          Ready to drop in?
        </p>
      </div>

      {/* Stats Cards */}
      <div className="mt-2 grid grid-cols-2 gap-1.5">
        <div className="rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1.5">
          <p className="font-display text-[12px] font-black leading-none text-orange-400">3</p>
          <p className="mt-0.5 text-[6.5px] font-medium text-zinc-400">Open Tournaments</p>
        </div>
        <div className="rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1.5">
          <p className="font-display text-[12px] font-black leading-none text-blue-400">1</p>
          <p className="mt-0.5 text-[6.5px] font-medium text-zinc-400">Registered</p>
        </div>
      </div>

      {/* Live Featured Tournament Card: PURGATORY OVERDRIVE */}
      <div className="mt-2 rounded-xl border border-orange-500/35 bg-gradient-to-br from-orange-500/[0.14] via-[#14111d] to-purple-500/[0.12] p-2">
        <div className="flex flex-wrap items-center gap-1">
          <span className="rounded bg-amber-400/20 px-1 py-0.5 text-[5.5px] font-extrabold tracking-wide text-amber-300">
            UPCOMING
          </span>
          <span className="rounded bg-white/10 px-1 py-0.5 text-[5.5px] font-bold text-zinc-200">
            SOLO
          </span>
          <span className="rounded bg-purple-500/20 px-1 py-0.5 text-[5.5px] font-bold text-purple-300">
            PURGATORY
          </span>
          <span className="rounded bg-blue-500/20 px-1 py-0.5 text-[5.5px] font-bold text-blue-300">
            FULL MAP
          </span>
        </div>

        <p className="mt-1.5 font-display text-[9.5px] font-black tracking-wide text-white">
          PURGATORY OVERDRIVE
        </p>

        <div className="mt-1.5 grid grid-cols-3 gap-1 rounded-lg bg-black/40 p-1.5 text-center">
          <div>
            <p className="text-[5.5px] text-zinc-500">Prize Pool</p>
            <p className="text-[8px] font-extrabold text-emerald-400">₹1,500</p>
          </div>
          <div className="border-x border-white/10">
            <p className="text-[5.5px] text-zinc-500">Per Kill</p>
            <p className="text-[8px] font-extrabold text-orange-400">₹10</p>
          </div>
          <div>
            <p className="text-[5.5px] text-zinc-500">Entry</p>
            <p className="text-[8px] font-extrabold text-white">₹10</p>
          </div>
        </div>

        {/* Progress Bar */}
        <div className="mt-1.5">
          <div className="flex items-center justify-between text-[6px] text-zinc-400">
            <span className="inline-flex items-center gap-0.5">
              <Users className="h-2 w-2 text-orange-400" />
              42 / 50 Joined
            </span>
            <span className="font-semibold text-orange-300">84%</span>
          </div>
          <div className="mt-0.5 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
            <div className="h-full w-[84%] rounded-full bg-gradient-to-r from-orange-500 to-amber-400" />
          </div>
        </div>

        <div className="mt-2 w-full rounded-lg bg-gradient-to-r from-orange-500 to-amber-400 py-1.5 text-center text-[7.5px] font-black text-black shadow-sm shadow-orange-500/30">
          Join Tournament • ₹10
        </div>
      </div>

      {/* Leaderboard Top 3 */}
      <div className="mt-2 flex-1 rounded-xl border border-white/10 bg-white/[0.03] p-2">
        <div className="flex items-center justify-between mb-1">
          <span className="text-[6px] font-extrabold tracking-wider text-zinc-400 uppercase">
            Leaderboard Top 3
          </span>
          <Trophy className="h-2.5 w-2.5 text-amber-400" />
        </div>
        <div className="space-y-1">
          {[
            { rank: '1', name: 'Op_Gaming', pts: '145 pts', color: 'text-amber-400', bg: 'bg-amber-400/15' },
            { rank: '2', name: 'FF_King_99', pts: '120 pts', color: 'text-zinc-300', bg: 'bg-zinc-400/15' },
            { rank: '3', name: 'Sniper_Pro', pts: '95 pts', color: 'text-orange-400', bg: 'bg-orange-400/15' },
          ].map((p) => (
            <div
              key={p.name}
              className="flex items-center justify-between rounded-md bg-black/35 px-1.5 py-1"
            >
              <div className="flex items-center gap-1.5">
                <span className={`flex h-3.5 w-3.5 items-center justify-center rounded-full text-[6px] font-black ${p.bg} ${p.color}`}>
                  {p.rank}
                </span>
                <span className="text-[7px] font-semibold text-white">{p.name}</span>
              </div>
              <span className="text-[6.5px] font-bold text-orange-300">{p.pts}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ── Screen 2: Tournament Details ────────────────────────────────────────── */
function TournamentDetailsScreen() {
  return (
    <div className="pointer-events-none flex h-full w-full flex-col bg-[#08080f] px-2.5 pb-3 pt-7 text-left text-white select-none overflow-hidden">
      {/* Top nav */}
      <div className="flex items-center justify-between">
        <div className="inline-flex items-center gap-0.5 rounded-full bg-white/5 px-1.5 py-0.5 text-[7px] text-zinc-300">
          <ChevronLeft className="h-2.5 w-2.5" />
          <span>Back</span>
        </div>
        <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 text-[6px] font-bold text-emerald-300">
          OPEN
        </span>
      </div>

      {/* Match Banner */}
      <div className="mt-2 rounded-xl border border-blue-500/25 bg-gradient-to-br from-blue-600/25 via-[#111526] to-orange-500/15 p-2.5">
        <div className="flex items-center gap-1 text-[6px] font-extrabold tracking-wider text-blue-300 uppercase">
          <Zap className="h-2 w-2 text-amber-400" />
          <span>SOLO • Full Map</span>
        </div>
        <p className="mt-1 font-display text-[11px] font-black leading-tight text-white">
          Bermuda Evening Clash
        </p>
        <div className="mt-2 flex items-center justify-between text-[6.5px] text-zinc-300">
          <span className="rounded bg-black/40 px-1.5 py-0.5">Room ID: Auto</span>
          <span className="rounded bg-black/40 px-1.5 py-0.5 text-amber-300">Starts 8:00 PM</span>
        </div>
      </div>

      {/* Prize Distribution */}
      <div className="mt-2.5 rounded-xl border border-white/10 bg-white/[0.03] p-2">
        <div className="flex items-center justify-between mb-1.5">
          <span className="text-[7px] font-extrabold tracking-wider text-zinc-300 uppercase">
            Prize Distribution
          </span>
          <span className="rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[6px] font-bold text-emerald-300">
            Total Pool: ₹360
          </span>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between rounded-lg border border-amber-400/30 bg-amber-400/10 px-2 py-1.5">
            <div className="flex items-center gap-1.5">
              <Crown className="h-3.5 w-3.5 text-amber-400" />
              <span className="text-[7.5px] font-bold text-white">1st Place</span>
            </div>
            <span className="font-display text-[9px] font-black text-amber-300">₹150</span>
          </div>

          <div className="flex items-center justify-between rounded-lg border border-zinc-400/20 bg-white/[0.04] px-2 py-1.5">
            <div className="flex items-center gap-1.5">
              <Medal className="h-3.5 w-3.5 text-zinc-300" />
              <span className="text-[7.5px] font-bold text-white">2nd Place</span>
            </div>
            <span className="font-display text-[9px] font-black text-zinc-200">₹120</span>
          </div>

          <div className="flex items-center justify-between rounded-lg border border-orange-500/25 bg-orange-500/[0.08] px-2 py-1.5">
            <div className="flex items-center gap-1.5">
              <Medal className="h-3.5 w-3.5 text-orange-400" />
              <span className="text-[7.5px] font-bold text-white">3rd Place</span>
            </div>
            <span className="font-display text-[9px] font-black text-orange-300">₹90</span>
          </div>
        </div>
      </div>

      {/* Rules snippet */}
      <div className="mt-2 rounded-lg border border-white/10 bg-black/35 px-2 py-1.5 text-[6.5px] text-zinc-400 space-y-1">
        <div className="flex items-center gap-1 text-emerald-300 font-semibold">
          <ShieldCheck className="h-2.5 w-2.5" />
          <span>Anti-Cheat &amp; UID Verified Lobby</span>
        </div>
        <p>Room ID &amp; password unlock 15 min before kick-off.</p>
      </div>

      {/* Bottom Sticky Entry + Join CTA */}
      <div className="mt-auto rounded-xl border border-white/10 bg-zinc-900/90 p-2">
        <div className="mb-1.5 flex items-center justify-between px-0.5">
          <span className="text-[6.5px] text-zinc-400">Entry Fee</span>
          <span className="font-display text-[10px] font-black text-white">₹10</span>
        </div>
        <div className="w-full rounded-lg bg-gradient-to-r from-orange-500 to-amber-400 py-2 text-center text-[8.5px] font-black text-black shadow-md shadow-orange-500/25">
          Join Now
        </div>
      </div>
    </div>
  );
}

/* ── Screen 3: Instant UPI Wallet ────────────────────────────────────────── */
function InstantWalletScreen() {
  return (
    <div className="pointer-events-none flex h-full w-full flex-col bg-[#08080f] px-2.5 pb-3 pt-7 text-left text-white select-none overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between">
        <span className="font-display text-[10.5px] font-black text-white">My Wallet</span>
        <span className="inline-flex items-center gap-0.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 text-[6px] font-bold text-emerald-300">
          <ShieldCheck className="h-2 w-2" />
          UPI Ready
        </span>
      </div>

      {/* Balance Card */}
      <div className="mt-2.5 rounded-2xl border border-emerald-500/30 bg-gradient-to-br from-emerald-500/20 via-[#0e1718] to-blue-500/15 p-3 text-center">
        <p className="text-[6.5px] font-semibold tracking-wider text-zinc-300 uppercase">
          Available Balance
        </p>
        <p className="mt-1 font-display text-[22px] font-black leading-none tracking-tight text-white">
          ₹2,450
        </p>
        <p className="mt-1 text-[6px] text-emerald-300/90">Instant withdrawal eligible</p>

        {/* Deposit / Withdraw buttons */}
        <div className="mt-2.5 grid grid-cols-2 gap-1.5">
          <div className="inline-flex items-center justify-center gap-1 rounded-lg bg-gradient-to-r from-orange-500 to-amber-400 py-1.5 text-[7.5px] font-black text-black">
            <ArrowDownLeft className="h-2.5 w-2.5" />
            <span>Deposit</span>
          </div>
          <div className="inline-flex items-center justify-center gap-1 rounded-lg border border-white/15 bg-white/10 py-1.5 text-[7.5px] font-bold text-white">
            <ArrowUpRight className="h-2.5 w-2.5" />
            <span>Withdraw</span>
          </div>
        </div>
      </div>

      {/* Trust Line */}
      <div className="mt-2 flex items-center justify-center gap-1 rounded-lg border border-emerald-500/20 bg-emerald-500/[0.06] px-2 py-1 text-[6px] font-semibold text-emerald-300">
        <Zap className="h-2 w-2 shrink-0 text-amber-400" />
        <span>Min deposit ₹10 • Instant UPI Auto-Match</span>
      </div>

      {/* Recent Transactions */}
      <div className="mt-2.5 flex-1">
        <p className="mb-1.5 text-[7px] font-extrabold tracking-wider text-zinc-400 uppercase">
          Recent Transactions
        </p>

        <div className="space-y-1.5">
          <div className="rounded-xl border border-white/10 bg-white/[0.04] p-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <div className="flex h-5 w-5 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-400">
                  <ArrowDownLeft className="h-3 w-3" />
                </div>
                <div>
                  <p className="text-[7.5px] font-bold text-white">UPI Deposit</p>
                  <p className="text-[5.5px] text-zinc-500">Auto QR Verified</p>
                </div>
              </div>
              <div className="text-right">
                <p className="font-display text-[8.5px] font-black text-emerald-400">+₹500</p>
                <span className="rounded bg-emerald-500/15 px-1 py-0.5 text-[5px] font-extrabold text-emerald-300">
                  COMPLETED
                </span>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-white/10 bg-white/[0.04] p-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <div className="flex h-5 w-5 items-center justify-center rounded-lg bg-amber-400/15 text-amber-400">
                  <Trophy className="h-3 w-3" />
                </div>
                <div>
                  <p className="text-[7.5px] font-bold text-white">Tournament Prize</p>
                  <p className="text-[5.5px] text-zinc-500">1st Place Payout</p>
                </div>
              </div>
              <div className="text-right">
                <p className="font-display text-[8.5px] font-black text-emerald-400">+₹150</p>
                <span className="rounded bg-emerald-500/15 px-1 py-0.5 text-[5px] font-extrabold text-emerald-300">
                  COMPLETED
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* UPI apps bar */}
      <div className="mt-auto flex items-center justify-center gap-1.5 pt-2 text-[5.5px] font-semibold text-zinc-500">
        <span className="rounded border border-white/10 bg-white/[0.03] px-1.5 py-0.5">GPay</span>
        <span className="rounded border border-white/10 bg-white/[0.03] px-1.5 py-0.5">PhonePe</span>
        <span className="rounded border border-white/10 bg-white/[0.03] px-1.5 py-0.5">Paytm</span>
        <span className="rounded border border-white/10 bg-white/[0.03] px-1.5 py-0.5">BHIM</span>
      </div>
    </div>
  );
}

/* ── Screen 4: Verified Results ──────────────────────────────────────────── */
function VerifiedResultsScreen() {
  return (
    <div className="pointer-events-none flex h-full w-full flex-col bg-[#08080f] px-2.5 pb-3 pt-7 text-left text-white select-none overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between">
        <span className="font-display text-[10px] font-black text-white">Match Results</span>
        <span className="inline-flex items-center gap-0.5 rounded-full border border-emerald-500/35 bg-emerald-500/15 px-1.5 py-0.5 text-[5.5px] font-extrabold text-emerald-300">
          <CheckCircle2 className="h-2 w-2" />
          Screenshot Verified
        </span>
      </div>

      {/* Verified Match Results Card */}
      <div className="mt-2.5 rounded-2xl border border-purple-500/30 bg-gradient-to-br from-purple-500/15 via-[#12101d] to-emerald-500/10 p-2.5">
        <p className="text-[6px] font-extrabold tracking-wider text-purple-300 uppercase">
          Verified Match Results
        </p>
        <p className="mt-0.5 font-display text-[10.5px] font-black text-white">
          PURGATORY OVERDRIVE
        </p>
        <div className="mt-2 flex items-center justify-between">
          <span className="text-[6.5px] text-zinc-400">Your Reward</span>
          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/40 bg-emerald-500/20 px-2 py-0.5 text-[7px] font-black text-emerald-300">
            <CheckCircle2 className="h-2.5 w-2.5" />
            +₹120 Credited
          </span>
        </div>
      </div>

      {/* Top Kill Leaderboard */}
      <div className="mt-2.5 flex-1 rounded-xl border border-white/10 bg-white/[0.03] p-2">
        <div className="mb-1.5 flex items-center justify-between">
          <span className="inline-flex items-center gap-1 text-[6.5px] font-extrabold tracking-wider text-zinc-300 uppercase">
            <Crosshair className="h-2.5 w-2.5 text-orange-400" />
            Top Kill Leaderboard
          </span>
          <span className="text-[5.5px] text-zinc-500">₹10 / Kill</span>
        </div>

        <div className="space-y-1.5">
          {[
            { rank: '1', name: 'Op_Gaming', kills: '12 Kills', payout: '+₹120', highlight: true },
            { rank: '2', name: 'FF_King_99', kills: '9 Kills', payout: '+₹90', highlight: false },
            { rank: '3', name: 'Sniper_Pro', kills: '7 Kills', payout: '+₹70', highlight: false },
            { rank: '4', name: 'Vortex_FF', kills: '5 Kills', payout: '+₹50', highlight: false },
          ].map((row) => (
            <div
              key={row.name}
              className={`flex items-center justify-between rounded-lg px-2 py-1.5 ${
                row.highlight
                  ? 'border border-orange-500/35 bg-orange-500/12'
                  : 'border border-white/5 bg-black/35'
              }`}
            >
              <div className="flex items-center gap-1.5">
                <span
                  className={`flex h-4 w-4 items-center justify-center rounded-full text-[6.5px] font-black ${
                    row.highlight ? 'bg-amber-400 text-black' : 'bg-white/10 text-zinc-300'
                  }`}
                >
                  {row.rank}
                </span>
                <div>
                  <p className="text-[7.5px] font-bold text-white leading-tight">{row.name}</p>
                  <p className="text-[5.5px] text-zinc-400">{row.kills}</p>
                </div>
              </div>
              <span className="font-display text-[8px] font-black text-emerald-400">
                {row.payout}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Footer note */}
      <div className="mt-2 flex items-center justify-center gap-1 rounded-lg bg-white/[0.04] px-2 py-1.5 text-[6px] text-zinc-400">
        <ShieldCheck className="h-2.5 w-2.5 text-emerald-400 shrink-0" />
        <span>Scoreboard verified &amp; paid to wallet</span>
      </div>
    </div>
  );
}

const MOCK_SCREENS: MockScreen[] = [
  {
    id: 'home',
    title: 'Home / Arena',
    caption: 'Live Free Fire tournaments, stats & top leaderboard',
    render: () => <HomeArenaScreen />,
  },
  {
    id: 'tournament',
    title: 'Tournament Details',
    caption: 'Clear prize pools, instant Room IDs & fast entry',
    render: () => <TournamentDetailsScreen />,
  },
  {
    id: 'wallet',
    title: 'Instant UPI Wallet',
    caption: 'Automated QR deposits & rapid UPI withdrawals',
    render: () => <InstantWalletScreen />,
  },
  {
    id: 'results',
    title: 'Verified Results',
    caption: 'Screenshot-verified kills & instant prize credits',
    render: () => <VerifiedResultsScreen />,
  },
];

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
  const touchStartXRef = useRef<number | null>(null);
  const touchStartYRef = useRef<number | null>(null);

  const total = MOCK_SCREENS.length;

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

  const activeScreen = MOCK_SCREENS[activeIndex];

  return (
    <div className="w-full select-none overflow-hidden">
      {/* 3D Stacked / Coverflow Stage */}
      <div
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        className="relative mx-auto flex h-[475px] sm:h-[525px] lg:h-[560px] w-full max-w-[620px] items-center justify-center overflow-hidden touch-pan-y"
        aria-label="NeoBattle live app UI preview carousel"
      >
        {/* Ambient radial glow behind the stack */}
        <div
          className="pointer-events-none absolute inset-x-10 inset-y-12 rounded-full bg-gradient-to-tr from-orange-500/20 via-amber-400/10 to-blue-500/20 blur-3xl"
          aria-hidden="true"
        />

        {MOCK_SCREENS.map((screen, idx) => {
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
              className={`absolute w-[212px] sm:w-[238px] lg:w-[258px] transform-gpu transition-all duration-500 ease-out focus:outline-none ${positionClasses}`}
            >
              {/* Crisp rim glow for active center phone */}
              {isCenter && (
                <div
                  className="pointer-events-none absolute -inset-3 rounded-[2.6rem] bg-gradient-to-tr from-orange-500/28 via-transparent to-blue-500/25 blur-2xl transition-opacity duration-500"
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
                <div className="pointer-events-none absolute left-1/2 top-[13px] z-20 h-[13px] w-[54px] -translate-x-1/2 rounded-full bg-black/95 ring-1 ring-white/10" />

                <div
                  className={`pointer-events-none relative h-full w-full overflow-hidden rounded-[1.55rem] transition-all duration-500 ease-out ${
                    isCenter ? 'blur-0 brightness-100' : 'blur-[0.6px] brightness-75'
                  }`}
                >
                  {screen.render()}
                  <div className="pointer-events-none absolute inset-0 rounded-[1.55rem] ring-1 ring-inset ring-white/10" />
                </div>

                {/* Home indicator bar */}
                <div className="pointer-events-none absolute bottom-[12px] left-1/2 z-20 h-[3px] w-14 -translate-x-1/2 rounded-full bg-white/30" />
              </div>
            </button>
          );
        })}
      </div>

      {/* Active screen caption (no arrows, no dots) */}
      <div className="mt-2 min-h-[48px] px-4 text-center">
        <p className="font-display text-sm sm:text-base font-bold text-white transition-opacity duration-300">
          {activeScreen.title}
        </p>
        <p className="mt-0.5 text-xs sm:text-sm text-zinc-400">
          {activeScreen.caption}
        </p>
      </div>
    </div>
  );
}
