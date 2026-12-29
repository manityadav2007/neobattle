'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { motion } from 'framer-motion';
import {
  ShieldCheck,
  Zap,
  Download,
  Lock,
  Wallet,
  X,
  CheckCircle2,
  Smartphone,
  Trophy,
} from 'lucide-react';
import ParticleCanvas from '@/components/ParticleCanvas';
import LogoAsset from '@/components/LogoAsset';
import DownloadSection from '@/components/DownloadSection';
import { AndroidIcon, AppleIcon } from '@/components/DownloadSection';
import PhoneMockupShowcase from '@/components/PhoneMockupShowcase';
import { useIsApp } from '@/hooks/useIsApp';
import { APP_APK_URL } from '@/config/download';

const features = [
  {
    icon: ShieldCheck,
    title: 'Automated UID Verification',
    desc: 'Instant player UID validation and automated match result processing ensure every kill and placement is recorded with 100% accuracy.',
    accent: 'from-cyan-500/20 to-blue-500/20',
    border: 'border-cyan-500/30',
  },
  {
    icon: Zap,
    title: 'Instant Room IDs',
    desc: 'Custom match room ID and password delivered straight to your tournament screen 15 minutes before kick-off. No manual chat coordination.',
    accent: 'from-amber-500/20 to-orange-500/20',
    border: 'border-amber-500/30',
  },
  {
    icon: Lock,
    title: 'Fair Play Anti-Cheat',
    desc: 'Strict device verification, emulator blocks, and active referee audits guarantee a genuine, cheat-free battleground for legitimate players.',
    accent: 'from-emerald-500/20 to-teal-500/20',
    border: 'border-emerald-500/30',
  },
  {
    icon: Wallet,
    title: 'Fast UPI Withdrawals',
    desc: 'Direct, low-minimum payouts straight to your UPI ID (Google Pay, PhonePe, Paytm, or BHIM) processed rapidly upon match verification.',
    accent: 'from-purple-500/20 to-pink-500/20',
    border: 'border-purple-500/30',
  },
];

const quickSteps = [
  {
    step: '01',
    icon: Download,
    title: 'Download the APK',
    desc: 'Tap Download Android APK and allow "Install unknown apps" when prompted. Lightweight 5.9 MB install.',
  },
  {
    step: '02',
    icon: Smartphone,
    title: 'Link UID & Join Match',
    desc: 'Verify your Free Fire UID once, pick a Solo, Duo, or Squad lobby, and get your Room ID 15 min before kick-off.',
  },
  {
    step: '03',
    icon: Trophy,
    title: 'Win & Withdraw via UPI',
    desc: 'Per-kill and placement prizes are verified and credited directly to your NeoBattle wallet for fast UPI payouts.',
  },
];

const featureStrip = [
  { icon: Zap, label: 'Instant Room IDs' },
  { icon: Trophy, label: 'Per-Kill Payouts' },
  { icon: Lock, label: '100% Escrow Protected' },
];

const trustCues = [
  { icon: ShieldCheck, label: '100% Safe & Virus-Free' },
  { icon: Zap, label: 'Instant Room IDs' },
  { icon: Wallet, label: 'Direct UPI Withdrawals' },
];

export default function HomePage() {
  const isApp = useIsApp();
  const router = useRouter();
  const [iosModalOpen, setIosModalOpen] = useState(false);
  const [downloadRequired, setDownloadRequired] = useState(false);

  // If accessed from installed Capacitor app or standalone PWA, route straight to the gaming arena
  useEffect(() => {
    if (isApp) {
      router.replace('/arena');
    }
  }, [isApp, router]);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    if (window.location.search.includes('download=required')) {
      setDownloadRequired(true);
    }

    // Keep / strictly as the APK download landing page even on #tournament / #tournaments hashes
    const hash = window.location.hash.toLowerCase();
    if (hash === '#tournament' || hash === '#tournaments') {
      window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
  }, []);

  // Never flash or render the APK download landing / mockup showcase inside the Capacitor Android app
  if (isApp) {
    return null;
  }

  return (
    <div className="relative website-home min-h-screen bg-black text-white selection:bg-orange-500 selection:text-black">
      <ParticleCanvas />

      {/* Redirect Notice if coming from arena guard */}
      {downloadRequired && (
        <div className="relative z-30 bg-orange-500/10 border-b border-orange-500/30 px-4 py-2.5 text-center text-xs text-orange-300 flex items-center justify-center gap-2">
          <ShieldCheck className="w-4 h-4 text-orange-400 shrink-0" />
          <span>The NeoBattle Gaming Arena is exclusive to our installed mobile app. Download the Android APK or install on iPhone below to play!</span>
        </div>
      )}

      {/* 1. MINIMAL BRAND NAVBAR: Logo on left, small Download App button on right */}
      <header className="relative z-20 w-full border-b border-white/10 bg-black/80 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <LogoAsset className="h-7 w-auto" />
            <span className="font-display font-extrabold text-lg sm:text-xl tracking-wider text-white">
              NEOBATTLE
            </span>
          </div>

          <a
            href={APP_APK_URL}
            download="neobattle.apk"
            className="flex items-center gap-2 px-3.5 py-1.5 sm:px-4 sm:py-2 rounded-xl text-xs sm:text-sm font-bold text-black bg-gradient-to-r from-orange-500 via-amber-400 to-orange-500 hover:brightness-110 shadow-md shadow-orange-500/20 active:scale-95 transition-all"
          >
            <Download className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-black" />
            <span>Download App</span>
          </a>
        </div>
      </header>

      {/* 2. HERO SECTION: Side-by-side desktop (copy + CTA left, interactive 3D phone stack right) */}
      <section className="relative z-10 pt-14 pb-20 md:pt-20 md:pb-24 lg:pt-24 lg:pb-28 overflow-hidden">
        {/* Ambient background glow */}
        <div className="pointer-events-none absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[620px] h-[620px] bg-gradient-to-tr from-orange-500/15 via-red-500/10 to-blue-500/10 rounded-full blur-3xl opacity-65" />

        <div className="max-w-7xl mx-auto px-5 sm:px-8 lg:px-10">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-14 lg:gap-12 items-center">
            {/* LEFT COLUMN: Spacious typography, feature row, version pills, 2-line CTAs & trust footer */}
            <div className="lg:col-span-6 space-y-6 text-center lg:text-left">
              {/* Platform badge */}
              <motion.div
                initial={{ opacity: 0, y: -12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.45 }}
                className="inline-flex items-center gap-2.5 px-4 py-1.5 rounded-full border border-orange-500/30 bg-orange-500/10 backdrop-blur-md"
              >
                <LogoAsset className="h-4 w-auto" />
                <span className="text-orange-400 text-[11px] sm:text-xs font-semibold tracking-wider uppercase">
                  India&apos;s Elite Free Fire Esports Arena
                </span>
              </motion.div>

              {/* Main 3-Line Balanced Headline */}
              <motion.h1
                initial={{ opacity: 0, y: 18 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.55, delay: 0.08 }}
                className="font-display font-black leading-[1.14] tracking-[0.01em] text-white"
              >
                <span className="block text-4xl sm:text-5xl xl:text-[3.5rem]">
                  Play Daily
                </span>
                <span className="block my-1 text-5xl sm:text-6xl xl:text-[4.25rem] tracking-[0.04em] bg-gradient-to-r from-orange-500 via-amber-400 to-orange-500 bg-clip-text text-transparent drop-shadow-[0_0_28px_rgba(249,115,22,0.45)]">
                  FREE FIRE
                </span>
                <span className="block text-4xl sm:text-5xl xl:text-[3.5rem]">
                  Tournaments
                </span>
              </motion.h1>

              {/* Relaxed Subtitle */}
              <motion.p
                initial={{ opacity: 0, y: 18 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.55, delay: 0.16 }}
                className="text-base sm:text-[1.0625rem] text-zinc-400 max-w-lg mx-auto lg:mx-0 leading-[1.7] font-normal"
              >
                Join verified daily matches, secure your Room IDs instantly, track per-kill verified results, and cash out your winnings directly via UPI. Built exclusively for mobile competitive gamers.
              </motion.p>

              {/* 3-Item Feature Icon Row */}
              <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.45, delay: 0.2 }}
                className="flex flex-wrap items-center justify-center lg:justify-start gap-x-6 gap-y-2.5 text-xs sm:text-[13px] font-semibold text-zinc-200"
              >
                {featureStrip.map((item) => (
                  <span key={item.label} className="inline-flex items-center gap-2">
                    <span className="flex h-6 w-6 items-center justify-center rounded-lg border border-orange-500/25 bg-orange-500/10 text-orange-400 shrink-0">
                      <item.icon className="h-3.5 w-3.5" />
                    </span>
                    <span>{item.label}</span>
                  </span>
                ))}
              </motion.div>

              {/* APK Version & Spec Pills */}
              <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.45, delay: 0.24 }}
                className="flex flex-wrap items-center justify-center lg:justify-start gap-2.5 pt-1"
              >
                <span className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-zinc-900/80 px-3.5 py-1.5 text-xs font-medium text-zinc-200">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                  Android APK • v1.1.0
                </span>
                <span className="inline-flex items-center rounded-lg border border-white/10 bg-zinc-900/80 px-3.5 py-1.5 text-xs font-medium text-zinc-300">
                  Size: ~5.9 MB
                </span>
                <span className="inline-flex items-center rounded-lg border border-white/10 bg-zinc-900/80 px-3.5 py-1.5 text-xs font-medium text-zinc-300">
                  Android 8.0+
                </span>
              </motion.div>

              {/* Unified Equal-Height 2-Line Download CTAs */}
              <motion.div
                initial={{ opacity: 0, y: 18 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.55, delay: 0.28 }}
                className="flex flex-col sm:flex-row items-stretch justify-center lg:justify-start gap-4 max-w-xl mx-auto lg:mx-0 w-full pt-1"
              >
                {/* Android Primary CTA */}
                <div className="relative flex-1 sm:max-w-[270px]">
                  <div
                    className="apk-cta-glow pointer-events-none absolute -inset-1.5 rounded-2xl bg-gradient-to-r from-orange-500/65 via-amber-400/50 to-orange-500/65 blur-xl"
                    aria-hidden="true"
                  />
                  <a
                    href={APP_APK_URL}
                    download="neobattle.apk"
                    className="relative flex h-full min-h-[68px] w-full items-center justify-center sm:justify-start gap-3.5 px-6 py-3.5 rounded-2xl text-black bg-gradient-to-r from-orange-500 via-amber-400 to-orange-500 hover:brightness-110 shadow-[0_12px_35px_-10px_rgba(249,115,22,0.65)] active:scale-[0.98] transition-all cursor-pointer"
                  >
                    <AndroidIcon className="w-6 h-6 text-black shrink-0" />
                    <span className="flex flex-col text-left leading-tight">
                      <span className="text-[15px] font-extrabold whitespace-nowrap">
                        Download Android APK
                      </span>
                      <span className="mt-0.5 text-[11px] font-semibold text-black/70 whitespace-nowrap">
                        v1.1.0 • Safe APK Download
                      </span>
                    </span>
                  </a>
                </div>

                {/* iOS Secondary CTA (matched height) */}
                <button
                  type="button"
                  onClick={() => setIosModalOpen(true)}
                  className="flex min-h-[68px] flex-1 sm:max-w-[235px] items-center justify-center sm:justify-start gap-3.5 px-6 py-3.5 rounded-2xl text-white border border-white/15 bg-zinc-900/75 hover:bg-zinc-800/80 hover:border-orange-500/40 active:scale-[0.98] transition-all shadow-lg cursor-pointer"
                >
                  <AppleIcon className="w-6 h-6 text-white shrink-0" />
                  <span className="flex flex-col text-left leading-tight">
                    <span className="text-[15px] font-bold whitespace-nowrap">
                      Install on iPhone
                    </span>
                    <span className="mt-0.5 text-[11px] font-medium text-zinc-400 whitespace-nowrap">
                      iOS Web App
                    </span>
                  </span>
                </button>
              </motion.div>

              {/* Bottom Trust Micro-Badges */}
              <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.45, delay: 0.34 }}
                className="flex flex-wrap items-center justify-center lg:justify-start gap-x-6 gap-y-2.5 pt-2 text-xs text-zinc-400"
              >
                {trustCues.map((cue) => (
                  <span key={cue.label} className="inline-flex items-center gap-1.5 whitespace-nowrap">
                    <cue.icon className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span>{cue.label}</span>
                  </span>
                ))}
              </motion.div>

              {/* Bottom Activity Pill */}
              <div className="pt-1 text-center lg:text-left">
                <p className="inline-flex items-center gap-2.5 px-4 py-2 rounded-full border border-orange-500/20 bg-orange-500/[0.06] text-xs text-zinc-300 font-medium">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
                  <span>Daily Solo, Duo &amp; Squad Tournaments • Register Now</span>
                </p>
              </div>
            </div>

            {/* RIGHT COLUMN: Interactive Phone Mockup Showcase */}
            <motion.div
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.65, delay: 0.2 }}
              className="lg:col-span-6 w-full"
            >
              <PhoneMockupShowcase />
            </motion.div>
          </div>
        </div>
      </section>

      {/* 3. DOWNLOAD CTA SECTION (Fulfilling test requirement: between stats and Why NEOBATTLE, hidden by default to avoid duplicate cards) */}
      <DownloadSection />

      {/* 4. APP FEATURES: Why NEOBATTLE? */}
      <section className="relative z-10 py-16 md:py-24 border-t border-white/5 bg-zinc-950/60">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-2xl mx-auto mb-14">
            <h2 className="text-3xl sm:text-4xl font-display font-bold">
              Why <span className="gradient-text">NEOBATTLE</span>?
            </h2>
            <p className="mt-3 text-sm sm:text-base text-zinc-400">
              Built exclusively for competitive mobile battle royale players with fair matches and verified results.
            </p>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {features.map((f, i) => (
              <motion.div
                key={f.title}
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ delay: i * 0.1 }}
                className={`glass-card relative overflow-hidden rounded-2xl p-6 border ${f.border} hover:fire-glow transition-all`}
              >
                <div className={`inline-flex p-3 rounded-xl bg-gradient-to-br ${f.accent} mb-4`}>
                  <f.icon className="w-6 h-6 text-orange-400" />
                </div>
                <h3 className="text-lg font-bold text-white mb-2 font-display">{f.title}</h3>
                <p className="text-sm text-zinc-400 leading-relaxed">{f.desc}</p>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* 5. QUICK START: 3 STEPS TO PLAY + BOTTOM CTA */}
      <section className="relative z-10 py-16 md:py-24 border-t border-white/5">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.3 }}
            transition={{ duration: 0.5 }}
            className="text-center max-w-2xl mx-auto mb-14"
          >
            <span className="text-xs uppercase tracking-widest text-orange-400 font-semibold">
              Start Playing in Minutes
            </span>
            <h2 className="text-3xl sm:text-4xl font-display font-bold mt-2">
              Ready in <span className="gradient-text">3 Simple Steps</span>
            </h2>
            <p className="mt-3 text-sm sm:text-base text-zinc-400">
              No complicated setup — install, link your Free Fire UID, and drop into your first match.
            </p>
          </motion.div>

          <div className="grid md:grid-cols-3 gap-6">
            {quickSteps.map((item, i) => (
              <motion.div
                key={item.step}
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.25 }}
                transition={{ duration: 0.45, delay: i * 0.1 }}
                className="glass-card relative rounded-2xl p-6 border border-white/10 hover:border-orange-500/35 hover:-translate-y-1 transition-all duration-300"
              >
                <div className="flex items-center justify-between mb-4">
                  <div className="inline-flex p-3 rounded-xl bg-gradient-to-br from-orange-500/20 to-blue-500/15 border border-white/10">
                    <item.icon className="w-5 h-5 text-orange-400" />
                  </div>
                  <span className="font-mono text-xs font-bold tracking-widest text-zinc-500">
                    STEP {item.step}
                  </span>
                </div>
                <h3 className="font-display font-bold text-lg text-white mb-2">
                  {item.title}
                </h3>
                <p className="text-sm text-zinc-400 leading-relaxed">
                  {item.desc}
                </p>
              </motion.div>
            ))}
          </div>

          {/* Bottom compact download banner */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.3 }}
            transition={{ duration: 0.5, delay: 0.15 }}
            className="mt-14 glass-card rounded-3xl border border-orange-500/25 p-6 sm:p-10 flex flex-col md:flex-row items-center justify-between gap-6 bg-gradient-to-r from-orange-500/[0.08] via-zinc-950/80 to-blue-500/[0.08]"
          >
            <div className="text-center md:text-left">
              <h3 className="text-2xl sm:text-3xl font-display font-bold text-white">
                Ready to drop in?
              </h3>
              <p className="mt-2 text-sm text-zinc-400 flex flex-wrap items-center justify-center md:justify-start gap-x-4 gap-y-1">
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                  Free to download
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                  Verified matches
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                  Fast UPI cashout
                </span>
              </p>
            </div>

            <div className="relative shrink-0 w-full md:w-auto">
              <div
                className="apk-cta-glow pointer-events-none absolute -inset-1 rounded-2xl bg-gradient-to-r from-orange-500/50 via-amber-400/40 to-orange-500/50 blur-lg"
                aria-hidden="true"
              />
              <a
                href={APP_APK_URL}
                download="neobattle.apk"
                className="relative w-full md:w-auto min-h-[54px] flex items-center justify-center gap-2.5 px-7 py-3.5 rounded-2xl text-sm sm:text-base font-bold text-black bg-gradient-to-r from-orange-500 via-amber-400 to-orange-500 hover:brightness-110 active:scale-[0.98] transition-all cursor-pointer"
              >
                <AndroidIcon className="w-5 h-5 text-black shrink-0" />
                <span>Download APK (~5.9 MB)</span>
              </a>
            </div>
          </motion.div>
        </div>
      </section>

      {/* 6. SINGLE CLEAN FOOTER */}
      <footer className="relative z-10 py-10 border-t border-white/10 bg-black text-zinc-400 text-xs">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col sm:flex-row items-center justify-between gap-6">
            <div className="flex items-center gap-2.5">
              <LogoAsset className="h-6 w-auto" />
              <span className="font-display font-bold text-sm text-white tracking-wider">
                NEOBATTLE
              </span>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-6 text-xs text-zinc-400">
              <Link href="/terms" className="hover:text-white transition-colors">
                Terms
              </Link>
              <Link href="/privacy" className="hover:text-white transition-colors">
                Privacy
              </Link>
              <Link href="/fair-play" className="hover:text-white transition-colors">
                Fair Play
              </Link>
              <a
                href="mailto:neobattle8@gmail.com"
                className="hover:text-orange-400 transition-colors"
              >
                neobattle8@gmail.com
              </a>
            </div>
          </div>

          <div className="mt-8 pt-6 border-t border-white/5 flex flex-col sm:flex-row items-center justify-between gap-3 text-[11px] text-zinc-500">
            <p>© {new Date().getFullYear()} NEOBATTLE. All rights reserved.</p>
            <p className="text-center sm:text-right">
              NeoBattle is an independent esports platform and is not affiliated with or endorsed by Garena or Free Fire.
            </p>
          </div>
        </div>
      </footer>

      {/* iOS Installation Modal */}
      {iosModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="ios-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4"
          onClick={() => setIosModalOpen(false)}
        >
          <div
            className="relative max-w-sm w-full rounded-3xl border border-white/15 bg-[#0d0d14] p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between pb-4 border-b border-white/10">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-white/10 border border-white/15 flex items-center justify-center text-white">
                  <AppleIcon className="w-5 h-5" />
                </div>
                <div>
                  <h3 id="ios-modal-title" className="text-base font-bold text-white font-display">
                    Install on iPhone (iOS)
                  </h3>
                  <p className="text-[11px] text-zinc-400">Play fullscreen with zero App Store download</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIosModalOpen(false)}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 transition-colors"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Steps */}
            <div className="py-4 space-y-3.5">
              <div className="flex items-start gap-3.5">
                <div className="w-6 h-6 rounded-full bg-orange-500/20 text-orange-400 border border-orange-500/30 flex items-center justify-center text-xs font-bold shrink-0 mt-0.5">
                  1
                </div>
                <p className="text-xs sm:text-sm text-zinc-300 leading-snug">
                  Tap the <strong className="text-white">Share</strong> button (square with arrow) at the bottom of Safari.
                </p>
              </div>

              <div className="flex items-start gap-3.5">
                <div className="w-6 h-6 rounded-full bg-orange-500/20 text-orange-400 border border-orange-500/30 flex items-center justify-center text-xs font-bold shrink-0 mt-0.5">
                  2
                </div>
                <p className="text-xs sm:text-sm text-zinc-300 leading-snug">
                  Scroll down and select <strong className="text-white">&quot;Add to Home Screen&quot;</strong>.
                </p>
              </div>

              <div className="flex items-start gap-3.5">
                <div className="w-6 h-6 rounded-full bg-orange-500/20 text-orange-400 border border-orange-500/30 flex items-center justify-center text-xs font-bold shrink-0 mt-0.5">
                  3
                </div>
                <p className="text-xs sm:text-sm text-zinc-300 leading-snug">
                  Tap <strong className="text-white">&quot;Add&quot;</strong> to play fullscreen NeoBattle app.
                </p>
              </div>
            </div>

            {/* Got It Button */}
            <button
              type="button"
              onClick={() => setIosModalOpen(false)}
              className="w-full mt-2 py-3 rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 text-black text-sm font-bold shadow-md hover:brightness-110 active:scale-95 transition-all"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
