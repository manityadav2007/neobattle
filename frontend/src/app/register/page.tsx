'use client';

import { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import axios from 'axios';
import { motion } from 'framer-motion';
import { Mail, Lock, User, KeyRound, AlertCircle, CheckCircle, XCircle, Loader2, Eye, EyeOff } from 'lucide-react';
import LogoAsset from '@/components/LogoAsset';
import { authApi } from '@/lib/services';
import { getErrorMessage } from '@/lib/api';

const USERNAME_REGEX = /^[a-zA-Z0-9]+$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const OTP_REGEX = /^\d{6}$/;

export default function RegisterPage() {
  const router = useRouter();
  const [form, setForm] = useState({ email: '', otp: '', username: '', password: '', displayName: '' });
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [otpSuccess, setOtpSuccess] = useState('');
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; otp?: string; username?: string; password?: string }>({});
  const [loading, setLoading] = useState(false);
  const [sendingOtp, setSendingOtp] = useState(false);
  const [otpCooldown, setOtpCooldown] = useState(0);
  const [otpSent, setOtpSent] = useState(false);
  const [usernameStatus, setUsernameStatus] = useState<'idle' | 'checking' | 'available' | 'taken' | 'invalid'>('idle');
  const debounceRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    if (otpCooldown <= 0) return;
    const timer = setTimeout(() => setOtpCooldown((prev) => Math.max(0, prev - 1)), 1000);
    return () => clearTimeout(timer);
  }, [otpCooldown]);

  useEffect(() => {
    const { username } = form;
    if (debounceRef.current) clearTimeout(debounceRef.current);

    if (!username) {
      setUsernameStatus('idle');
      return;
    }
    if (!USERNAME_REGEX.test(username) || username.length < 3) {
      setUsernameStatus('invalid');
      return;
    }

    setUsernameStatus('checking');
    debounceRef.current = setTimeout(async () => {
      try {
        const res = await authApi.checkUsername(username);
        setUsernameStatus(res.data?.available ? 'available' : 'taken');
      } catch {
        setUsernameStatus('idle');
      }
    }, 400);

    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [form.username]);

  const handleSendOtp = async () => {
    const normalizedEmail = form.email.trim().toLowerCase();
    setError('');
    setOtpSuccess('');
    setFieldErrors((prev) => ({ ...prev, email: undefined, otp: undefined }));

    if (!EMAIL_REGEX.test(normalizedEmail)) {
      setFieldErrors((prev) => ({ ...prev, email: 'Please enter a valid email address first' }));
      return;
    }

    setSendingOtp(true);
    try {
      const res = await authApi.sendOtp({ email: normalizedEmail, purpose: 'SIGNUP' });
      setOtpSent(true);
      setOtpCooldown(60);
      setOtpSuccess(res.message || 'Verification OTP sent to your email.');
    } catch (err) {
      const message = getErrorMessage(err);
      setError(message);
      if (axios.isAxiosError(err)) {
        if (err.response?.status === 409) {
          setFieldErrors((prev) => ({ ...prev, email: message }));
        } else if (err.response?.status === 429 && typeof err.response.data?.retryAfter === 'number') {
          setOtpCooldown(err.response.data.retryAfter);
        }
      }
    } finally {
      setSendingOtp(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setFieldErrors({});

    const nextErrors: { username?: string; email?: string; otp?: string; password?: string } = {};
    if (!form.username.trim()) {
      nextErrors.username = 'Please choose a username.';
    } else if (usernameStatus === 'invalid') {
      nextErrors.username = 'Letters and numbers only, 3-20 characters.';
    } else if (usernameStatus === 'taken') {
      nextErrors.username = 'This username is already taken.';
    }
    const trimmedEmail = form.email.trim().toLowerCase();
    if (!trimmedEmail) {
      nextErrors.email = 'Please enter your email address.';
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      nextErrors.email = 'Please enter a valid email address.';
    }
    const cleanedOtp = form.otp.trim();
    if (!OTP_REGEX.test(cleanedOtp)) {
      nextErrors.otp = 'Please enter the 6-digit OTP sent to your email.';
    }
    if (!form.password) {
      nextErrors.password = 'Please create a password.';
    } else if (form.password.length < 8) {
      nextErrors.password = 'Password must be at least 8 characters.';
    }
    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      return;
    }

    setLoading(true);
    try {
      await authApi.register({
        email: trimmedEmail,
        otp: cleanedOtp,
        username: form.username.trim(),
        password: form.password,
        displayName: form.displayName.trim() || undefined,
      });
      router.push('/dashboard');
    } catch (err) {
      const message = getErrorMessage(err);
      setError(message);

      if (axios.isAxiosError(err)) {
        const field = err.response?.data?.field as string | undefined;
        const lowerMsg = message.toLowerCase();
        if (err.response?.status === 409) {
          if (field === 'email' || lowerMsg.includes('email')) {
            setFieldErrors({ email: message });
          } else if (field === 'username' || lowerMsg.includes('username')) {
            setFieldErrors({ username: message });
            setUsernameStatus('taken');
          }
        } else if (field === 'otp' || lowerMsg.includes('otp')) {
          setFieldErrors({ otp: message });
        }
      }
    } finally {
      setLoading(false);
    }
  };

  const isOtpValid = OTP_REGEX.test(form.otp.trim());

  return (
    <div className="flex items-start justify-center px-4 pt-4 pb-10 sm:pt-8">
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        className="w-full max-w-md"
      >
        <div className="text-center mb-6">
          <LogoAsset className="h-10 w-auto mx-auto mb-3" />
          <h1 className="text-2xl font-display font-bold text-white">Join the Arena</h1>
          <p className="text-zinc-400 mt-1.5 text-sm">Create your NEOBATTLE warrior account</p>
        </div>

        <form onSubmit={handleSubmit} noValidate className="glass-card rounded-2xl p-6 sm:p-8 space-y-5">
          {error && (
            <div className="flex items-center gap-2 p-3 rounded-lg bg-red-500/10 text-red-400 text-sm">
              <AlertCircle className="w-4 h-4 shrink-0" />
              {error}
            </div>
          )}

          {otpSuccess && (
            <div className="flex items-center gap-2 p-3 rounded-lg bg-green-500/10 text-green-400 text-sm">
              <CheckCircle className="w-4 h-4 shrink-0" />
              {otpSuccess}
            </div>
          )}

          <div>
            <label className="block text-sm font-medium text-zinc-400 mb-2">Display Name</label>
            <div className="relative">
              <User className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-500" />
              <input
                type="text"
                value={form.displayName}
                onChange={(e) => setForm({ ...form, displayName: e.target.value })}
                className="input-field w-full pl-10 pr-4 py-3 rounded-lg text-white"
                placeholder="Your gamer tag"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-zinc-400 mb-2">Username</label>
            <div className="relative">
              <User className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-500" />
              <input
                type="text"
                value={form.username}
                onChange={(e) => {
                  setForm({ ...form, username: e.target.value });
                  if (fieldErrors.username) setFieldErrors({ ...fieldErrors, username: undefined });
                }}
                className={`input-field w-full pl-10 pr-10 py-3 rounded-lg text-white ${
                  fieldErrors.username || usernameStatus === 'taken' || usernameStatus === 'invalid'
                    ? 'border border-red-500/60 focus:border-red-400'
                    : ''
                }`}
                placeholder="alphanumeric username"
              />
              <span className="absolute right-3 top-1/2 -translate-y-1/2">
                {usernameStatus === 'checking' && <Loader2 className="w-4 h-4 text-zinc-400 animate-spin" />}
                {usernameStatus === 'available' && <CheckCircle className="w-4 h-4 text-green-400" />}
                {usernameStatus === 'taken' && <XCircle className="w-4 h-4 text-red-400" />}
                {usernameStatus === 'invalid' && <XCircle className="w-4 h-4 text-red-400" />}
              </span>
            </div>
            {usernameStatus === 'invalid' && (
              <p className="mt-1 text-xs text-red-400">Letters and numbers only, 3-20 characters</p>
            )}
            {(usernameStatus === 'taken' || fieldErrors.username) && (
              <p className="mt-1 text-xs text-red-400">{fieldErrors.username || 'This username is already taken'}</p>
            )}
          </div>

          <div>
            <label className="block text-sm font-medium text-zinc-400 mb-2">Email</label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-500" />
                <input
                  type="email"
                  autoComplete="email"
                  value={form.email}
                  onChange={(e) => {
                    setForm({ ...form, email: e.target.value });
                    if (fieldErrors.email) setFieldErrors({ ...fieldErrors, email: undefined });
                  }}
                  className={`input-field w-full pl-10 pr-4 py-3 rounded-lg text-white ${
                    fieldErrors.email ? 'border border-red-500/60 focus:border-red-400' : ''
                  }`}
                  placeholder="you@example.com"
                />
              </div>
              <button
                type="button"
                onClick={handleSendOtp}
                disabled={sendingOtp || otpCooldown > 0 || !form.email.trim()}
                className="shrink-0 px-3.5 py-3 rounded-lg border border-fire-500/40 bg-fire-500/10 hover:bg-fire-500/20 text-xs font-semibold text-fire-300 transition-colors disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
              >
                {sendingOtp ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : otpCooldown > 0 ? (
                  `${otpCooldown}s`
                ) : otpSent ? (
                  'Resend OTP'
                ) : (
                  'Send OTP'
                )}
              </button>
            </div>
            {fieldErrors.email && (
              <p className="mt-1 text-xs text-red-400">{fieldErrors.email}</p>
            )}
          </div>

          <div>
            <label className="block text-sm font-medium text-zinc-400 mb-2">Email OTP</label>
            <div className="relative">
              <KeyRound className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-500" />
              <input
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                value={form.otp}
                onChange={(e) => {
                  const digits = e.target.value.replace(/\D/g, '').slice(0, 6);
                  setForm({ ...form, otp: digits });
                  if (fieldErrors.otp) setFieldErrors({ ...fieldErrors, otp: undefined });
                }}
                className={`input-field w-full pl-10 pr-4 py-3 rounded-lg text-white tracking-[0.25em] font-mono ${
                  fieldErrors.otp ? 'border border-red-500/60 focus:border-red-400' : ''
                }`}
                placeholder="6-digit code"
              />
            </div>
            {fieldErrors.otp && (
              <p className="mt-1.5 flex items-center gap-1.5 text-xs text-red-400">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{fieldErrors.otp}</span>
              </p>
            )}
          </div>

          <div>
            <label className="block text-sm font-medium text-zinc-400 mb-2">Password</label>
            <div className="relative">
              <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-500" />
              <input
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                value={form.password}
                onChange={(e) => {
                  setForm({ ...form, password: e.target.value });
                  if (fieldErrors.password) setFieldErrors({ ...fieldErrors, password: undefined });
                }}
                className={`input-field w-full pl-10 pr-11 py-3 rounded-lg text-white ${
                  fieldErrors.password ? 'border border-red-500/60 focus:border-red-400' : ''
                }`}
                placeholder="Min 8 chars, upper, lower, number"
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
            {fieldErrors.password && (
              <p className="mt-1.5 flex items-center gap-1.5 text-xs text-red-400">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{fieldErrors.password}</span>
              </p>
            )}
          </div>

          <button
            type="submit"
            disabled={loading || usernameStatus !== 'available' || !isOtpValid}
            className="btn-fire w-full py-3 rounded-lg font-semibold text-white disabled:opacity-50"
          >
            {loading ? 'Creating account...' : 'Create Account'}
          </button>

          <p className="text-center text-sm text-zinc-400">
            Already have an account?{' '}
            <Link href="/login" className="text-fire-400 hover:text-fire-300 font-medium">
              Sign in
            </Link>
          </p>
        </form>
      </motion.div>
    </div>
  );
}
