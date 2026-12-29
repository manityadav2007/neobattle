import { Response } from 'express';
import { prisma } from '../config/db';
import { AuthenticatedRequest } from '../middleware/authMiddleware';
import { sanitizeUser, hashPassword, comparePassword } from '../utils/auth.utils';

export async function getProfile(req: AuthenticatedRequest, res: Response): Promise<void> {
  const user = await prisma.user.findUnique({
    where: { id: req.params.id },
    select: {
      id: true,
      username: true,
      displayName: true,
      avatarUrl: true,
      freeFireId: true,
      isVerified: true,
      role: true,
      createdAt: true,
      teamMemberships: {
        include: { team: { select: { id: true, name: true, tag: true, logoUrl: true } } },
      },
      tournamentEntries: {
        include: {
          tournament: { select: { id: true, title: true, status: true, startTime: true } },
        },
        orderBy: { registeredAt: 'desc' },
        take: 10,
      },
    },
  });

  if (!user) {
    res.status(404).json({ success: false, message: 'User not found' });
    return;
  }

  res.json({ success: true, data: user });
}

export async function updateProfile(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const { displayName, avatarUrl, freeFireId, username, notifyTournaments, notifyResults, notifyAlerts, pushNotificationsEnabled } = req.body;

    if (req.body.gameLevel !== undefined || req.body.isVerified !== undefined) {
      console.log('[User] Blocked attempt to update protected fields (gameLevel/isVerified) by user:', req.user!.id);
      delete req.body.gameLevel;
      delete req.body.isVerified;
    }

    console.log('[User] updateProfile called for user:', req.user!.id, 'with body:', JSON.stringify(req.body));

    if (username) {
      const existing = await prisma.user.findUnique({ where: { username } });
      if (existing && existing.id !== req.user!.id) {
        console.log('[User] Username already taken:', username);
        res.status(409).json({ success: false, message: 'Username is already taken' });
        return;
      }
    }

    if (freeFireId !== undefined) {
      const currentUser = await prisma.user.findUnique({
        where: { id: req.user!.id },
        select: { freeFireId: true, freeFireUid: true, isVerified: true },
      });
      const trimmedFfId = typeof freeFireId === 'string' ? freeFireId.trim() : '';
      const currentLinked = currentUser?.freeFireUid || currentUser?.freeFireId;
      if (currentUser?.isVerified && currentLinked && trimmedFfId !== currentLinked) {
        res.status(403).json({
          success: false,
          message: 'Your Free Fire UID is already verified and locked. Please contact an admin to change it.',
        });
        return;
      }

      if (trimmedFfId) {
        const existing = await prisma.user.findFirst({
          where: {
            OR: [{ freeFireId: trimmedFfId }, { freeFireUid: trimmedFfId }],
            NOT: { id: req.user!.id },
          },
          select: { id: true },
        });
        if (existing) {
          console.log('[User] FreeFire UID already linked:', trimmedFfId);
          res.status(409).json({
            success: false,
            message: 'This Free Fire UID is already linked to another account',
          });
          return;
        }
      }
    }

    const user = await prisma.user.update({
      where: { id: req.user!.id },
      data: {
        ...(displayName !== undefined && { displayName }),
        ...(avatarUrl !== undefined && { avatarUrl }),
        ...(freeFireId !== undefined && { freeFireId }),
        ...(username !== undefined && { username }),
        ...(notifyTournaments !== undefined && { notifyTournaments }),
        ...(notifyResults !== undefined && { notifyResults }),
        ...(notifyAlerts !== undefined && { notifyAlerts }),
        ...(pushNotificationsEnabled !== undefined && { pushNotificationsEnabled: Boolean(pushNotificationsEnabled) }),
      },
    });

    console.log('[User] Profile updated successfully for user:', req.user!.id);
    res.json({ success: true, data: sanitizeUser(user) });
  } catch (error) {
    console.error('[User] updateProfile error:', error);
    res.status(500).json({ success: false, message: 'Failed to update profile' });
  }
}

export async function changePassword(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { currentPassword, newPassword } = req.body;

  if (!currentPassword || !newPassword) {
    res.status(400).json({ success: false, message: 'currentPassword and newPassword are required' });
    return;
  }

  if (
    typeof newPassword !== 'string' ||
    newPassword.length < 8 ||
    !/[A-Z]/.test(newPassword) ||
    !/[a-z]/.test(newPassword) ||
    !/[0-9]/.test(newPassword)
  ) {
    res.status(400).json({
      success: false,
      message: 'New password must be at least 8 characters and contain uppercase, lowercase, and a number',
    });
    return;
  }

  const user = await prisma.user.findUnique({ where: { id: req.user!.id } });
  if (!user) {
    res.status(404).json({ success: false, message: 'User not found' });
    return;
  }

  const valid = await comparePassword(currentPassword, user.passwordHash);
  if (!valid) {
    res.status(401).json({ success: false, message: 'Current password is incorrect' });
    return;
  }

  const passwordHash = await hashPassword(newPassword);
  await prisma.$transaction([
    prisma.user.update({
      where: { id: user.id },
      data: { passwordHash },
    }),
    prisma.refreshToken.deleteMany({ where: { userId: user.id } }),
  ]);

  res.json({ success: true, message: 'Password updated successfully' });
}

export async function deleteAccount(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { password, confirmation } = req.body;

  const user = await prisma.user.findUnique({ where: { id: req.user!.id } });
  if (!user) {
    res.status(404).json({ success: false, message: 'User not found' });
    return;
  }

  // If user registered with email/password, verify password
  if (user.passwordHash && user.passwordHash.trim() !== '') {
    if (!password) {
      res.status(400).json({ success: false, message: 'Password is required' });
      return;
    }

    const valid = await comparePassword(password, user.passwordHash);
    if (!valid) {
      res.status(401).json({ success: false, message: 'Password is incorrect' });
      return;
    }
  } else {
    // OAuth user without password hash: allow deletion directly when authenticated
    if (confirmation && confirmation !== 'DELETE' && confirmation !== true && confirmation !== 'CONFIRM') {
      res.status(400).json({ success: false, message: 'Invalid confirmation' });
      return;
    }
  }

  await prisma.user.update({
    where: { id: user.id },
    data: { isActive: false },
  });

  res.json({ success: true, message: 'Account deactivated' });
}

export async function getLeaderboard(_req: AuthenticatedRequest, res: Response): Promise<void> {
  const entries = await prisma.tournamentEntry.groupBy({
    by: ['userId'],
    where: { userId: { not: null } },
    _sum: { points: true, kills: true },
    _count: { id: true },
    orderBy: { _sum: { points: 'desc' } },
    take: 50,
  });

  const userIds = entries.map((e) => e.userId!).filter(Boolean);
  const users = await prisma.user.findMany({
    where: { id: { in: userIds } },
    select: { id: true, username: true, displayName: true, avatarUrl: true, isVerified: true },
  });

  const userIdsForWins = entries.map((e) => e.userId!).filter(Boolean);
  const winCounts = await prisma.tournamentEntry.groupBy({
    by: ['userId'],
    where: { userId: { in: userIdsForWins }, placement: 1 },
    _count: { id: true },
  });
  const winMap = new Map<string, number>(winCounts.map((w) => [w.userId!, w._count.id]));

  function getLeague(wins: number): string {
    if (wins >= 30) return 'Diamond/Elite';
    if (wins >= 16) return 'Gold';
    if (wins >= 6) return 'Silver';
    return 'Bronze';
  }

  const userMap = new Map(users.map((u) => [u.id, u]));

  const leaderboard = entries
    .map((entry) => ({
      user: userMap.get(entry.userId!) || null,
      totalPoints: entry._sum.points || 0,
      totalKills: entry._sum.kills || 0,
      tournamentsPlayed: entry._count.id,
      totalWins: winMap.get(entry.userId!) || 0,
      league: getLeague(winMap.get(entry.userId!) || 0),
    }))
    .filter((entry) => entry.user !== null)
    .sort((a, b) => {
      if (b.totalPoints !== a.totalPoints) return b.totalPoints - a.totalPoints;
      if (b.totalWins !== a.totalWins) return b.totalWins - a.totalWins;
      if (b.totalKills !== a.totalKills) return b.totalKills - a.totalKills;
      return b.tournamentsPlayed - a.tournamentsPlayed;
    })
    .map((entry, index) => ({
      rank: index + 1,
      ...entry,
    }));

  res.json({ success: true, data: leaderboard });
}

export async function getUserStats(req: AuthenticatedRequest, res: Response): Promise<void> {
  const userId = req.params.id || req.user!.id;
  const isOwnerOrAdmin =
    userId === req.user!.id ||
    req.user!.role === 'ADMIN' ||
    req.user!.role === 'SUPER_ADMIN';

  const [entryCount, winCount, prizeTransactions] = await Promise.all([
    prisma.tournamentEntry.count({ where: { userId, placement: { not: null } } }),
    prisma.tournamentEntry.count({ where: { userId, placement: 1 } }),
    isOwnerOrAdmin
      ? prisma.transaction.findMany({
          where: { userId, type: 'PRIZE', status: 'COMPLETED' },
          select: { amount: true },
        })
      : Promise.resolve([]),
  ]);

  const winRate = entryCount > 0 ? Math.round((winCount / entryCount) * 100) : 0;

  let league = 'Bronze';
  if (winCount >= 30) league = 'Diamond/Elite';
  else if (winCount >= 16) league = 'Gold';
  else if (winCount >= 6) league = 'Silver';

  res.json({
    success: true,
    data: {
      totalTournamentsPlayed: entryCount,
      totalWins: winCount,
      ...(isOwnerOrAdmin && {
        totalPrizeMoney: prizeTransactions.reduce((sum, t) => sum + Number(t.amount), 0),
      }),
      winRate,
      league,
    },
  });
}

export async function searchUsers(req: AuthenticatedRequest, res: Response): Promise<void> {
  const rawQ = req.query.q;
  if (typeof rawQ !== 'string') {
    res.status(400).json({ success: false, message: 'Search query must be a valid string' });
    return;
  }
  const q = rawQ.trim();
  if (q.length < 2) {
    res.status(400).json({ success: false, message: 'Search query must be at least 2 characters' });
    return;
  }

  const users = await prisma.user.findMany({
    where: {
      OR: [
        { username: { contains: q, mode: 'insensitive' } },
        { displayName: { contains: q, mode: 'insensitive' } },
        { email: { contains: q, mode: 'insensitive' } },
        { uid: { contains: q, mode: 'insensitive' } },
        { freeFireId: { contains: q, mode: 'insensitive' } },
      ],
      isActive: true,
    },
    select: {
      id: true,
      uid: true,
      username: true,
      displayName: true,
      email: true,
      avatarUrl: true,
      isVerified: true,
      freeFireId: true,
    },
    take: 20,
  });

  res.json({ success: true, data: users });
}
