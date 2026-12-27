'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import axios from 'axios';
import { motion } from 'framer-motion';
import { Mail, Lock, KeyRound, AlertCircle, CheckCircle, Loader2, ArrowLeft } from 'lucide-react';
import LogoAsset from '@/components/LogoAsset';
import { authApi } from '@/lib/services';
import { getErrorMessage } from '@/lib/api';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const OTP_REGEX = /^\d{6}$/;

export default function ForgotPasswordPage() {
  const router = useRouter();
  const [step, setStep] = useState<1 | 2>(1);
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [loading, setLoading] = useState(false);
  const [sendingOtp, setSendingOtp] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((prev) => Math.max(0, prev - 1)), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  const handleSendOtp = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setError('');
    setSuccess('');

    const normalizedEmail = email.trim().toLowerCase();
    if (!EMAIL_REGEX.test(normalizedEmail)) {
      setError('Please enter a valid email address.');
      return;
    }

    setSendingOtp(true);
    try {
      const res = await authApi.sendOtp({ email: normalizedEmail, purpose: 'RESET_PASSWORD' });
      setEmail(normalizedEmail);
      setStep(2);
      setCooldown(60);
      setSuccess(res.message || 'If an account exists with this email, a reset OTP has been sent.');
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

    const cleanedOtp = otp.trim();
    if (!OTP_REGEX.test(cleanedOtp)) {
      setError('Please enter a valid 6-digit OTP code.');
      return;
    }

    setLoading(true);
    try {
      const res = await authApi.resetPassword({
        email: email.trim().toLowerCase(),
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
              ? 'Enter your email to receive a 6-digit reset OTP'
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
            <form onSubmit={handleSendOtp} className="space-y-5">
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

              <button
                type="submit"
                disabled={sendingOtp || cooldown > 0}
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
            <form onSubmit={handleResetPassword} className="space-y-5">
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="block text-sm font-medium text-zinc-400">Email Address</label>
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
                </div>
                <input
                  type="email"
                  value={email}
                  readOnly
                  className="input-field w-full px-4 py-3 rounded-lg text-zinc-400 bg-white/[0.02]"
                />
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
                    type="password"
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="input-field w-full pl-10 pr-4 py-3 rounded-lg text-white"
                    placeholder="Min 8 chars, upper, lower, number"
                    required
                  />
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
            <Link href="/login" className="inline-flex items-center gap-1.5 text-fire-400 hover:text-fire-300 font-medium">
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to Sign In
            </Link>
          </p>
        </div>
      </motion.div>
    </div>
  );
}
