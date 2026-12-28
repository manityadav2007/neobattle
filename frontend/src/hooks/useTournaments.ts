'use client';

import { useState, useEffect, useCallback } from 'react';
import { tournamentApi, Tournament } from '@/lib/services';
import { getErrorMessage } from '@/lib/api';
import { fetchDeduped, getCachedData, getMemoryCache, setCachedData } from '@/lib/swrCache';

interface UseTournamentsOptions {
  status?: string;
  format?: string;
  tournamentFormat?: string;
  type?: string;
  platform?: string;
  gameMode?: string;
  autoFetch?: boolean;
}

interface CachedTournaments {
  list: Tournament[];
  pagination: { page: number; total: number; totalPages: number };
}

function buildListCacheKey(
  page: number,
  opts: {
    status?: string;
    format?: string;
    tournamentFormat?: string;
    type?: string;
    platform?: string;
    gameMode?: string;
  }
): string {
  return `tournaments:list:${page}:${opts.status || ''}:${opts.format || ''}:${opts.tournamentFormat || ''}:${opts.type || ''}:${opts.platform || ''}:${opts.gameMode || ''}`;
}

export function useTournaments(options: UseTournamentsOptions = {}) {
  const { status, format, tournamentFormat, type, platform, gameMode, autoFetch = true } = options;
  const cacheKey = buildListCacheKey(1, { status, format, tournamentFormat, type, platform, gameMode });

  const [tournaments, setTournaments] = useState<Tournament[]>(
    () => getMemoryCache<CachedTournaments>(cacheKey)?.list ?? []
  );
  const [loading, setLoading] = useState(
    () => autoFetch && !getMemoryCache<CachedTournaments>(cacheKey)
  );
  const [error, setError] = useState<string | null>(null);
  const [pagination, setPagination] = useState(
    () => getMemoryCache<CachedTournaments>(cacheKey)?.pagination ?? { page: 1, total: 0, totalPages: 0 }
  );

  // Immediately hydrate cached data when switching filters/tabs (memory -> localStorage)
  useEffect(() => {
    const cached = getCachedData<CachedTournaments>(cacheKey);
    if (cached) {
      setTournaments(cached.list);
      setPagination(cached.pagination);
      setLoading(false);
    }
  }, [cacheKey]);

  const fetchTournaments = useCallback(async (
    page = 1,
    overrides?: { status?: string; format?: string; tournamentFormat?: string; type?: string; platform?: string; gameMode?: string }
  ) => {
    const reqOpts = {
      status: overrides?.status ?? status,
      format: overrides?.format ?? format,
      tournamentFormat: overrides?.tournamentFormat ?? tournamentFormat,
      type: overrides?.type ?? type,
      platform: overrides?.platform ?? platform,
      gameMode: overrides?.gameMode ?? gameMode,
    };
    const key = buildListCacheKey(page, reqOpts);
    const hasCached = Boolean(getCachedData<CachedTournaments>(key));

    try {
      if (!hasCached) setLoading(true);
      setError(null);
      const res = await fetchDeduped(key, () =>
        tournamentApi.list({
          page,
          ...reqOpts,
        })
      );
      const rawData = res?.data as any;
      const list: Tournament[] = Array.isArray(rawData)
        ? rawData
        : Array.isArray(rawData?.tournaments)
        ? rawData.tournaments
        : [];
      const nextPagination = res.pagination || { page, total: list.length, totalPages: 1 };
      setTournaments(list);
      setPagination(nextPagination);
      setCachedData<CachedTournaments>(key, { list, pagination: nextPagination });
    } catch (err) {
      if (!hasCached) setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [status, format, tournamentFormat, type, platform, gameMode]);

  useEffect(() => {
    if (autoFetch) fetchTournaments();
  }, [autoFetch, fetchTournaments]);

  return { tournaments, loading, error, pagination, refetch: fetchTournaments };
}

export function useTournament(id: string) {
  const key = id ? `tournaments:detail:${id}` : '';
  const [tournament, setTournament] = useState<Tournament | null>(
    () => (key ? getMemoryCache<Tournament>(key) ?? null : null)
  );
  const [loading, setLoading] = useState(() => Boolean(key && !getMemoryCache<Tournament>(key)));
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    const cached = getCachedData<Tournament>(key);
    if (cached) {
      setTournament(cached);
      setLoading(false);
    } else {
      setLoading(true);
    }

    fetchDeduped(key, () => tournamentApi.get(id))
      .then((res) => {
        const data = res.data || null;
        setTournament(data);
        if (data) setCachedData(key, data);
      })
      .catch((err) => {
        if (!cached) setError(getErrorMessage(err));
      })
      .finally(() => setLoading(false));
  }, [id, key]);

  return { tournament, loading, error };
}
