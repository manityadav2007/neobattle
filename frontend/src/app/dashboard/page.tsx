'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { motion } from 'framer-motion';
import {
  Trophy, Wallet, Users, Shield, CheckCircle, AlertCircle,
  ArrowRight, Gamepad2, RefreshCw, Pencil, Loader2, X, Save,
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import Avatar from '@/components/Avatar';
import { useTournaments } from '@/hooks/useTournaments';
import { formatCurrency, teamApi, userApi, uploadApi, resolveAssetUrl } from '@/lib/services';
import TeamManagementModal from '@/components/TeamManagementModal';
import { Team, type UserStats } from '@/lib/services';
import LeagueBadge from '@/components/LeagueBadge';
import { getErrorMessage, isAuthenticated } from '@/lib/api';
import { fetchDeduped, getCachedData, getMemoryCache, setCachedData } from '@/lib/swrCache';

export default function DashboardPage() {
  const router = useRouter();
  const { user, loading, error: authError, refetch, refreshUser, logout } = useAuth();
  const { tournaments } = useTournaments({ autoFetch: true });
  const [myTeam, setMyTeam] = useState<Team | null>(() => getMemoryCache<Team | null>('team:my') ?? null);
  const [userStats, setUserStats] = useState<UserStats | null>(() => getMemoryCache<UserStats>('user:stats') ?? null);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [editingUsername, setEditingUsername] = useState(false);
  const [usernameInput, setUsernameInput] = useState('');
  const [displayUsername, setDisplayUsername] = useState<string | null>(null);
  const [savingUsername, setSavingUsername] = useState(false);
  const [usernameError, setUsernameError] = useState('');
  const [usernameSuccess, setUsernameSuccess] = useState('');
  const [teamModalOpen, setTeamModalOpen] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!loading && !user && !isAuthenticated()) router.push('/login');
  }, [user, loading, router]);

  // Fetch team and user stats in parallel with /auth/me on cold start
  useEffect(() => {
    if (!user && !isAuthenticated()) return;

    const cachedTeam = getCachedData<Team | null>('team:my');
    const cachedStats = getCachedData<UserStats>('user:stats');
    if (cachedTeam !== undefined) setMyTeam(cachedTeam);
    if (cachedStats) setUserStats(cachedStats);

    Promise.all([
      fetchDeduped('team:my', () => teamApi.my())
        .then((res) => {
          const next = res.data || null;
          setMyTeam(next);
          setCachedData('team:my', next);
        })
        .catch(() => {}),
      fetchDeduped('user:stats', () => userApi.stats())
        .then((res) => {
          const next = res.data || null;
          setUserStats(next);
          if (next) setCachedData('user:stats', next);
        })
        .catch(() => {}),
    ]);
  }, [user]);

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    console.log('[Dashboard] Avatar upload started:', file.name, file.size, file.type);
    setAvatarUploading(true);
    try {
      const res = await uploadApi.avatar(file);
      console.log('[Dashboard] Avatar upload success:', res);
      await refreshUser();
      router.refresh();
    } catch (err) {
      console.error('[Dashboard] Avatar upload failed:', err);
    } finally {
      setAvatarUploading(false);
      if (avatarInputRef.current) avatarInputRef.current.value = '';
    }
  };

  const startEditingUsername = () => {
    setUsernameInput(displayUsername || user!.username);
    setEditingUsername(true);
    setUsernameError('');
    setUsernameSuccess('');
  };

  const cancelEditingUsername = () => {
    setEditingUsername(false);
    setUsernameError('');
    setUsernameSuccess('');
  };

  const saveUsername = async () => {
    const trimmed = usernameInput.trim();
    if (!trimmed) {
      setUsernameError('Username cannot be empty');
      return;
    }
    if (trimmed.length < 3) {
      setUsernameError('Username must be at least 3 characters');
      return;
    }
    if (!/^[a-zA-Z0-9_]+$/.test(trimmed)) {
      setUsernameError('Username must be letters, numbers, and underscores only (no spaces)');
      return;
    }
    if (trimmed === (displayUsername || user!.username)) {
      setEditingUsername(false);
      return;
    }
    setSavingUsername(true);
    setUsernameError('');
    setUsernameSuccess('');
    try {
      const res = await userApi.updateProfile({ username: trimmed });
      console.log('[Dashboard] Username update success:', res);
      setDisplayUsername(trimmed);
      setUsernameSuccess('Username updated successfully!');
      setTimeout(() => setUsernameSuccess(''), 3000);
      setEditingUsername(false);
      await refreshUser();
      router.refresh();
    } catch (err) {
      console.error('[Dashboard] Username update failed:', err);
      setUsernameError(getErrorMessage(err));
    } finally {
      setSavingUsername(false);
    }
  };

  if (loading || !user) {
    if (!loading && !user && isAuthenticated()) {
      return (
        <div className="max-w-md mx-auto px-4 py-20 text-center">
          <div className="glass-card rounded-2xl p-8">
            <AlertCircle className="w-10 h-10 text-yellow-400 mx-auto mb-4" />
            <h2 className="text-lg font-bold text-white mb-2">Connection issue</h2>
            <p className="text-sm text-zinc-400 mb-6">
              {authError || 'We could not reach the server, but your session is saved. Please try again.'}
            </p>
            <div className="flex gap-3 justify-center">
              <button
                onClick={() => refetch()}
                className="btn-fire px-5 py-2 rounded-lg font-semibold text-white"
              >
                Retry
              </button>
              <button
                onClick={async () => { await logout(); }}
                className="px-5 py-2 rounded-lg border border-white/10 text-zinc-300 hover:border-fire-500/50 transition-colors"
              >
                Log in instead
              </button>
            </div>
          </div>
        </div>
      );
    }
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-white/10 animate-pulse" />
            <div className="h-8 w-48 rounded-lg bg-white/10 animate-pulse" />
          </div>
          <div className="flex gap-2">
            <div className="h-10 w-28 rounded-xl bg-white/10 animate-pulse" />
            <div className="h-10 w-28 rounded-xl bg-white/10 animate-pulse" />
          </div>
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="glass-card rounded-2xl p-5 h-28 animate-pulse bg-white/5" />
          ))}
        </div>
        <div className="glass-card rounded-2xl p-6 h-64 animate-pulse bg-white/5" />
      </div>
    );
  }

  const myEntries = (Array.isArray(tournaments) ? tournaments : []).filter((t) => t?.isRegistered);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-6 app-page-shell">
      <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6 app-page-header">
          <div>
            <h1 className="text-3xl font-display font-bold text-white flex items-center gap-3 flex-wrap">
              <div className="relative inline-flex">
                <Avatar src={resolveAssetUrl(user.avatarUrl)} alt={displayUsername || user.displayName || user.username} size={40} />
                <button
                  onClick={() => avatarInputRef.current?.click()}
                  disabled={avatarUploading}
                  className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-yellow-500 border-2 border-zinc-900 flex items-center justify-center hover:bg-yellow-400 transition-colors disabled:opacity-50"
                >
                  {avatarUploading ? (
                    <Loader2 className="w-3 h-3 text-zinc-900 animate-spin" />
                  ) : (
                    <Pencil className="w-2.5 h-2.5 text-zinc-900" />
                  )}
                </button>
                <input
                  ref={avatarInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleAvatarUpload}
                  className="hidden"
                />
              </div>
              Welcome, <span className="gradient-text">{displayUsername || user.displayName || user.username}</span>
              {userStats && <LeagueBadge wins={userStats.totalWins} size="md" />}
            </h1>
            <p className="text-zinc-400 mt-1 app-desc">Your command center for NEOBATTLE</p>
          </div>
          <div className="flex items-center gap-3 flex-wrap">
            <Link
              href="/dashboard/verify"
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium border transition-colors ${
                (user.freeFireUid || user.freeFireId)
                  ? 'bg-green-500/10 text-green-400 border-green-500/20 hover:bg-green-500/20'
                  : 'bg-yellow-500/10 text-yellow-400 border-yellow-500/20'
              }`}
            >
              {(user.freeFireUid || user.freeFireId) ? <RefreshCw className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
              {(user.freeFireUid || user.freeFireId) ? 'Manage Free Fire ID' : 'Link your Free Fire ID'}
            </Link>
          </div>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-10">
          {[
            {
              icon: Wallet,
              label: 'Wallet Balance',
              value: user.wallet ? formatCurrency(user.wallet.balance) : '₹0',
              href: '/wallet',
              color: 'text-green-400',
            },
            {
              icon: Trophy,
              label: 'Active Tournaments',
              value: String(myEntries.length),
              href: '/tournaments',
              color: 'text-fire-400',
            },
            {
              icon: Users,
              label: 'Team',
              value: myTeam ? myTeam.name : 'No Team',
              href: '#',
              onClick: () => {
                teamApi.my().then((res) => setMyTeam(res.data || null)).catch(() => {});
                setTeamModalOpen(true);
              },
              color: 'text-blue-400',
            },
            {
              icon: Shield,
              label: 'Verification',
              value: (user.freeFireUid || user.freeFireId) ? 'Linked' : (user.isVerified ? 'Verified' : 'Not Linked'),
              color: (user.freeFireUid || user.freeFireId) ? 'text-green-400' : (user.isVerified ? 'text-green-400' : 'text-yellow-400'),
            },
          ].map((stat: any) => (
            <div
              key={stat.label}
              className={`glass-card rounded-xl p-5 hover:fire-glow transition-shadow ${stat.onClick ? 'cursor-pointer' : ''}`}
              onClick={stat.onClick}
            >
              <div className="flex items-center gap-3 mb-3">
                <stat.icon className={`w-5 h-5 ${stat.color}`} />
                <span className="text-sm text-zinc-400">{stat.label}</span>
              </div>
              <p className="text-xl font-bold text-white">{stat.value}</p>
              {stat.href && !stat.onClick && (
                <Link href={stat.href} className="text-xs text-fire-400 hover:text-fire-300 mt-2 inline-flex items-center gap-1">
                  Manage <ArrowRight className="w-3 h-3" />
                </Link>
              )}
            </div>
          ))}
        </div>

        <div className="grid lg:grid-cols-2 gap-6">
          <div className="glass-card rounded-2xl p-6">
            <h2 className="text-lg font-bold text-white mb-4 flex items-center gap-2">
              <Gamepad2 className="w-5 h-5 text-fire-400" />
              Player Profile
            </h2>
            <dl className="space-y-3">
              {[
                {
                  label: 'Username',
                  value: displayUsername || user.username,
                  editable: true,
                },
                {
                  label: 'Email',
                  value: user.email,
                },
                {
                  label: 'Free Fire ID',
                  value: user.freeFireUid || user.freeFireId || 'Not linked',
                  isFreeFire: true,
                  lastSyncedAt: user.lastSyncedAt,
                  isVerified: !!(user.freeFireUid || user.freeFireId),
                },
                {
                  label: 'In-Game Name',
                  value: user.inGameNickname || '—',
                },
                {
                  label: 'Level',
                  value: (user.inGameLevel != null ? String(user.inGameLevel) : (user.gameLevel ? String(user.gameLevel) : '—')),
                },
                {
                  label: 'Role',
                  value: user.role,
                },
              ].map((item: any) => {
                if (!item) return null;
                if (item.editable) {
                  return (
                    <div key={item.label} className="flex items-center justify-between gap-3 py-2 border-b border-white/5">
                      <dt className="text-sm text-zinc-400 shrink-0">{item.label}</dt>
                      <dd className="text-sm font-medium text-white flex items-center gap-1.5 min-w-0 justify-end">
                        {editingUsername ? (
                          <div className="flex items-center gap-1.5">
                            <input
                              type="text"
                              value={usernameInput}
                              onChange={(e) => { setUsernameInput(e.target.value); setUsernameError(''); }}
                              className="w-32 px-2 py-1 rounded-lg bg-white/5 border border-white/10 text-white text-sm focus:border-yellow-500/50 focus:outline-none"
                              autoFocus
                              onKeyDown={(e) => { if (e.key === 'Enter') saveUsername(); if (e.key === 'Escape') cancelEditingUsername(); }}
                            />
                            <button
                              onClick={saveUsername}
                              disabled={savingUsername}
                              className="p-1 rounded hover:bg-green-500/20 text-green-400 transition-colors disabled:opacity-50"
                            >
                              {savingUsername ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                            </button>
                            <button
                              onClick={cancelEditingUsername}
                              className="p-1 rounded hover:bg-red-500/20 text-red-400 transition-colors"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <>
                            {item.value as string}
                            <button onClick={startEditingUsername} className="p-0.5 rounded hover:bg-white/10 text-zinc-500 hover:text-yellow-400 transition-colors">
                              <Pencil className="w-3 h-3" />
                            </button>
                          </>
                        )}
                      </dd>
                    </div>
                  );
                }
                if (item.isFreeFire) {
                  const syncedAgo = item.lastSyncedAt
                    ? (() => {
                        const diff = Date.now() - new Date(item.lastSyncedAt).getTime();
                        const hrs = Math.floor(diff / 3600000);
                        if (hrs < 1) return 'synced < 1h ago';
                        if (hrs < 24) return `synced ${hrs}h ago`;
                        return `synced ${Math.floor(hrs / 24)}d ago`;
                      })()
                    : null;
                  return (
                    <div key={item.label} className="py-2 border-b border-white/5">
                      <div className="flex justify-between">
                        <dt className="text-sm text-zinc-400">{item.label}</dt>
                        <dd className="text-sm font-medium text-white flex items-center gap-1">
                          <span className="font-mono">{item.value as string}</span>
                          {item.isVerified ? (
                            <CheckCircle className="w-3.5 h-3.5 text-green-400" />
                          ) : null}
                          <Link href="/dashboard/verify" className="p-0.5 rounded hover:bg-white/10 text-zinc-500 hover:text-yellow-400 transition-colors" title={item.isVerified ? 'Manage' : 'Link Free Fire ID'}>
                            {item.isVerified ? <RefreshCw className="w-3 h-3" /> : <Pencil className="w-3 h-3" />}
                          </Link>
                        </dd>
                      </div>
                      {syncedAgo && (
                        <p className="text-xs text-zinc-500 text-right mt-0.5">{syncedAgo}</p>
                      )}
                    </div>
                  );
                }
                const label = Array.isArray(item) ? item[0] : (item?.label || '');
                const value = Array.isArray(item) ? item[1] : (item?.value ?? '—');
                  return (
                    <div key={label} className="flex items-center justify-between gap-3 py-2 border-b border-white/5">
                      <dt className="text-sm text-zinc-400 shrink-0">{label}</dt>
                      <dd className="text-sm font-medium text-white flex items-center gap-1 min-w-0 truncate justify-end">
                      {String(value ?? '—')}
                      {label === 'IGN' && user.ign && (
                        <CheckCircle className="w-3.5 h-3.5 text-green-400" />
                      )}
                      {label === 'Free Fire ID' && user.isVerified && (
                        <CheckCircle className="w-3.5 h-3.5 text-green-400" />
                      )}
                    </dd>
                  </div>
                );
              })}
            </dl>
            {usernameError && (
              <p className="text-xs text-red-400 mt-3 flex items-center gap-1">
                <AlertCircle className="w-3 h-3" /> {usernameError}
              </p>
            )}
            {usernameSuccess && (
              <p className="text-xs text-green-400 mt-3 flex items-center gap-1">
                <CheckCircle className="w-3 h-3" /> {usernameSuccess}
              </p>
            )}
          </div>

          <div className="glass-card rounded-2xl p-6">
            <h2 className="text-lg font-bold text-white mb-4">Quick Actions</h2>
            <div className="space-y-3">
              {[
                { href: '/tournaments', label: 'Browse Tournaments', icon: Trophy },
                { href: '/wallet', label: 'Manage Wallet', icon: Wallet },
                { href: '/dashboard/verify', label: (user.freeFireUid || user.freeFireId) ? 'Manage Free Fire ID' : 'Link Free Fire ID', icon: Shield },
              ].map((action) => (
                <Link
                  key={action.href}
                  href={action.href}
                  className="flex items-center justify-between p-4 rounded-xl bg-white/3 hover:bg-white/5 transition-colors group"
                >
                  <div className="flex items-center gap-3">
                    <action.icon className="w-5 h-5 text-fire-400" />
                    <span className="text-sm font-medium text-zinc-300 group-hover:text-white">{action.label}</span>
                  </div>
                  <ArrowRight className="w-4 h-4 text-zinc-600 group-hover:text-fire-400 transition-colors" />
                </Link>
              ))}
            </div>
          </div>
        </div>
      </motion.div>

      <TeamManagementModal
        open={teamModalOpen}
        onClose={() => setTeamModalOpen(false)}
        myTeam={myTeam}
        userId={user.id}
        onTeamChange={(updated) => {
          if (updated === null) {
            setMyTeam(null);
          } else if (updated) {
            setMyTeam(updated);
          } else {
            teamApi.my().then((res) => setMyTeam(res.data || null)).catch(() => {});
          }
        }}
      />
    </div>
  );
}
