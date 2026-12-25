'use client';

import { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import axios from 'axios';
import { motion } from 'framer-motion';
import { Mail, Lock, User, Phone, AlertCircle, CheckCircle, XCircle, Loader2 } from 'lucide-react';
import LogoAsset from '@/components/LogoAsset';
import { authApi } from '@/lib/services';
import { getErrorMessage } from '@/lib/api';

const USERNAME_REGEX = /^[a-zA-Z0-9]+$/;
const INDIAN_PHONE_REGEX = /^[6-9]\d{9}$/;

function normalizePhoneInput(raw: string): string {
  const cleaned = raw.replace(/[\s\-()]/g, '');
  if (cleaned.startsWith('+91')) return cleaned.slice(3);
  if (cleaned.length === 12 && cleaned.startsWith('91')) return cleaned.slice(2);
  if (cleaned.length === 11 && cleaned.startsWith('0')) return cleaned.slice(1);
  return cleaned;
}

export default function RegisterPage() {
  const router = useRouter();
  const [form, setForm] = useState({ phone: '', email: '', username: '', password: '', displayName: '' });
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<{ phone?: string; email?: string; username?: string }>({});
  const [loading, setLoading] = useState(false);
  const [usernameStatus, setUsernameStatus] = useState<'idle' | 'checking' | 'available' | 'taken' | 'invalid'>('idle');
  const debounceRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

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

  const normalizedPhone = normalizePhoneInput(form.phone);
  const isPhoneValid = INDIAN_PHONE_REGEX.test(normalizedPhone);
  const showPhoneFormatError = form.phone.trim().length > 0 && !isPhoneValid;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setFieldErrors({});

    if (!isPhoneValid) {
      setFieldErrors({ phone: 'Please enter a valid 10-digit Indian mobile number' });
      return;
    }

    setLoading(true);
    try {
      await authApi.register({
        phone: normalizedPhone,
        email: form.email.trim().toLowerCase(),
        username: form.username.trim(),
        password: form.password,
        displayName: form.displayName.trim() || undefined,
      });
      router.push('/dashboard');
    } catch (err) {
      const message = getErrorMessage(err);
      setError(message);

      if (axios.isAxiosError(err) && err.response?.status === 409) {
        const field = err.response.data?.field as string | undefined;
        const lowerMsg = message.toLowerCase();
        if (field === 'phone' || lowerMsg.includes('phone')) {
          setFieldErrors({ phone: message });
        } else if (field === 'email' || lowerMsg.includes('email')) {
          setFieldErrors({ email: message });
        } else if (field === 'username' || lowerMsg.includes('username')) {
          setFieldErrors({ username: message });
          setUsernameStatus('taken');
        }
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-4rem)] flex items-center justify-center px-4 py-12">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="w-full max-w-md"
      >
        <div className="text-center mb-8">
          <LogoAsset className="h-10 w-auto mx-auto mb-4" />
          <h1 className="text-2xl font-display font-bold text-white">Join the Arena</h1>
          <p className="text-zinc-400 mt-2">Create your NEOBATTLE warrior account</p>
        </div>

        <form onSubmit={handleSubmit} className="glass-card rounded-2xl p-8 space-y-5">
          {error && (
            <div className="flex items-center gap-2 p-3 rounded-lg bg-red-500/10 text-red-400 text-sm">
              <AlertCircle className="w-4 h-4 shrink-0" />
              {error}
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
                className="input-field w-full pl-10 pr-10 py-3 rounded-lg text-white"
                placeholder="alphanumeric username"
                required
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
            <label className="block text-sm font-medium text-zinc-400 mb-2">Phone Number</label>
            <div className="relative">
              <Phone className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-500" />
              <input
                type="tel"
                inputMode="numeric"
                autoComplete="tel-national"
                maxLength={14}
                value={form.phone}
                onChange={(e) => {
                  const cleaned = e.target.value.replace(/[^\d+\s\-()]/g, '');
                  setForm({ ...form, phone: cleaned });
                  if (fieldErrors.phone) setFieldErrors({ ...fieldErrors, phone: undefined });
                }}
                className="input-field w-full pl-10 pr-4 py-3 rounded-lg text-white"
                placeholder="10-digit mobile number"
                required
              />
            </div>
            {(showPhoneFormatError || fieldErrors.phone) && (
              <p className="mt-1 text-xs text-red-400">
                {fieldErrors.phone || 'Please enter a valid 10-digit Indian mobile number'}
              </p>
            )}
          </div>

          <div>
            <label className="block text-sm font-medium text-zinc-400 mb-2">Email</label>
            <div className="relative">
              <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-500" />
              <input
                type="email"
                autoComplete="email"
                value={form.email}
                onChange={(e) => {
                  setForm({ ...form, email: e.target.value });
                  if (fieldErrors.email) setFieldErrors({ ...fieldErrors, email: undefined });
                }}
                className="input-field w-full pl-10 pr-4 py-3 rounded-lg text-white"
                placeholder="you@example.com"
                required
              />
            </div>
            {fieldErrors.email && (
              <p className="mt-1 text-xs text-red-400">{fieldErrors.email}</p>
            )}
          </div>

          <div>
            <label className="block text-sm font-medium text-zinc-400 mb-2">Password</label>
            <div className="relative">
              <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-500" />
              <input
                type="password"
                autoComplete="new-password"
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                className="input-field w-full pl-10 pr-4 py-3 rounded-lg text-white"
                placeholder="Min 8 chars, upper, lower, number"
                required
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading || usernameStatus !== 'available' || !isPhoneValid}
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
