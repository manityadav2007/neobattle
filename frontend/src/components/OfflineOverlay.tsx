'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

const HEALTH_TIMEOUT_MS = 5000;

async function checkConnectivity(signal?: AbortSignal): Promise<boolean> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), HEALTH_TIMEOUT_MS);

  const onExternalAbort = () => controller.abort();
  signal?.addEventListener('abort', onExternalAbort, { once: true });

  try {
    const res = await fetch('/api/health', {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal,
    });
    // Any HTTP response (including 503 degraded DB) proves the device reached the server.
    return res.status > 0;
  } catch {
    return false;
  } finally {
    clearTimeout(timeoutId);
    signal?.removeEventListener('abort', onExternalAbort);
  }
}

export default function OfflineOverlay() {
  const [isOffline, setIsOffline] = useState(false);
  const [checking, setChecking] = useState(false);
  const [stillOffline, setStillOffline] = useState(false);

  const startedOfflineRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const initialOffline = !navigator.onLine;
    if (initialOffline) {
      startedOfflineRef.current = true;
      setIsOffline(true);
    }

    const handleOffline = () => {
      abortRef.current?.abort();
      setChecking(false);
      setStillOffline(false);
      setIsOffline(true);
    };

    const handleOnline = async () => {
      // Immediately clear overlay so we never leave the user on a stuck black screen.
      setIsOffline(false);
      setStillOffline(false);
      setChecking(false);

      if (startedOfflineRef.current) {
        abortRef.current?.abort();
        const controller = new AbortController();
        abortRef.current = controller;

        const reachable = await checkConnectivity(controller.signal);
        if (controller.signal.aborted) return;

        if (reachable) {
          startedOfflineRef.current = false;
          window.location.reload();
        } else if (!navigator.onLine) {
          setIsOffline(true);
        }
      }
    };

    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);

    return () => {
      abortRef.current?.abort();
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
    };
  }, []);

  const handleRetry = useCallback(async () => {
    if (checking) return;

    setChecking(true);
    setStillOffline(false);

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    const reachable = await checkConnectivity(controller.signal);
    if (controller.signal.aborted) return;

    if (reachable) {
      startedOfflineRef.current = false;
      setIsOffline(false);
      setChecking(false);
      window.location.reload();
      return;
    }

    setChecking(false);
    setStillOffline(true);
  }, [checking]);

  if (!isOffline) {
    return null;
  }

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-live="assertive"
      aria-labelledby="offline-overlay-title"
      aria-describedby="offline-overlay-desc"
      className="fixed inset-0 z-[100000] flex flex-col items-center justify-center bg-black text-white px-6 py-8 overflow-y-auto select-none safe-top safe-bottom"
    >
      {/* Subtle NeoBattle ambient glow */}
      <div
        className="pointer-events-none fixed inset-0 opacity-40"
        style={{
          background:
            'radial-gradient(circle at 50% 35%, rgba(59, 130, 246, 0.16) 0%, rgba(249, 115, 22, 0.1) 42%, rgba(0, 0, 0, 0) 72%)',
        }}
        aria-hidden="true"
      />

      <div className="relative z-10 flex flex-col items-center text-center max-w-sm w-full">
        {/* Inline SVG Offline Icon — never depends on external network requests */}
        <div className="relative mb-6 flex items-center justify-center">
          <div className="absolute w-24 h-24 rounded-full bg-fire-500/15 blur-xl pointer-events-none" />
          <div className="relative flex items-center justify-center w-20 h-20 rounded-2xl border border-white/10 bg-[#12121a]/90 shadow-lg">
            <svg
              width="40"
              height="40"
              viewBox="0 0 24 24"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              aria-hidden="true"
              className="text-fire-400"
            >
              <path
                d="M2 8.82C4.35 6.72 7.12 5.36 10.05 4.82"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                opacity="0.45"
              />
              <path
                d="M16.72 5.56C18.67 6.26 20.46 7.36 22 8.82"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d="M5 12.86C6.9 11.16 9.3 10.17 11.84 10.01"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                opacity="0.45"
              />
              <path
                d="M16.34 10.97C17.34 11.46 18.24 12.09 19 12.86"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d="M8.5 16.43C9.49 15.53 10.74 15.03 12.04 15.03C13.34 15.03 14.59 15.53 15.58 16.43"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <circle cx="12" cy="20" r="1.25" fill="currentColor" />
              <line
                x1="3"
                y1="3"
                x2="21"
                y2="21"
                stroke="#60a5fa"
                strokeWidth="2"
                strokeLinecap="round"
              />
            </svg>
          </div>
        </div>

        <h2
          id="offline-overlay-title"
          className="text-2xl sm:text-3xl font-display font-bold text-white tracking-wide"
        >
          No Internet Connection
        </h2>

        <p
          id="offline-overlay-desc"
          className="mt-3 text-sm text-zinc-400 leading-relaxed max-w-xs"
        >
          Please check your internet connection and try again.
        </p>

        {stillOffline && (
          <p className="mt-3 text-xs text-fire-400" role="status">
            Still offline. Please check your Wi-Fi or mobile data.
          </p>
        )}

        <button
          type="button"
          onClick={handleRetry}
          disabled={checking}
          className="mt-7 w-full btn-fire inline-flex items-center justify-center gap-2 py-3.5 px-6 rounded-xl text-sm font-bold text-white active:scale-[0.985] disabled:opacity-70 disabled:cursor-wait cursor-pointer"
        >
          {checking && (
            <svg
              className="w-4 h-4 animate-spin"
              viewBox="0 0 24 24"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              aria-hidden="true"
            >
              <circle
                cx="12"
                cy="12"
                r="10"
                stroke="currentColor"
                strokeOpacity="0.25"
                strokeWidth="3"
              />
              <path
                d="M22 12A10 10 0 0 0 12 2"
                stroke="currentColor"
                strokeWidth="3"
                strokeLinecap="round"
              />
            </svg>
          )}
          <span>{checking ? 'Checking...' : 'Retry'}</span>
        </button>
      </div>
    </div>
  );
}
