'use client';

import { useState } from 'react';
import { motion } from 'framer-motion';
import {
  Banknote, AlertCircle, CheckCircle, ArrowLeft, Loader2, Search,
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { adjustWalletApi, formatCurrency } from '@/lib/services';
import { getErrorMessage } from '@/lib/api';
import ConfirmModal from '@/components/ConfirmModal';

export default function AdminWalletAdjustPage() {
  const router = useRouter();
  const { user, loading, isSuperAdmin } = useAuth();
  const [userId, setUserId] = useState('');
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<{ userId?: string; amount?: string }>({});
  const [msg, setMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [pendingAdjust, setPendingAdjust] = useState<{ userId: string; amount: number; reason?: string } | null>(null);

  if (loading) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setFieldErrors({});
    setMsg('');

    const nextErrors: { userId?: string; amount?: string } = {};
    if (!userId.trim()) {
      nextErrors.userId = 'Please enter a valid User UUID or FA-XXXX UID.';
    }
    const numAmount = parseFloat(amount);
    if (!amount || isNaN(numAmount) || numAmount === 0) {
      nextErrors.amount = 'Please enter a non-zero credit or debit amount.';
    }
    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      return;
    }

    setPendingAdjust({
      userId: userId.trim(),
      amount: numAmount,
      reason: reason.trim() || undefined,
    });
  };

  const confirmAdjust = async () => {
    if (!pendingAdjust) return;
    setSubmitting(true);
    setError('');
    try {
      const res = await adjustWalletApi.adjust(pendingAdjust);
      setMsg(res.message || 'Successfully adjusted wallet');
      setUserId('');
      setAmount('');
      setReason('');
      setPendingAdjust(null);
    } catch (err) {
      setError(getErrorMessage(err));
      setPendingAdjust(null);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>

        <div className="mb-8">
          <h1 className="text-3xl font-display font-bold text-white flex items-center gap-3">
            <Banknote className="w-8 h-8 text-purple-400" />
            Wallet Adjustment
          </h1>
          <p className="text-zinc-400 mt-1">Manually credit or debit any user&apos;s wallet for corrections or bonuses</p>
        </div>

        {error && (
          <div className="flex items-center gap-2 p-3 rounded-lg bg-red-500/10 text-red-400 text-sm mb-6">
            <AlertCircle className="w-4 h-4" /> {error}
          </div>
        )}
        {msg && (
          <div className="flex items-center gap-2 p-3 rounded-lg bg-green-500/10 text-green-400 text-sm mb-6">
            <CheckCircle className="w-4 h-4" /> {msg}
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate className="glass-card rounded-2xl p-6 space-y-5">
          <div>
            <label className="block text-sm font-medium text-zinc-300 mb-1.5">User ID</label>
            <input
              type="text"
              value={userId}
              onChange={(e) => {
                setUserId(e.target.value);
                if (fieldErrors.userId) setFieldErrors((prev) => ({ ...prev, userId: undefined }));
              }}
              placeholder="User's UUID or FA-XXXX uid"
              className={`w-full px-4 py-2.5 rounded-xl bg-white/5 border text-white text-sm placeholder:text-zinc-600 outline-none transition-colors ${
                fieldErrors.userId ? 'border-red-500/60 focus:border-red-400' : 'border-white/10 focus:border-purple-500/50'
              }`}
            />
            {fieldErrors.userId && (
              <p className="mt-1.5 flex items-center gap-1.5 text-xs text-red-400">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{fieldErrors.userId}</span>
              </p>
            )}
          </div>

          <div>
            <label className="block text-sm font-medium text-zinc-300 mb-1.5">
              Amount <span className="text-zinc-500">(positive = credit, negative = debit)</span>
            </label>
            <input
              type="number"
              value={amount}
              onChange={(e) => {
                setAmount(e.target.value);
                if (fieldErrors.amount) setFieldErrors((prev) => ({ ...prev, amount: undefined }));
              }}
              placeholder="e.g. 100 or -50"
              step="0.01"
              className={`w-full px-4 py-2.5 rounded-xl bg-white/5 border text-white text-sm placeholder:text-zinc-600 outline-none transition-colors ${
                fieldErrors.amount ? 'border-red-500/60 focus:border-red-400' : 'border-white/10 focus:border-purple-500/50'
              }`}
            />
            {fieldErrors.amount && (
              <p className="mt-1.5 flex items-center gap-1.5 text-xs text-red-400">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{fieldErrors.amount}</span>
              </p>
            )}
            {!fieldErrors.amount && amount && !isNaN(parseFloat(amount)) && parseFloat(amount) !== 0 && (
              <p className={`text-xs mt-1.5 ${parseFloat(amount) > 0 ? 'text-green-400' : 'text-red-400'}`}>
                {parseFloat(amount) > 0 ? 'Crediting' : 'Debiting'} user by {formatCurrency(Math.abs(parseFloat(amount)))}
              </p>
            )}
          </div>

          <div>
            <label className="block text-sm font-medium text-zinc-300 mb-1.5">Reason</label>
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Why is this adjustment being made?"
              rows={2}
              className="w-full px-4 py-2.5 rounded-xl bg-white/5 border border-white/10 text-white text-sm placeholder:text-zinc-600 focus:border-purple-500/50 outline-none resize-none"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-2.5 rounded-xl bg-purple-500/20 text-purple-400 font-medium text-sm hover:bg-purple-500/30 transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
          >
            {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Banknote className="w-4 h-4" />}
            {submitting ? 'Processing...' : 'Apply Adjustment'}
          </button>
        </form>
      </motion.div>

      <ConfirmModal
        open={Boolean(pendingAdjust)}
        title={
          pendingAdjust && pendingAdjust.amount > 0
            ? 'Confirm Wallet Credit'
            : 'Confirm Wallet Debit'
        }
        description={
          pendingAdjust
            ? `${pendingAdjust.amount > 0 ? 'Credit' : 'Debit'} ₹${Math.abs(pendingAdjust.amount).toFixed(2)} ${pendingAdjust.amount > 0 ? 'to' : 'from'} user ${pendingAdjust.userId}?`
            : ''
        }
        bullets={
          pendingAdjust?.reason ? [`Reason: ${pendingAdjust.reason}`] : undefined
        }
        confirmLabel={
          pendingAdjust && pendingAdjust.amount > 0 ? 'Credit Wallet' : 'Debit Wallet'
        }
        variant={pendingAdjust && pendingAdjust.amount > 0 ? 'warning' : 'danger'}
        loading={submitting}
        onConfirm={confirmAdjust}
        onClose={() => setPendingAdjust(null)}
      />
    </div>
  );
}
