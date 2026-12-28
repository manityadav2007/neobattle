'use client';

/**
 * Lightweight shared stale-while-revalidate (SWR) cache:
 * - Module-level Map for 0ms reads on client-side tab switches.
 * - localStorage fallback (`nb_swr:` prefix) for instant paint on cold start.
 * - In-flight request deduplication so concurrent mounts share one network call.
 */

interface CacheEntry<T> {
  data: T;
  updatedAt: number;
}

const STORAGE_PREFIX = 'nb_swr:';
const memoryCache = new Map<string, CacheEntry<unknown>>();
const inflightRequests = new Map<string, Promise<unknown>>();

export function getMemoryCache<T>(key: string): T | undefined {
  const entry = memoryCache.get(key);
  return entry ? (entry.data as T) : undefined;
}

export function getCachedData<T>(key: string): T | undefined {
  const mem = memoryCache.get(key);
  if (mem) return mem.data as T;

  if (typeof window === 'undefined') return undefined;
  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${key}`);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as CacheEntry<T>;
    if (!parsed || !('data' in parsed)) return undefined;
    memoryCache.set(key, parsed as CacheEntry<unknown>);
    return parsed.data;
  } catch {
    return undefined;
  }
}

export function setCachedData<T>(key: string, data: T): void {
  const entry: CacheEntry<T> = { data, updatedAt: Date.now() };
  memoryCache.set(key, entry as CacheEntry<unknown>);

  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`${STORAGE_PREFIX}${key}`, JSON.stringify(entry));
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

export function removeCachedData(key: string): void {
  memoryCache.delete(key);
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(`${STORAGE_PREFIX}${key}`);
  } catch {
    // Ignore
  }
}

export function clearUserScopedCache(): void {
  const prefixes = ['auth:', 'wallet:', 'team:', 'user:', 'tournaments:my', 'giftcards:mine', 'esports:myTeam'];

  for (const key of Array.from(memoryCache.keys())) {
    if (prefixes.some((p) => key.startsWith(p))) {
      memoryCache.delete(key);
    }
  }

  if (typeof window === 'undefined') return;
  try {
    const keysToDelete: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith(STORAGE_PREFIX)) {
        const bare = k.slice(STORAGE_PREFIX.length);
        if (prefixes.some((p) => bare.startsWith(p))) {
          keysToDelete.push(k);
        }
      }
    }
    keysToDelete.forEach((k) => window.localStorage.removeItem(k));
  } catch {
    // Ignore
  }
}

/**
 * Deduplicates identical in-flight network requests across mounted components.
 */
export function fetchDeduped<T>(key: string, fetcher: () => Promise<T>): Promise<T> {
  const existing = inflightRequests.get(key) as Promise<T> | undefined;
  if (existing) return existing;

  const promise = fetcher().finally(() => {
    inflightRequests.delete(key);
  });

  inflightRequests.set(key, promise as Promise<unknown>);
  return promise;
}
