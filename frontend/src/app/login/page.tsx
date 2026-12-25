'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { motion } from 'framer-motion';
import { Mail, Lock, AlertCircle } from 'lucide-react';
import LogoAsset from '@/components/LogoAsset';
import { authApi } from '@/lib/services';
import { getErrorMessage, isAuthenticated } from '@/lib/api';

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const params =
      typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;

    if (isAuthenticated()) {
      router.replace(params?.get('from') === 'admin' ? '/admin' : '/dashboard');
      return;
    }

    if (params) {
      const urlError = params.get('error');
      if (urlError) {
        if (urlError === 'auth_failed') {
          setError('Authentication failed. Please try again.');
        } else {
          setError(`Login failed (${urlError}). Please try again.`);
        }
      }
    }
  }, [router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      await authApi.login({ email: email.trim().toLowerCase(), password });
      const params =
        typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
      const dest = params?.get('from') === 'admin' ? '/admin' : '/dashboard';
      router.push(dest);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-4rem)] flex items-center justify-center px-4">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="w-full max-w-md"
      >
        <div className="text-center mb-8">
          <LogoAsset className="h-10 w-auto mx-auto mb-4" />
          <h1 className="text-2xl font-display font-bold text-white">Welcome Back</h1>
          <p className="text-zinc-400 mt-2">Sign in to your NEOBATTLE account</p>
        </div>

        <form onSubmit={handleSubmit} className="glass-card rounded-2xl p-8 space-y-5">
          {error && (
            <div className="flex items-center gap-2 p-3 rounded-lg bg-red-500/10 text-red-400 text-sm">
              <AlertCircle className="w-4 h-4 shrink-0" />
              {error}
            </div>
          )}

          <div>
            <label className="block text-sm font-medium text-zinc-400 mb-2">Email Address</label>
            <div className="relative">
              <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-500" />
              <input
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="input-field w-full pl-10 pr-4 py-3 rounded-lg text-white"
                placeholder="you@example.com"
                required
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="block text-sm font-medium text-zinc-400">Password</label>
              <Link href="/forgot-password" className="text-xs text-fire-400 hover:text-fire-300 font-medium">
                Forgot password?
              </Link>
            </div>
            <div className="relative">
              <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-500" />
              <input
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="input-field w-full pl-10 pr-4 py-3 rounded-lg text-white"
                placeholder="••••••••"
                required
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="btn-fire w-full py-3 rounded-lg font-semibold text-white disabled:opacity-50"
          >
            {loading ? 'Signing in...' : 'Sign In'}
          </button>

          <p className="text-center text-sm text-zinc-400">
            No account?{' '}
            <Link href="/register" className="text-fire-400 hover:text-fire-300 font-medium">
              Create one
            </Link>
          </p>
        </form>
      </motion.div>
    </div>
  );
}
