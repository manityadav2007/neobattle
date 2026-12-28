'use client';

import { useState, useEffect, useCallback } from 'react';
import { walletApi, WalletData } from '@/lib/services';
import { getErrorMessage } from '@/lib/api';
import { fetchDeduped, getCachedData, getMemoryCache, setCachedData } from '@/lib/swrCache';

const WALLET_CACHE_KEY = 'wallet:summary';

export function useWallet() {
  const [wallet, setWallet] = useState<WalletData | null>(
    () => getMemoryCache<WalletData>(WALLET_CACHE_KEY) ?? null
  );
  const [loading, setLoading] = useState(() => !getMemoryCache<WalletData>(WALLET_CACHE_KEY));
  const [error, setError] = useState<string | null>(null);
  const [actionLoading, setActionLoading] = useState(false);

  // Hydrate from localStorage on cold start
  useEffect(() => {
    const cached = getCachedData<WalletData>(WALLET_CACHE_KEY);
    if (cached) {
      setWallet(cached);
      setLoading(false);
    }
  }, []);

  const fetchWallet = useCallback(async () => {
    const hasCached = Boolean(getCachedData<WalletData>(WALLET_CACHE_KEY));
    try {
      if (!hasCached) setLoading(true);
      setError(null);
      const res = await fetchDeduped(WALLET_CACHE_KEY, () => walletApi.get());
      const data = res.data || null;
      setWallet(data);
      if (data) setCachedData(WALLET_CACHE_KEY, data);
    } catch (err) {
      if (!hasCached) setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchWallet();
  }, [fetchWallet]);

  const deposit = async (amount: number) => {
    setActionLoading(true);
    try {
      await walletApi.deposit(amount);
      await fetchWallet();
      return true;
    } catch (err) {
      setError(getErrorMessage(err));
      return false;
    } finally {
      setActionLoading(false);
    }
  };

  const withdraw = async (
    amount: number,
    payout: {
      payoutMethod: 'UPI' | 'BANK_TRANSFER';
      upiId?: string;
      bankAccountNumber?: string;
      bankIfsc?: string;
      accountHolderName?: string;
    }
  ) => {
    setActionLoading(true);
    try {
      await walletApi.withdraw(amount, payout);
      await fetchWallet();
      return true;
    } catch (err) {
      setError(getErrorMessage(err));
      return false;
    } finally {
      setActionLoading(false);
    }
  };

  return { wallet, loading, error, actionLoading, deposit, withdraw, refetch: fetchWallet };
}
