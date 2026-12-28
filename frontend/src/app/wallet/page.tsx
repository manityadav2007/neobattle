'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Wallet, ArrowUpRight, History, AlertCircle, CheckCircle, CreditCard,
  Loader2, X, Smartphone, Landmark,
} from 'lucide-react';
import Link from 'next/link';
import { useAuth } from '@/hooks/useAuth';
import { useWallet } from '@/hooks/useWallet';
import { dynamicDepositApi, walletApi, formatCurrency, formatDate, WalletLimits } from '@/lib/services';
import { getErrorMessage } from '@/lib/api';
import { fetchDeduped, getCachedData, getMemoryCache, setCachedData } from '@/lib/swrCache';

type PayoutMethod = 'UPI' | 'BANK_TRANSFER';

const DEFAULT_LIMITS: WalletLimits = {
  minDeposit: 10,
  maxDeposit: 10000,
  minWithdrawal: 100,
  maxWithdrawal: 5000,
  maxDailyWithdrawalPerUser: 5000,
};

export default function WalletPage() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const { wallet, loading, error, refetch } = useWallet();
  const [amount, setAmount] = useState('');
  const [message, setMessage] = useState('');
  const [depositApiError, setDepositApiError] = useState('');
  const [initiatingDeposit, setInitiatingDeposit] = useState(false);
  const [limits, setLimits] = useState<WalletLimits>(
    () => getMemoryCache<WalletLimits>('wallet:limits') ?? DEFAULT_LIMITS
  );

  const [showWithdrawModal, setShowWithdrawModal] = useState(false);
  const [withdrawAmount, setWithdrawAmount] = useState('');
  const [payoutMethod, setPayoutMethod] = useState<PayoutMethod>('UPI');
  const [upiId, setUpiId] = useState('');
  const [bankAccountNumber, setBankAccountNumber] = useState('');
  const [bankIfsc, setBankIfsc] = useState('');
  const [accountHolderName, setAccountHolderName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [modalErr, setModalErr] = useState('');

  useEffect(() => {
    let isMounted = true;
    const cached = getCachedData<WalletLimits>('wallet:limits');
    if (cached) {
      setLimits(cached);
      return;
    }
    if (wallet?.limits) return;

    fetchDeduped('wallet:limits', () => walletApi.getLimits())
      .then((res) => {
        if (isMounted && res.data) {
          setLimits(res.data);
          setCachedData('wallet:limits', res.data);
        }
      })
      .catch(() => {});
    return () => { isMounted = false; };
  }, [wallet?.limits]);

  useEffect(() => {
    if (wallet?.limits) {
      setLimits(wallet.limits);
      setCachedData('wallet:limits', wallet.limits);
    }
  }, [wallet?.limits]);

  useEffect(() => {
    if (!authLoading && !user) router.push('/login');
  }, [user, authLoading, router]);

  const balance = wallet ? Number(wallet.balance) : 0;

  const trimmedAmount = amount.trim();
  const isAmountEntered = trimmedAmount.length > 0;
  const numAmount = Number(trimmedAmount);
  const isPositiveNumber = !isNaN(numAmount) && numAmount > 0;
  const hasValidDecimals = /^\d+(\.\d{1,2})?$/.test(trimmedAmount);

  let depositError = '';
  if (isAmountEntered) {
    if (!isPositiveNumber) {
      depositError = 'Amount must be greater than 0';
    } else if (!hasValidDecimals) {
      depositError = 'Amount can have at most 2 decimal places';
    } else if (numAmount < limits.minDeposit) {
      depositError = `Minimum deposit is ${formatCurrency(limits.minDeposit)}`;
    } else if (numAmount > limits.maxDeposit) {
      depositError = `Maximum deposit is ${formatCurrency(limits.maxDeposit)}`;
    }
  }

  let withdrawError = '';
  if (isAmountEntered) {
    if (!isPositiveNumber) {
      withdrawError = 'Amount must be greater than 0';
    } else if (!hasValidDecimals) {
      withdrawError = 'Amount can have at most 2 decimal places';
    } else if (numAmount < limits.minWithdrawal) {
      withdrawError = `Minimum withdrawal is ${formatCurrency(limits.minWithdrawal)}`;
    } else if (numAmount > limits.maxWithdrawal) {
      withdrawError = `Maximum withdrawal is ${formatCurrency(limits.maxWithdrawal)}`;
    } else if (numAmount > balance) {
      withdrawError = `Insufficient balance (${formatCurrency(balance)})`;
    }
  }

  const isDepositValid = isAmountEntered && !depositError;
  const isWithdrawValid = isAmountEntered && !withdrawError;

  const handleDepositClick = async () => {
    if (!isDepositValid || initiatingDeposit) return;
    setInitiatingDeposit(true);
    setDepositApiError('');
    setMessage('');
    let navigating = false;
    try {
      const res = await dynamicDepositApi.initiate(numAmount);
      if (res.success && res.data) {
        try {
          window.sessionStorage.setItem(
            `nb_prefetched_deposit:${res.data.transactionId}`,
            JSON.stringify(res.data)
          );
        } catch {}
        try {
          localStorage.setItem('firearena_deposit_order', JSON.stringify(res.data));
        } catch {}
        navigating = true;
        router.push(`/wallet/deposit?resume=${encodeURIComponent(res.data.transactionId)}`);
        return;
      }
      setDepositApiError(res.message || 'Unable to generate payment QR. Please try again.');
    } catch (err) {
      setDepositApiError(getErrorMessage(err) || 'High network traffic right now. Please try again in a moment.');
    } finally {
      if (!navigating) {
        setInitiatingDeposit(false);
      }
    }
  };

  const openWithdrawModal = () => {
    if (!isWithdrawValid) {
      setMessage(withdrawError || 'Enter a valid amount first');
      return;
    }
    setWithdrawAmount(amount);
    setModalErr('');
    setShowWithdrawModal(true);
  };

  const isPayoutValid =
    payoutMethod === 'UPI'
      ? /^[\w.\-]{2,}@[a-zA-Z]{2,}$/.test(upiId.trim())
      : bankAccountNumber.trim().length >= 8 && /^[A-Za-z]{4}0[A-Za-z0-9]{6}$/.test(bankIfsc.trim());

  const handleSubmitWithdrawal = async () => {
    const num = Number(withdrawAmount);
    if (!num || num <= 0 || !/^\d+(\.\d{1,2})?$/.test(withdrawAmount.trim())) {
      setModalErr('Enter a valid amount with at most 2 decimal places');
      return;
    }
    if (num < limits.minWithdrawal) {
      setModalErr(`Minimum withdrawal is ${formatCurrency(limits.minWithdrawal)}`);
      return;
    }
    if (num > limits.maxWithdrawal) {
      setModalErr(`Maximum withdrawal is ${formatCurrency(limits.maxWithdrawal)}`);
      return;
    }
    if (num > balance) {
      setModalErr(`Insufficient balance (${formatCurrency(balance)})`);
      return;
    }
    if (!isPayoutValid) {
      setModalErr(payoutMethod === 'UPI'
        ? 'Enter a valid UPI ID (e.g. name@bank)'
        : 'Enter a valid account number and IFSC code (e.g. SBIN0001234)');
      return;
    }

    setSubmitting(true);
    setModalErr('');
    try {
      const res = await walletApi.withdraw(Number(withdrawAmount), {
        payoutMethod,
        ...(payoutMethod === 'UPI'
          ? { upiId: upiId.trim() }
          : {
              bankAccountNumber: bankAccountNumber.trim(),
              bankIfsc: bankIfsc.trim(),
              accountHolderName: accountHolderName.trim() || undefined,
            }),
      });
      setShowWithdrawModal(false);
      setMessage(res.message || 'Withdrawal request submitted — pending admin approval.');
      setAmount('');
      await refetch();
    } catch (err) {
      setModalErr(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  if (authLoading || loading) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-10 space-y-6">
        <div className="glass-card rounded-2xl h-52 animate-pulse bg-white/5" />
        <div className="grid grid-cols-2 gap-4">
          <div className="glass-card rounded-2xl h-24 animate-pulse bg-white/5" />
          <div className="glass-card rounded-2xl h-24 animate-pulse bg-white/5" />
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-10 app-page-shell">
      <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>
        <div className="text-center mb-10 app-page-header">
          <Wallet className="w-10 h-10 text-fire-400 mx-auto mb-4 app-desc" />
          <h1 className="text-3xl font-display font-bold text-white">Wallet</h1>
          <p className="text-zinc-400 mt-2 app-desc">Manage your tournament funds</p>
        </div>

        <div className="glass-card rounded-2xl p-8 mb-6 fire-glow text-center">
          <p className="text-sm text-zinc-400 mb-2">Available Balance</p>
          <p className="text-5xl font-display font-black gradient-text">
            {wallet ? formatCurrency(wallet.balance) : '₹0'}
          </p>
          <p className="text-xs font-semibold tracking-wider text-zinc-500 mt-2">INR</p>
        </div>

        <div className="glass-card rounded-2xl p-6 mb-6">
          <div className="flex gap-3 mb-2">
            <input
              type="number"
              value={amount}
              onChange={(e) => { setAmount(e.target.value); setMessage(''); setDepositApiError(''); }}
              className="input-field flex-1 px-4 py-3 rounded-lg text-white"
              placeholder="Amount (₹)"
              min={limits.minDeposit}
              max={limits.maxDeposit}
              step="any"
            />
          </div>

          <p className="text-xs text-zinc-400 mb-3">
            Min deposit {formatCurrency(limits.minDeposit)}, max {formatCurrency(limits.maxDeposit)} • Min withdrawal {formatCurrency(limits.minWithdrawal)}, max {formatCurrency(limits.maxWithdrawal)}
          </p>

          {isAmountEntered && (depositError || withdrawError) && (
            <div className="mb-4 p-3 rounded-lg bg-amber-500/10 border border-amber-500/20 text-xs space-y-1.5">
              {depositError && (
                <div className="flex items-center gap-1.5 text-amber-400">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  <span><strong>Deposit:</strong> {depositError}</span>
                </div>
              )}
              {withdrawError && (
                <div className="flex items-center gap-1.5 text-amber-400">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  <span><strong>Withdraw:</strong> {withdrawError}</span>
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <button
              onClick={handleDepositClick}
              disabled={!isDepositValid || initiatingDeposit}
              className="flex items-center justify-center gap-2 btn-fire py-3 rounded-lg font-semibold text-white whitespace-nowrap active:scale-[0.98] transition-transform disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {initiatingDeposit ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  <span>Generating QR...</span>
                </>
              ) : (
                <>
                  <CreditCard className="w-4 h-4 shrink-0" />
                  <span>Deposit</span>
                </>
              )}
            </button>
            <button
              onClick={openWithdrawModal}
              disabled={!isWithdrawValid || initiatingDeposit}
              className="flex items-center justify-center gap-2 py-3 rounded-lg font-semibold text-zinc-300 border border-white/10 hover:border-fire-500/50 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <ArrowUpRight className="w-4 h-4 shrink-0" />
              <span>Withdraw</span>
            </button>
          </div>

          {(error || message || depositApiError) && (
            <div className={`flex items-center gap-2 mt-4 p-3 rounded-lg text-sm ${
              message && !depositApiError && !error ? 'bg-green-500/10 text-green-400' : 'bg-red-500/10 text-red-400'
            }`}>
              {message && !depositApiError && !error ? <CheckCircle className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
              <span>{depositApiError || message || error}</span>
            </div>
          )}
        </div>

        <div className="glass-card rounded-2xl p-6">
          <div className="flex items-center justify-between flex-wrap gap-2 mb-4">
            <h2 className="text-lg font-bold text-white flex items-center gap-2">
              <History className="w-5 h-5 text-fire-400 shrink-0" />
              Recent Transactions
            </h2>
            <Link href="/wallet/history" className="text-xs text-fire-400 hover:text-fire-300 font-medium whitespace-nowrap shrink-0 transition-colors">
              Withdrawal History &rarr;
            </Link>
          </div>
          {wallet?.transactions && wallet.transactions.length > 0 ? (
            <div className="space-y-3">
              {wallet.transactions.map((tx) => {
                const isPendingDeposit = tx.type === 'DEPOSIT' && tx.status === 'PENDING';
                const expiryDate = tx.timerExpiresAt || tx.expiresAt;
                const isNotExpired = expiryDate ? new Date(expiryDate).getTime() > Date.now() : false;
                const isSuperseded = Boolean(tx.metadata?.superseded);
                const isResumable = isPendingDeposit && isNotExpired && !isSuperseded;

                const statusUpper = String(tx.status || '').toUpperCase();
                const isCredit = ['DEPOSIT', 'PRIZE', 'REFUND', 'ESCROW_RELEASE'].includes(tx.type);
                const isSuccessStatus = ['COMPLETED', 'APPROVED', 'SUCCESS', 'AUTO_RESOLVED'].includes(statusUpper);
                const isPendingStatus = ['PENDING', 'AWAITING_LATE_MATCH'].includes(statusUpper);
                const isFailureStatus = ['CANCELLED', 'CANCELED', 'DECLINED', 'REJECTED', 'FAILED', 'EXPIRED'].includes(statusUpper);

                const statusTextColor = isSuccessStatus
                  ? 'text-green-400'
                  : isPendingStatus
                  ? 'text-amber-400'
                  : isFailureStatus
                  ? 'text-red-400'
                  : 'text-zinc-400';

                const amountSign = isFailureStatus ? (isCredit ? '' : '-') : (isCredit ? '+' : '-');

                const rowContent = (
                  <div
                    className={`flex items-center justify-between gap-3 py-3 border-b border-white/5 last:border-0 ${
                      isResumable ? 'hover:bg-white/[0.04] px-3 -mx-3 rounded-xl transition-all cursor-pointer' : ''
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center flex-wrap gap-2">
                        <p className="text-sm font-medium text-white truncate">{tx.description || tx.type}</p>
                        {isResumable && (
                          <span className="text-[10px] font-bold tracking-wide uppercase px-2 py-0.5 rounded-full bg-fire-500/15 border border-fire-500/30 text-fire-400 whitespace-nowrap animate-pulse">
                            Tap to pay &rarr;
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-zinc-500">{formatDate(tx.createdAt)}</p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className={`text-sm font-bold whitespace-nowrap ${statusTextColor}`}>
                        {amountSign}
                        {formatCurrency(tx.amount)}
                      </p>
                      <p className={`text-xs font-medium whitespace-nowrap ${statusTextColor}`}>{tx.status}</p>
                    </div>
                  </div>
                );

                return isResumable ? (
                  <Link key={tx.id} href={`/wallet/deposit?resume=${tx.id}`} className="block">
                    {rowContent}
                  </Link>
                ) : (
                  <div key={tx.id}>{rowContent}</div>
                );
              })}
            </div>
          ) : (
            <p className="text-zinc-500 text-sm text-center py-8">No transactions yet</p>
          )}
        </div>
      </motion.div>

      {/* Full-screen loader while generating payment QR */}
      <AnimatePresence>
        {initiatingDeposit && (
          <motion.div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <div className="glass-card rounded-2xl px-7 py-6 border border-white/10 flex flex-col items-center gap-3 text-center shadow-2xl">
              <Loader2 className="w-8 h-8 text-blue-400 animate-spin" />
              <p className="text-sm font-semibold text-white">Generating Payment QR...</p>
              <p className="text-xs text-zinc-400">Opening Scan to Pay screen</p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Withdrawal Modal */}
      <AnimatePresence>
        {showWithdrawModal && (
          <motion.div
            className="fixed inset-0 z-50 flex items-center justify-center p-4"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={() => setShowWithdrawModal(false)} />
            <motion.div
              className="relative w-full max-w-md glass-card rounded-2xl p-6 z-10"
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
            >
              <div className="flex items-center justify-between mb-5">
                <h2 className="text-xl font-bold text-white flex items-center gap-2">
                  <ArrowUpRight className="w-5 h-5 text-fire-400" />
                  Withdraw Funds
                </h2>
                <button onClick={() => setShowWithdrawModal(false)} className="p-1 rounded-lg hover:bg-white/10 text-zinc-400 transition-colors">
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-3 rounded-xl bg-white/5 text-sm mb-5">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-zinc-400">Amount</span>
                  <span className="text-white font-bold">{formatCurrency(Number(withdrawAmount) || 0)}</span>
                </div>
                <div className="text-[11px] text-zinc-400 flex flex-wrap items-center justify-between gap-1">
                  <span>Min {formatCurrency(limits.minWithdrawal)}, Max {formatCurrency(limits.maxWithdrawal)}</span>
                  <span>Daily Limit: {formatCurrency(limits.maxDailyWithdrawalPerUser)}</span>
                </div>
              </div>

              <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-400 mb-2">Payout Method</label>
              <div className="grid grid-cols-2 gap-2 mb-5">
                <button
                  type="button"
                  onClick={() => setPayoutMethod('UPI')}
                  className={`flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border text-sm font-semibold transition-colors ${
                    payoutMethod === 'UPI'
                      ? 'bg-fire-500/15 border-fire-500/50 text-fire-400'
                      : 'bg-white/5 border-white/10 text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <Smartphone className="w-4 h-4" /> UPI
                </button>
                <button
                  type="button"
                  onClick={() => setPayoutMethod('BANK_TRANSFER')}
                  className={`flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border text-sm font-semibold transition-colors ${
                    payoutMethod === 'BANK_TRANSFER'
                      ? 'bg-fire-500/15 border-fire-500/50 text-fire-400'
                      : 'bg-white/5 border-white/10 text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <Landmark className="w-4 h-4" /> Bank Account
                </button>
              </div>

              {payoutMethod === 'UPI' ? (
                <div className="mb-5">
                  <label className="block text-sm font-medium text-zinc-300 mb-2">UPI ID</label>
                  <input
                    type="text"
                    value={upiId}
                    onChange={(e) => { setUpiId(e.target.value); setModalErr(''); }}
                    placeholder="yourname@bank"
                    className="w-full px-4 py-2.5 rounded-lg bg-white/5 border border-white/10 text-white text-sm focus:border-fire-500/50 focus:outline-none"
                    autoFocus
                  />
                </div>
              ) : (
                <div className="space-y-4 mb-5">
                  <div>
                    <label className="block text-sm font-medium text-zinc-300 mb-2">Account Number</label>
                    <input
                      type="text"
                      value={bankAccountNumber}
                      onChange={(e) => { setBankAccountNumber(e.target.value); setModalErr(''); }}
                      placeholder="Enter bank account number"
                      className="w-full px-4 py-2.5 rounded-lg bg-white/5 border border-white/10 text-white text-sm focus:border-fire-500/50 focus:outline-none"
                      autoFocus
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-zinc-300 mb-2">IFSC Code</label>
                    <input
                      type="text"
                      value={bankIfsc}
                      onChange={(e) => { setBankIfsc(e.target.value.toUpperCase()); setModalErr(''); }}
                      placeholder="e.g. SBIN0001234"
                      maxLength={11}
                      className="w-full px-4 py-2.5 rounded-lg bg-white/5 border border-white/10 text-white text-sm uppercase focus:border-fire-500/50 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-zinc-300 mb-2">
                      Account Holder Name <span className="text-zinc-600">(optional)</span>
                    </label>
                    <input
                      type="text"
                      value={accountHolderName}
                      onChange={(e) => setAccountHolderName(e.target.value)}
                      placeholder="Name as per bank records"
                      className="w-full px-4 py-2.5 rounded-lg bg-white/5 border border-white/10 text-white text-sm focus:border-fire-500/50 focus:outline-none"
                    />
                  </div>
                </div>
              )}

              {modalErr && (
                <div className="flex items-center gap-2 p-3 rounded-lg bg-red-500/10 text-red-400 text-sm mb-4">
                  <AlertCircle className="w-4 h-4 shrink-0" /> {modalErr}
                </div>
              )}

              <button
                type="button"
                onClick={handleSubmitWithdrawal}
                disabled={submitting || !isPayoutValid || Number(withdrawAmount) <= 0}
                className="btn-fire w-full flex items-center justify-center gap-2 px-6 py-3 rounded-xl font-semibold text-white disabled:opacity-50"
              >
                {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowUpRight className="w-4 h-4" />}
                {submitting ? 'Submitting...' : `Submit Withdrawal (${formatCurrency(Number(withdrawAmount) || 0)})`}
              </button>
              <p className="text-xs text-zinc-500 mt-3 text-center">
                Funds are held securely and paid out after admin verification.
              </p>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
