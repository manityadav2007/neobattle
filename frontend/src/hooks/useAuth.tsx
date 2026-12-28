'use client';

import { createContext, useContext, useState, useEffect, useCallback, ReactNode } from 'react';
import axios from 'axios';
import { authApi, User } from '@/lib/services';
import {
  clearAuthTokens,
  isAuthenticated,
  SESSION_EXPIRED_EVENT,
} from '@/lib/api';
import {
  clearUserScopedCache,
  fetchDeduped,
  getCachedData,
  getMemoryCache,
  setCachedData,
} from '@/lib/swrCache';

interface AuthContextType {
  user: User | null;
  loading: boolean;
  error: string | null;
  refetch: () => Promise<void>;
  refreshUser: () => Promise<void>;
  logout: () => Promise<void>;
  setUser: (user: User | null) => void;
  isAdmin: boolean;
  isSuperAdmin: boolean;
  isHost: boolean;
  canAccessWallet: boolean;
  isOwner: boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const MAX_RETRIES = 2;
const RETRY_DELAY_MS = 2000;

function isAuthError(err: unknown): boolean {
  return axios.isAxiosError(err) && err.response?.status === 401;
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const AUTH_CACHE_KEY = 'auth:me';

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUserState] = useState<User | null>(() => getMemoryCache<User>(AUTH_CACHE_KEY) ?? null);
  const [loading, setLoading] = useState(() => !getMemoryCache<User>(AUTH_CACHE_KEY));
  const [error, setError] = useState<string | null>(null);

  const setUser = useCallback((next: User | null) => {
    setUserState(next);
    if (next) {
      setCachedData(AUTH_CACHE_KEY, next);
    } else {
      clearUserScopedCache();
    }
  }, []);

  // Hydrate cached user from localStorage on cold start before network returns
  useEffect(() => {
    if (user || !isAuthenticated()) return;
    const cached = getCachedData<User>(AUTH_CACHE_KEY);
    if (cached) {
      setUserState(cached);
      setLoading(false);
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const fetchUser = useCallback(async (isSilent = false) => {
    if (!isAuthenticated()) {
      setUser(null);
      setLoading(false);
      setError(null);
      return;
    }
    const hasCached = Boolean(getCachedData<User>(AUTH_CACHE_KEY));
    if (!isSilent && !hasCached) {
      setLoading(true);
    }
    try {
      const res = await fetchDeduped(AUTH_CACHE_KEY, () => authApi.me());
      setUser(res.data || null);
      setError(null);
    } catch (err) {
      if (isAuthError(err)) {
        setUser(null);
        clearAuthTokens();
        setError('Session expired. Please log in again.');
      } else if (axios.isAxiosError(err) && err.response?.status === 429) {
        // Rate limited — keep session intact, do not drop user
        setError('The server is temporarily busy (rate limit). Your session is saved — please wait a moment and retry.');
      } else {
        let recovered = false;
        for (let attempt = 0; attempt < MAX_RETRIES && !recovered; attempt++) {
          await wait(RETRY_DELAY_MS * (attempt + 1));
          try {
            const res = await authApi.me();
            setUser(res.data || null);
            setError(null);
            recovered = true;
          } catch {
            /* keep retrying with backoff */
          }
        }
        if (!recovered && !hasCached) {
          setError('Cannot reach the server. Your session is saved — press Retry once the connection returns.');
        }
      }
    } finally {
      setLoading(false);
    }
  }, [setUser]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const storedToken = localStorage.getItem('accessToken');
      if (storedToken) {
        const isHttps = window.location.protocol === 'https:';
        const secureFlag = isHttps ? '; Secure' : '';
        const cookieVal = `${storedToken}; path=/; max-age=2592000; SameSite=Lax${secureFlag}`;
        if (!document.cookie.includes('accessToken=')) {
          document.cookie = `accessToken=${cookieVal}`;
        }
        if (!document.cookie.includes('token=')) {
          document.cookie = `token=${cookieVal}`;
        }
      }
    }
  }, []);

  useEffect(() => {
    if (user) {
      const storedToken = typeof window !== 'undefined' ? localStorage.getItem('accessToken') : null;
      if (storedToken) {
        const isHttps = window.location.protocol === 'https:';
        const secureFlag = isHttps ? '; Secure' : '';
        document.cookie = `accessToken=${storedToken}; path=/; max-age=2592000; SameSite=Lax${secureFlag}`;
        document.cookie = `token=${storedToken}; path=/; max-age=2592000; SameSite=Lax${secureFlag}`;
      }
      document.cookie = `userRole=${user.role}; path=/; max-age=2592000; SameSite=Lax`;
      document.cookie = `userEmail=${user.email}; path=/; max-age=2592000; SameSite=Lax`;
    } else {
      document.cookie = 'accessToken=; path=/; max-age=0; SameSite=Lax';
      document.cookie = 'token=; path=/; max-age=0; SameSite=Lax';
      document.cookie = 'userRole=; path=/; max-age=0; SameSite=Lax';
      document.cookie = 'userEmail=; path=/; max-age=0; SameSite=Lax';
    }
  }, [user]);

  const refreshUser = useCallback(async () => {
    if (!isAuthenticated()) return;
    try {
      const res = await authApi.me();
      setUser(res.data || null);
    } catch (err) {
      if (isAuthError(err)) {
        setUser(null);
        clearAuthTokens();
      }
    }
  }, []);

  useEffect(() => {
    fetchUser();

    const handleTokensChanged = () => {
      if (isAuthenticated()) {
        fetchUser();
      }
    };
    const handleSessionExpired = () => {
      setUser(null);
      setLoading(false);
    };
    window.addEventListener('auth:tokens-changed', handleTokensChanged);
    window.addEventListener(SESSION_EXPIRED_EVENT, handleSessionExpired);
    return () => {
      window.removeEventListener('auth:tokens-changed', handleTokensChanged);
      window.removeEventListener(SESSION_EXPIRED_EVENT, handleSessionExpired);
    };
  }, [fetchUser]);

  const logout = async () => {
    try {
      await authApi.logout();
    } catch {
      /* local logout must always succeed */
    } finally {
      setUser(null);
      window.location.href = '/login';
    }
  };

  const ownerEmail = (process.env.NEXT_PUBLIC_OWNER_EMAIL || '').trim().toLowerCase();
  const ownerPhone = (process.env.NEXT_PUBLIC_OWNER_PHONE || '')
    .replace(/[\s\-()]/g, '')
    .replace(/^\+91/, '')
    .replace(/^91(?=\d{10}$)/, '')
    .replace(/^0(?=\d{10}$)/, '');
  const userEmail = (user?.email || '').trim().toLowerCase();
  const userPhone = (user?.phone || '')
    .replace(/[\s\-()]/g, '')
    .replace(/^\+91/, '')
    .replace(/^91(?=\d{10}$)/, '')
    .replace(/^0(?=\d{10}$)/, '');
  const userRole = (user?.role || '').trim().toUpperCase();
  const isOwner =
    (Boolean(ownerEmail) && Boolean(userEmail) && userEmail === ownerEmail) ||
    (Boolean(ownerPhone) && Boolean(userPhone) && userPhone === ownerPhone);
  const isSuperAdmin = userRole === 'SUPER_ADMIN' || isOwner;
  const isAdmin = userRole === 'ADMIN' || userRole === 'MODERATOR' || isSuperAdmin;
  const isHost = userRole === 'HOST';
  const canAccessWallet = !!user;

  return (
    <AuthContext.Provider value={{ user, loading, error, refetch: fetchUser, refreshUser, logout, setUser, isAdmin, isSuperAdmin, isHost, canAccessWallet, isOwner }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
