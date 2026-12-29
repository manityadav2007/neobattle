'use client';

import { Suspense, useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import axios from 'axios';
import { motion } from 'framer-motion';
import { Mail, Lock, KeyRound, AlertCircle, CheckCircle, Loader2, ArrowLeft, Eye, EyeOff } from 'lucide-react';
import LogoAsset from '@/components/LogoAsset';
import { useAuth } from '@/hooks/useAuth';
import { authApi } from '@/lib/services';
import { getErrorMessage } from '@/lib/api';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const OTP_REGEX = /^\d{6}$/;

function ForgotPasswordContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, loading: authLoading } = useAuth();

  const carriedEmail = (searchParams?.get('email') || '').trim().toLowerCase();
  const lockedEmail = user?.email
    ? user.email.trim().toLowerCase()
    : EMAIL_REGEX.test(carriedEmail)
      ? carriedEmail
      : '';
  const isEmailLocked = Boolean(lockedEmail);

  const [step, setStep] = useState<1 | 2>(1);
  const [email, setEmail] = useState(lockedEmail);
  const [otp, setOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [loading, setLoading] = useState(false);
  const [sendingOtp, setSendingOtp] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  // Sync locked email whenever logged-in user or query param resolves
  useEffect(() => {
    if (lockedEmail) {
      setEmail(lockedEmail);
    }
  }, [lockedEmail]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((prev) => Math.max(0, prev - 1)), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  const handleSendOtp = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setError('');
    setSuccess('');

    const targetEmail = (lockedEmail || email).trim().toLowerCase();
    if (!EMAIL_REGEX.test(targetEmail)) {
      setError('Please enter a valid email address.');
      return;
    }

    setSendingOtp(true);
    try {
      const res = await authApi.sendOtp({ email: targetEmail, purpose: 'RESET_PASSWORD' });
      setEmail(targetEmail);
      setStep(2);
      setCooldown(60);
      setSuccess(res.message || 'Reset OTP sent to your registered email address.');
    } catch (err) {
      setError(getErrorMessage(err));
      if (axios.isAxiosError(err) && err.response?.status === 429 && typeof err.response.data?.retryAfter === 'number') {
        setCooldown(err.response.data.retryAfter);
      }
    } finally {
      setSendingOtp(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    const targetEmail = (lockedEmail || email).trim().toLowerCase();
    const cleanedOtp = otp.trim();
    if (!OTP_REGEX.test(cleanedOtp)) {
      setError('Please enter a valid 6-digit OTP code.');
      return;
    }

    setLoading(true);
    try {
      const res = await authApi.resetPassword({
        email: targetEmail,
        otp: cleanedOtp,
        newPassword,
      });
      setSuccess(res.message || 'Password reset successful! Redirecting to login...');
      setTimeout(() => {
        router.push('/login');
      }, 1500);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex items-start justify-center px-4 pt-4 pb-10 sm:pt-8">
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        className="w-full max-w-md"
      >
        <div className="text-center mb-6">
          <LogoAsset className="h-10 w-auto mx-auto mb-3" />
          <h1 className="text-2xl font-display font-bold text-white">Reset Password</h1>
          <p className="text-zinc-400 mt-1.5 text-sm">
            {step === 1
              ? 'We will send a 6-digit reset OTP to your registered email'
              : 'Enter the OTP sent to your email and your new password'}
          </p>
        </div>

        <div className="glass-card rounded-2xl p-6 sm:p-8 space-y-5">
          {error && (
            <div className="flex items-center gap-2 p-3 rounded-lg bg-red-500/10 text-red-400 text-sm">
              <AlertCircle className="w-4 h-4 shrink-0" />
              {error}
            </div>
          )}

          {success && (
            <div className="flex items-center gap-2 p-3 rounded-lg bg-green-500/10 text-green-400 text-sm">
              <CheckCircle className="w-4 h-4 shrink-0" />
              {success}
            </div>
          )}

          {step === 1 ? (
            <form onSubmit={handleSendOtp} noValidate className="space-y-5">
              <div>
                <label className="block text-sm font-medium text-zinc-400 mb-2">
                  {isEmailLocked ? 'Registered Email Address' : 'Email Address'}
                </label>
                <div className="relative">
                  <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-500" />
                  <input
                    type="email"
                    autoComplete="email"
                    value={lockedEmail || email}
                    readOnly={isEmailLocked}
                    disabled={authLoading && !email}
                    onChange={(e) => {
                      if (!isEmailLocked) setEmail(e.target.value);
                    }}
                    className={`input-field w-full pl-10 pr-10 py-3 rounded-lg ${
                      isEmailLocked ? 'text-zinc-300 bg-white/[0.03] cursor-not-allowed' : 'text-white'
                    }`}
                    placeholder="you@example.com"
                    required
                  />
                  {isEmailLocked && (
                    <Lock className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-500" aria-label="Locked" />
                  )}
                </div>
                {isEmailLocked && (
                  <p className="mt-1.5 text-xs text-zinc-400">
                    The OTP will be sent to your registered email address.
                  </p>
                )}
              </div>

              <button
                type="submit"
                disabled={sendingOtp || cooldown > 0 || (authLoading && !email)}
                className="btn-fire w-full py-3 rounded-lg font-semibold text-white disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {sendingOtp ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                <span>
                  {sendingOtp
                    ? 'Sending OTP...'
                    : cooldown > 0
                      ? `Wait ${cooldown}s`
                      : 'Send Reset OTP'}
                </span>
              </button>
            </form>
          ) : (
            <form onSubmit={handleResetPassword} noValidate className="space-y-5">
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="block text-sm font-medium text-zinc-400">Registered Email Address</label>
                  {!isEmailLocked && (
                    <button
                      type="button"
                      onClick={() => {
                        setStep(1);
                        setError('');
                        setSuccess('');
                      }}
                      className="text-xs text-fire-400 hover:text-fire-300 font-medium"
                    >
                      Change
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-500" />
                  <input
                    type="email"
                    value={lockedEmail || email}
                    readOnly
                    className="input-field w-full pl-10 pr-10 py-3 rounded-lg text-zinc-300 bg-white/[0.03] cursor-not-allowed"
                  />
                  <Lock className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-500" aria-label="Locked" />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="block text-sm font-medium text-zinc-400">6-Digit OTP</label>
                  <button
                    type="button"
                    onClick={() => handleSendOtp()}
                    disabled={sendingOtp || cooldown > 0}
                    className="text-xs text-fire-400 hover:text-fire-300 font-medium disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {sendingOtp ? 'Sending...' : cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend OTP'}
                  </button>
                </div>
                <div className="relative">
                  <KeyRound className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-500" />
                  <input
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    value={otp}
                    onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    className="input-field w-full pl-10 pr-4 py-3 rounded-lg text-white tracking-[0.25em] font-mono"
                    placeholder="6-digit code"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-zinc-400 mb-2">New Password</label>
                <div className="relative">
                  <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-500" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="input-field w-full pl-10 pr-11 py-3 rounded-lg text-white"
                    placeholder="Min 8 chars, upper, lower, number"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white transition-colors"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading || !OTP_REGEX.test(otp.trim())}
                className="btn-fire w-full py-3 rounded-lg font-semibold text-white disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                <span>{loading ? 'Resetting password...' : 'Reset Password'}</span>
              </button>
            </form>
          )}

          <p className="text-center text-sm text-zinc-400 pt-1">
            <Link href={user ? '/settings' : '/login'} className="inline-flex items-center gap-1.5 text-fire-400 hover:text-fire-300 font-medium">
              <ArrowLeft className="w-3.5 h-3.5" />
              {user ? 'Back to Settings' : 'Back to Sign In'}
            </Link>
          </p>
        </div>
      </motion.div>
    </div>
  );
}

export default function ForgotPasswordPage() {
  return (
    <Suspense
      fallback={
        <div className="flex justify-center py-16">
          <Loader2 className="w-8 h-8 text-fire-400 animate-spin" />
        </div>
      }
    >
      <ForgotPasswordContent />
    </Suspense>
  );
}
