import { Response } from 'express';
import fs from 'fs';
import path from 'path';
import multer from 'multer';
import { v4 as uuidv4 } from 'uuid';
import { prisma } from '../config/db';
import { AuthenticatedRequest } from '../middleware/authMiddleware';
import { UserRole, TournamentStatus, TransactionType, TransactionStatus, Prisma, RedeemStatus } from '@prisma/client';
import { Decimal } from '@prisma/client/runtime/library';
import { escrowService } from '../services/escrow.service';
import { notificationService } from '../services/notification.service';
import { fcmService, sanitizeInAppPath } from '../services/fcm.service';
import { detectKillsForTestFeed, CropRegion } from '../services/killDetectionService';
import { validateAmount } from '../config/walletLimits';

function formatCurrency(n: number): string {
  return `₹${n.toLocaleString('en-IN')}`;
}

function normalizeIdentifier(identifier: string): string {
  return identifier.trim();
}

async function findUserByIdentifier(identifier: string) {
  const key = normalizeIdentifier(identifier);
  if (!key) return null;

  return prisma.user.findFirst({
    where: {
      OR: [
        { id: key },
        { uid: key },
        { email: key.toLowerCase() },
      ],
    },
    select: { id: true, username: true, uid: true, email: true },
  });
}

export async function getDashboardStats(_req: AuthenticatedRequest, res: Response): Promise<void> {
  const [
    totalUsers,
    totalTournaments,
    activeTournaments,
    linkedPlayers,
    totalTransactions,
    recentUsers,
    platformCommissionAgg,
    pendingPayouts,
    pendingDeposits,
    pendingRedeems,
    totalHosts,
  ] = await Promise.all([
    prisma.user.count(),
    prisma.tournament.count(),
    prisma.tournament.count({ where: { status: TournamentStatus.ACTIVE } }),
    prisma.user.count({ where: { freeFireUid: { not: null } } }),
    prisma.transaction.count(),
    prisma.user.findMany({
      select: { id: true, uid: true, username: true, email: true, createdAt: true, role: true },
      orderBy: { createdAt: 'desc' },
      take: 10,
    }),
    prisma.tournament.aggregate({ _sum: { platformCommission: true } }),
    prisma.winnerProof.count({ where: { status: 'PENDING' } }),
    prisma.depositRequest.count({ where: { status: 'PENDING' } }),
    Promise.all([
      prisma.transaction.count({
        where: { type: TransactionType.WITHDRAWAL, status: TransactionStatus.PENDING },
      }),
      prisma.redeemRequest.count({ where: { status: 'PENDING' } }),
    ]).then(([txCount, reqCount]) => txCount + reqCount),
    prisma.user.count({ where: { role: 'HOST' } }),
  ]);

  res.json({
    success: true,
    data: {
      totalUsers,
      totalTournaments,
      activeTournaments,
      linkedPlayers,
      // kept for backward compatibility during transition
      pendingVerifications: 0,
      totalTransactions,
      totalCommissionCollected: Number(platformCommissionAgg._sum.platformCommission || 0),
      pendingPayouts,
      pendingDeposits,
      pendingRedeems,
      recentUsers,
      totalHosts,
    },
  });
}

export async function listAllUsers(req: AuthenticatedRequest, res: Response): Promise<void> {
  const page = parseInt(req.query.page as string) || 1;
  const limit = parseInt(req.query.limit as string) || 20;
  const skip = (page - 1) * limit;

  const [users, total] = await Promise.all([
    prisma.user.findMany({
      select: {
        id: true,
        uid: true,
        email: true,
        username: true,
        role: true,
        isActive: true,
        isVerified: true,
        createdAt: true,
        wallet: { select: { balance: true } },
      },
      skip,
      take: limit,
      orderBy: { createdAt: 'desc' },
    }),
    prisma.user.count(),
  ]);

  res.json({
    success: true,
    data: users.map((u) => ({
      ...u,
      wallet: u.wallet ? { balance: Number(u.wallet.balance) } : null,
    })),
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
  });
}

export async function updateUserRole(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { role } = req.body;
  const userId = req.params.id;

  if (!Object.values(UserRole).includes(role)) {
    res.status(400).json({ success: false, message: 'Invalid role' });
    return;
  }

  const user = await prisma.user.update({
    where: { id: userId },
    data: { role },
    select: { id: true, username: true, role: true },
  });

  res.json({ success: true, data: user });
}

export async function promoteUser(req: AuthenticatedRequest, res: Response): Promise<void> {
  const userId = req.params.id;

  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) {
    res.status(404).json({ success: false, message: 'User not found' });
    return;
  }

  if (user.role === 'SUPER_ADMIN' || user.role === 'ADMIN') {
    res.status(400).json({ success: false, message: 'Cannot promote admin users' });
    return;
  }

  const updated = await prisma.user.update({
    where: { id: userId },
    data: { role: 'HOST' },
    select: { id: true, username: true, email: true, role: true },
  });

  res.json({ success: true, message: 'User promoted to Host', data: updated });
}

export async function demoteUser(req: AuthenticatedRequest, res: Response): Promise<void> {
  const userId = req.params.id;

  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) {
    res.status(404).json({ success: false, message: 'User not found' });
    return;
  }

  if (user.role === 'SUPER_ADMIN' || user.role === 'ADMIN') {
    res.status(400).json({ success: false, message: 'Cannot demote admin users' });
    return;
  }

  const updated = await prisma.user.update({
    where: { id: userId },
    data: { role: 'PLAYER' },
    select: { id: true, username: true, email: true, role: true },
  });

  res.json({ success: true, message: 'User demoted to Player', data: updated });
}

export async function toggleUserActive(req: AuthenticatedRequest, res: Response): Promise<void> {
  const user = await prisma.user.findUnique({ where: { id: req.params.id } });
  if (!user) {
    res.status(404).json({ success: false, message: 'User not found' });
    return;
  }

  const updated = await prisma.user.update({
    where: { id: req.params.id },
    data: { isActive: !user.isActive },
    select: { id: true, username: true, isActive: true },
  });

  res.json({ success: true, data: updated });
}

export async function releaseTournamentPrizes(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  const tournamentId = req.params.id;
  const { winnerUserId } = req.body;

  const tournament = await prisma.tournament.findUnique({ where: { id: tournamentId } });
  if (!tournament) {
    res.status(404).json({ success: false, message: 'Tournament not found' });
    return;
  }

  const winnerWallet = await prisma.wallet.findUnique({ where: { userId: winnerUserId } });
  if (!winnerWallet) {
    res.status(404).json({ success: false, message: 'Winner wallet not found' });
    return;
  }

  const escrows = await escrowService.getTournamentEscrows(tournamentId);
  const heldEscrows = escrows.filter((e) => e.status === 'HELD');

  if (heldEscrows.length === 0) {
    res.status(400).json({ success: false, message: 'No held escrows for this tournament' });
    return;
  }

  const results = [];
  for (const escrow of heldEscrows) {
    const result = await escrowService.releaseToWinner(escrow.id, winnerWallet.id, winnerUserId);
    results.push(result);
  }

  await prisma.tournament.update({
    where: { id: tournamentId },
    data: { status: TournamentStatus.COMPLETED, endTime: new Date() },
  });

  notificationService.notifyTournamentCompleted(tournamentId).catch((err) => {
    console.error('[Admin] Failed to notify tournament completion:', err);
  });

  res.json({ success: true, message: 'Prizes released', data: results });
}

export async function refundTournament(req: AuthenticatedRequest, res: Response): Promise<void> {
  const tournamentId = req.params.id;

  const escrows = await escrowService.getTournamentEscrows(tournamentId);
  const heldEscrows = escrows.filter((e) => e.status === 'HELD');

  const results = [];
  for (const escrow of heldEscrows) {
    const userId = escrow.wallet.user.id;
    const result = await escrowService.refundEscrow(escrow.id, userId);
    results.push(result);
  }

  await prisma.tournament.update({
    where: { id: tournamentId },
    data: { status: TournamentStatus.CANCELLED },
  });

  await prisma.auditLog.create({
    data: {
      userId: req.user!.id,
      action: 'TOURNAMENT_REFUNDED',
      targetId: tournamentId,
      details: {
        tournamentId,
        refundedCount: results.filter((r) => r.success).length,
        totalHeldEscrows: heldEscrows.length,
        refundedAt: new Date().toISOString(),
      },
    },
  }).catch((err) => console.error('[AuditLog] Failed to log tournament refund:', err));

  res.json({ success: true, message: 'Tournament refunded', data: results });
}

export async function awardPrize(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { userId, amount, tournamentId } = req.body;

  if (!userId || !amount || !tournamentId) {
    res.status(400).json({ success: false, message: 'userId, amount, and tournamentId are required' });
    return;
  }

  const prizeAmount = Number(amount);
  if (!Number.isFinite(prizeAmount) || prizeAmount <= 0) {
    res.status(400).json({ success: false, message: 'Prize amount must be a valid number greater than 0' });
    return;
  }

  const tournament = await prisma.tournament.findUnique({ where: { id: tournamentId } });
  if (!tournament) {
    res.status(404).json({ success: false, message: 'Tournament not found' });
    return;
  }

  if (Number(tournament.entryFee) !== 0) {
    res.status(400).json({ success: false, message: 'Prize award is only available for free tournaments' });
    return;
  }

  const winner = await prisma.user.findUnique({ where: { id: userId } });
  if (!winner) {
    res.status(404).json({ success: false, message: 'User not found' });
    return;
  }

  const wallet = await prisma.wallet.findUnique({ where: { userId } });
  if (!wallet) {
    res.status(404).json({ success: false, message: 'Winner wallet not found' });
    return;
  }

  await prisma.$transaction([
    prisma.wallet.update({
      where: { id: wallet.id },
      data: { balance: { increment: prizeAmount } },
    }),
    prisma.transaction.create({
      data: {
        walletId: wallet.id,
        userId,
        type: TransactionType.PRIZE,
        status: TransactionStatus.COMPLETED,
        amount: new Decimal(prizeAmount),
        description: `Prize money awarded for tournament: ${tournament.title}`,
        metadata: { tournamentId, awardedBy: req.user!.id },
      },
    }),
    prisma.auditLog.create({
      data: {
        userId: req.user!.id,
        action: 'FREE_TOURNAMENT_PRIZE_AWARDED',
        targetId: tournamentId,
        details: {
          tournamentId,
          recipientUserId: userId,
          recipientUsername: winner.username,
          amount: prizeAmount,
          awardedAt: new Date().toISOString(),
        },
      },
    }),
  ]);

  res.json({
    success: true,
    message: `₹${prizeAmount} awarded to ${winner.username} for tournament "${tournament.title}"`,
  });
}

export async function verifyUserGameLevel(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { gameLevel } = req.body;
  const userId = req.params.id;

  if (gameLevel === undefined || gameLevel === null || gameLevel < 0) {
    res.status(400).json({ success: false, message: 'gameLevel is required and must be >= 0' });
    return;
  }

  try {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      res.status(404).json({ success: false, message: 'User not found' });
      return;
    }

    const updated = await prisma.user.update({
      where: { id: userId },
      data: { isVerified: true, gameLevel: Number(gameLevel) },
      select: { id: true, uid: true, username: true, freeFireId: true, isVerified: true, gameLevel: true },
    });

    res.json({ success: true, data: updated, message: `User verified with game level ${gameLevel}` });
  } catch (error) {
    console.error('[Admin] verifyUserGameLevel error:', error);
    res.status(500).json({ success: false, message: 'Failed to verify user' });
  }
}

export async function getRevenueStats(_req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const [totalDeposits, totalWithdrawals, totalPrizePayouts, totalPlatformCommission] = await Promise.all([
      prisma.transaction.aggregate({
        where: { type: TransactionType.DEPOSIT, status: TransactionStatus.COMPLETED },
        _sum: { amount: true },
      }),
      prisma.transaction.aggregate({
        where: { type: TransactionType.WITHDRAWAL, status: TransactionStatus.COMPLETED },
        _sum: { amount: true },
      }),
      prisma.transaction.aggregate({
        where: { type: TransactionType.PRIZE, status: TransactionStatus.COMPLETED },
        _sum: { amount: true },
      }),
      prisma.tournament.aggregate({
        _sum: { platformCommission: true },
      }),
    ]);

    res.json({
      success: true,
      data: {
        totalDeposits: Number(totalDeposits._sum.amount || 0),
        totalWithdrawals: Number(totalWithdrawals._sum.amount || 0),
        totalPrizePayouts: Number(totalPrizePayouts._sum.amount || 0),
        totalPlatformCommission: Number(totalPlatformCommission._sum.platformCommission || 0),
      },
    });
  } catch (error) {
    console.error('[Admin] getRevenueStats error:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch revenue stats' });
  }
}

export async function getTransactions(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const page = Math.max(1, parseInt(req.query.page as string) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit as string) || 20));
    const skip = (page - 1) * limit;
    const type = req.query.type as string | undefined;
    const status = req.query.status as string | undefined;

    const where: any = {};
    if (type) where.type = type;
    if (status) where.status = status;

    const [transactions, total] = await Promise.all([
      prisma.transaction.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
        include: { user: { select: { id: true, uid: true, username: true, email: true } } },
      }),
      prisma.transaction.count({ where }),
    ]);

    res.json({
      success: true,
      data: { transactions, total, page, limit, totalPages: Math.ceil(total / limit) },
    });
  } catch (error) {
    console.error('[Admin] getTransactions error:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch transactions' });
  }
}

export async function adjustWalletByUid(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { uid, amount, reason } = req.body;

  if (!uid || amount === undefined || amount === null || amount === 0) {
    res.status(400).json({ success: false, message: 'uid and non-zero amount are required' });
    return;
  }

  const user = await findUserByIdentifier(uid);
  if (!user) {
    res.status(404).json({ success: false, message: `User not found for identifier "${uid}"` });
    return;
  }

  const rawAmount = Number(amount);
  if (!Number.isFinite(rawAmount) || rawAmount === 0) {
    res.status(400).json({ success: false, message: 'Amount must be a valid non-zero number' });
    return;
  }
  const absValidation = validateAmount(Math.abs(rawAmount));
  if (!absValidation.valid) {
    res.status(400).json({ success: false, message: absValidation.message || 'Amount must have at most 2 decimal places' });
    return;
  }
  const isCredit = rawAmount > 0;
  const roundedAbs = absValidation.value;
  const absDecimal = new Decimal(roundedAbs.toFixed(2));

  try {
    await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      const wallet = await tx.wallet.findUnique({ where: { userId: user.id } });
      if (!wallet) throw new Error('Wallet not found');

      if (isCredit) {
        await tx.wallet.update({
          where: { id: wallet.id },
          data: { balance: { increment: absDecimal } },
        });
      } else {
        const deducted = await tx.wallet.updateMany({
          where: { id: wallet.id, balance: { gte: absDecimal } },
          data: { balance: { decrement: absDecimal } },
        });
        if (deducted.count === 0) {
          throw new Error(`Insufficient balance. ${user.username} has ${formatCurrency(Number(wallet.balance))}`);
        }
      }

      await tx.transaction.create({
        data: {
          walletId: wallet.id,
          userId: user.id,
          type: isCredit ? TransactionType.DEPOSIT : TransactionType.WITHDRAWAL,
          status: TransactionStatus.COMPLETED,
          amount: absDecimal,
          description: reason || `Admin ${isCredit ? 'credit' : 'debit'} adjustment (UID: ${uid})`,
          metadata: { adjustedBy: req.user!.id, isAdminAdjustment: true, userUid: uid },
        },
      });

      await tx.auditLog.create({
        data: {
          userId: req.user!.id,
          action: isCredit ? 'WALLET_ADMIN_CREDIT' : 'WALLET_ADMIN_DEBIT',
          targetId: user.id,
          details: {
            targetUserId: user.id,
            targetUid: user.uid,
            targetUsername: user.username,
            amount: isCredit ? roundedAbs : -roundedAbs,
            reason: reason || null,
            adjustedAt: new Date().toISOString(),
          },
        },
      });
    });

    res.json({
      success: true,
      message: `₹${roundedAbs} ${isCredit ? 'credited to' : 'debited from'} ${user.username} (${user.uid})`,
    });
  } catch (err: any) {
    console.error('[Admin] adjustWalletByUid error:', err);
    const msg = typeof err?.message === 'string' ? err.message : '';
    if (msg === 'Wallet not found' || msg.startsWith('Insufficient balance.')) {
      res.status(msg === 'Wallet not found' ? 404 : 400).json({ success: false, message: msg });
      return;
    }
    res.status(500).json({ success: false, message: 'Adjustment failed' });
  }
}

export async function adjustWallet(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { userId, amount, reason } = req.body;

  if (!userId || amount === undefined || amount === null || amount === 0) {
    res.status(400).json({ success: false, message: 'userId (or uid / email) and non-zero amount are required' });
    return;
  }

  const user = await findUserByIdentifier(userId);
  if (!user) {
    res.status(404).json({ success: false, message: `User not found for identifier "${userId}"` });
    return;
  }

  const rawAmount = Number(amount);
  if (!Number.isFinite(rawAmount) || rawAmount === 0) {
    res.status(400).json({ success: false, message: 'Amount must be a valid non-zero number' });
    return;
  }
  const absValidation = validateAmount(Math.abs(rawAmount));
  if (!absValidation.valid) {
    res.status(400).json({ success: false, message: absValidation.message || 'Amount must have at most 2 decimal places' });
    return;
  }
  const isCredit = rawAmount > 0;
  const roundedAbs = absValidation.value;
  const absDecimal = new Decimal(roundedAbs.toFixed(2));
  const targetUserId = user.id;

  try {
    await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      const wallet = await tx.wallet.findUnique({ where: { userId: targetUserId } });
      if (!wallet) throw new Error('Wallet not found');

      if (isCredit) {
        await tx.wallet.update({
          where: { id: wallet.id },
          data: { balance: { increment: absDecimal } },
        });
      } else {
        const deducted = await tx.wallet.updateMany({
          where: { id: wallet.id, balance: { gte: absDecimal } },
          data: { balance: { decrement: absDecimal } },
        });
        if (deducted.count === 0) {
          throw new Error(`Insufficient balance. User has ${formatCurrency(Number(wallet.balance))}`);
        }
      }

      await tx.transaction.create({
        data: {
          walletId: wallet.id,
          userId: targetUserId,
          type: isCredit ? TransactionType.DEPOSIT : TransactionType.WITHDRAWAL,
          status: TransactionStatus.COMPLETED,
          amount: absDecimal,
          description: reason || `Admin ${isCredit ? 'credit' : 'debit'} adjustment`,
          metadata: { adjustedBy: req.user!.id, isAdminAdjustment: true, userUid: user.uid },
        },
      });

      await tx.auditLog.create({
        data: {
          userId: req.user!.id,
          action: isCredit ? 'WALLET_ADMIN_CREDIT' : 'WALLET_ADMIN_DEBIT',
          targetId: targetUserId,
          details: {
            targetUserId,
            targetUid: user.uid,
            targetUsername: user.username,
            amount: isCredit ? roundedAbs : -roundedAbs,
            reason: reason || null,
            adjustedAt: new Date().toISOString(),
          },
        },
      });
    });

    res.json({
      success: true,
      message: `₹${roundedAbs} ${isCredit ? 'credited to' : 'debited from'} ${user.username} (${user.uid})`,
    });
  } catch (err: any) {
    console.error('[Admin] adjustWallet error:', err);
    const msg = typeof err?.message === 'string' ? err.message : '';
    if (msg === 'Wallet not found' || msg.startsWith('Insufficient balance.')) {
      res.status(msg === 'Wallet not found' ? 404 : 400).json({ success: false, message: msg });
      return;
    }
    res.status(500).json({ success: false, message: 'Adjustment failed' });
  }
}

export async function getSystemHealth(_req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({
      success: true,
      data: {
        database: 'healthy',
        timestamp: new Date().toISOString(),
        uptime: process.uptime(),
      },
    });
  } catch {
    res.status(503).json({ success: false, data: { database: 'unhealthy' } });
  }
}

export async function distributeTournamentPrizes(req: AuthenticatedRequest, res: Response): Promise<void> {
  const tournament = await prisma.tournament.findUnique({
    where: { id: req.params.id },
    include: {
      entries: {
        include: {
          user: { select: { id: true, username: true } },
          team: {
            include: {
              leader: { select: { id: true, username: true } },
              members: {
                include: { user: { select: { id: true, username: true } } },
              },
            },
          },
        },
      },
    },
  });

  if (!tournament) {
    res.status(404).json({ success: false, message: 'Tournament not found' });
    return;
  }

  if (tournament.status === TournamentStatus.PAID) {
    res.status(400).json({ success: false, message: 'Prizes for this tournament have already been distributed' });
    return;
  }

  if (tournament.status !== TournamentStatus.COMPLETED) {
    res.status(400).json({ success: false, message: 'Mark the tournament completed before distributing prizes' });
    return;
  }

  const isTeam = tournament.format === 'DUO' || tournament.format === 'SQUAD';
  const shares = [
    { placement: 1, amount: Number(tournament.prizeFirst) || 0, label: isTeam ? '1st Winning Team' : '1st Place' },
    { placement: 2, amount: Number(tournament.prizeSecond) || 0, label: isTeam ? '2nd Winning Team' : '2nd Place' },
    { placement: 3, amount: Number(tournament.prizeThird) || 0, label: isTeam ? '3rd Winning Team' : '3rd Place' },
  ].filter((s) => s.amount > 0);
  interface WinnerPayout {
    placement: number;
    label: string;
    amount: number;
    userId: string;
    username: string;
  }

  const winnerPayouts: WinnerPayout[] = [];

  for (const s of shares) {
    const entry = tournament.entries.find((e) => e.placement === s.placement);
    if (!entry) {
      res.status(400).json({
        success: false,
        message: `No winner entry recorded with placement #${s.placement} (${s.label}). Set player placements before distributing.`,
      });
      return;
    }

    const teamLeader = entry.user || entry.team?.leader || entry.team?.members.find((m) => m.role === 'LEADER')?.user || entry.team?.members[0]?.user;
    if (entry.team && teamLeader) {
      // Duo/Squad registration: full placement prize credited to captain/leader's wallet
      winnerPayouts.push({
        placement: s.placement,
        label: `${s.label} (${entry.team.name})`,
        amount: s.amount,
        userId: teamLeader.id,
        username: teamLeader.username,
      });
    } else if (entry.user) {
      winnerPayouts.push({
        placement: s.placement,
        label: s.label,
        amount: s.amount,
        userId: entry.user.id,
        username: entry.user.username,
      });
    } else {
      res.status(400).json({
        success: false,
        message: `Winner entry #${s.placement} has no associated user or team leader.`,
      });
      return;
    }
  }

  const hostAmount = Math.round(Number(tournament.hostCommission) || 0);
  const totalPrize = winnerPayouts.reduce((sum, w) => sum + w.amount, 0);
  const totalCollection = Math.round(Number(tournament.entryFee) * tournament.maxParticipants);
  const platformAmount = totalCollection > 0
    ? Math.max(0, totalCollection - hostAmount - totalPrize)
    : Math.round(Number(tournament.platformCommission) || 0);

  const adminUser = await prisma.user.findFirst({ where: { role: 'SUPER_ADMIN' }, orderBy: { createdAt: 'asc' } });
  const adminWallet = adminUser ? await prisma.wallet.findUnique({ where: { userId: adminUser.id } }) : null;
  const hostWallet = await prisma.wallet.findUnique({ where: { userId: tournament.creatorId } });

  const winPoints = tournament.gameMode === 'CLASH_SQUAD' ? 2 : 4;

  try {
    await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      // Atomic status transition - prevents concurrent double payouts
      const statusTransition = await tx.tournament.updateMany({
        where: {
          id: tournament.id,
          status: { not: TournamentStatus.PAID },
        },
        data: { status: TournamentStatus.PAID },
      });
      if (statusTransition.count === 0) {
        throw new Error('Tournament prizes have already been distributed');
      }

      // 1. Stamp placements on the entries for record-keeping
      for (const w of winnerPayouts) {
        await tx.tournamentEntry.updateMany({
          where: {
            tournamentId: tournament.id,
            OR: [
              { userId: w.userId },
              { team: { members: { some: { userId: w.userId } } } },
            ],
          },
          data: { placement: w.placement },
        });
      }

      // 2. Award leaderboard points & ensure individual entries exist for each winning player / team member
      for (const w of winnerPayouts) {
        const isWinner = w.placement === 1;
        const pointsToAdd = isWinner ? winPoints : 0;

        const existingEntry = await tx.tournamentEntry.findUnique({
          where: {
            tournamentId_userId: {
              tournamentId: tournament.id,
              userId: w.userId,
            },
          },
        });

        if (existingEntry) {
          await tx.tournamentEntry.update({
            where: { id: existingEntry.id },
            data: {
              placement: w.placement,
              ...(pointsToAdd > 0 ? { points: { increment: pointsToAdd } } : {}),
            },
          });
        } else {
          await tx.tournamentEntry.create({
            data: {
              tournamentId: tournament.id,
              userId: w.userId,
              placement: w.placement,
              points: pointsToAdd,
              isPaid: true,
            },
          });
        }
      }

      // Winner payouts
      for (const w of winnerPayouts) {
        if (w.amount > 0) {
          const wallet = await tx.wallet.findUnique({ where: { userId: w.userId } });
          if (!wallet) throw new Error(`Wallet missing for ${w.username} (${w.label})`);

          await tx.wallet.update({
            where: { id: wallet.id },
            data: { balance: { increment: w.amount } },
          });
          await tx.transaction.create({
            data: {
              walletId: wallet.id,
              userId: w.userId,
              type: TransactionType.PRIZE,
              status: TransactionStatus.COMPLETED,
              amount: new Decimal(w.amount),
              description: `${w.label} prize — ${tournament.title}`,
              reference: `DIST-${tournament.id.slice(0, 8)}-P${w.placement}-${w.userId.slice(-4)}`,
            },
          });
        }
      }

      // Host commission
      if (hostAmount > 0 && hostWallet) {
        await tx.wallet.update({
          where: { id: hostWallet.id },
          data: { balance: { increment: hostAmount } },
        });
        await tx.transaction.create({
          data: {
            walletId: hostWallet.id,
            userId: tournament.creatorId,
            type: TransactionType.PRIZE,
            status: TransactionStatus.COMPLETED,
            amount: new Decimal(hostAmount),
            description: `Host commission — ${tournament.title}`,
            reference: `DIST-${tournament.id.slice(0, 8)}-HOST`,
          },
        });
      }

      // Platform revenue
      if (platformAmount > 0 && adminWallet && adminUser) {
        await tx.wallet.update({
          where: { id: adminWallet.id },
          data: { balance: { increment: platformAmount } },
        });
        await tx.transaction.create({
          data: {
            walletId: adminWallet.id,
            userId: adminUser.id,
            type: TransactionType.PRIZE,
            status: TransactionStatus.COMPLETED,
            amount: new Decimal(platformAmount),
            description: `Platform commission — ${tournament.title}`,
            reference: `DIST-${tournament.id.slice(0, 8)}-PLAT`,
          },
        });
      }
    });

    // Notify winners and host
    for (const w of winnerPayouts) {
      notificationService.notifyWinnerPayout(w.userId, tournament.title, w.amount, w.label).catch((err) => {
        console.error(`[Notification] Failed to notify winner ${w.userId}:`, err);
      });
    }
    if (hostAmount > 0 && tournament.creatorId) {
      notificationService.notifyHostCommission(tournament.creatorId, tournament.title, hostAmount).catch((err) => {
        console.error(`[Notification] Failed to notify host ${tournament.creatorId}:`, err);
      });
    }

    const fmt = (n: number) => `₹${n.toLocaleString('en-IN')}`;
    res.json({
      success: true,
      message:
        `Distributed ${fmt(totalPrize)} to ${winnerPayouts.length} winner(s)` +
        (hostAmount > 0 ? ` + ${fmt(hostAmount)} host commission` : '') +
        (platformAmount > 0 ? ` (+${fmt(platformAmount)} platform revenue). Tournament marked as PAID.` : '. Tournament marked as PAID.'),
    });
  } catch (err: any) {
    console.error('[Admin] distributeTournamentPrizes error:', err);
    const msg = typeof err?.message === 'string' ? err.message : '';
    if (msg === 'Tournament prizes have already been distributed' || msg.startsWith('Wallet missing for ')) {
      res.status(msg.includes('already') ? 409 : 400).json({ success: false, message: msg });
      return;
    }
    res.status(500).json({ success: false, message: 'Distribution failed — no changes were saved' });
  }
}

export async function listWithdrawals(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    let statusParam = (req.query.status as string | undefined)?.toUpperCase();
    const reqPath = (req as any).path || (req as any).originalUrl || (req as any).url || '';
    if (!statusParam && typeof reqPath === 'string' && reqPath.includes('pending')) {
      statusParam = 'PENDING';
    }

    // 1. Query Transaction withdrawals
    let txWhere: Prisma.TransactionWhereInput = { type: TransactionType.WITHDRAWAL };
    if (statusParam && statusParam !== 'ALL') {
      if (statusParam === 'PENDING') {
        txWhere.status = TransactionStatus.PENDING;
      } else if (statusParam === 'COMPLETED' || statusParam === 'APPROVED') {
        txWhere.status = TransactionStatus.COMPLETED;
      } else if (statusParam === 'REJECTED' || statusParam === 'CANCELLED') {
        txWhere.status = { in: [TransactionStatus.CANCELLED, TransactionStatus.FAILED] };
      }
    }

    const txWithdrawals = await prisma.transaction.findMany({
      where: txWhere,
      include: {
        user: { select: { id: true, uid: true, username: true, email: true, freeFireId: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });

    // 2. Query RedeemRequest
    let redeemWhere: Prisma.RedeemRequestWhereInput = {};
    if (statusParam && statusParam !== 'ALL') {
      if (statusParam === 'PENDING') redeemWhere.status = RedeemStatus.PENDING;
      else if (statusParam === 'APPROVED') redeemWhere.status = RedeemStatus.APPROVED;
      else if (statusParam === 'COMPLETED') redeemWhere.status = RedeemStatus.COMPLETED;
      else if (statusParam === 'REJECTED') redeemWhere.status = RedeemStatus.REJECTED;
    }

    const redeemRequests = await prisma.redeemRequest.findMany({
      where: redeemWhere,
      include: {
        user: { select: { id: true, uid: true, username: true, email: true, freeFireId: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });

    // Format transactions
    const formattedTx = txWithdrawals.map((tx) => {
      const meta = (tx.metadata as any) || {};
      const payout = meta.payout || {};
      const method = payout.method || (meta.method ? meta.method : (tx.description?.includes('UPI') ? 'UPI' : 'BANK_TRANSFER'));

      let accountDetails = '';
      if (payout.upiId) {
        accountDetails = `UPI: ${payout.upiId}`;
      } else if (payout.bankAccountNumber) {
        accountDetails = `A/C: ${payout.bankAccountNumber} | IFSC: ${payout.bankIfsc || ''}${payout.accountHolderName ? ` | Name: ${payout.accountHolderName}` : ''}`;
      } else if (tx.description) {
        accountDetails = tx.description.replace(/^Withdrawal request to\s*/i, '').replace(/\s*—\s*pending.*$/i, '');
      }

      let status = tx.status as string;
      if (status === 'CANCELLED' || status === 'FAILED') status = 'REJECTED';

      return {
        id: tx.id,
        userId: tx.userId,
        amount: Number(tx.amount),
        type: method,
        status,
        accountDetails,
        payoutMethod: method,
        payoutDetails: payout,
        reference: tx.reference,
        description: tx.description,
        giftCode: meta.redeemCode || meta.giftCode || null,
        rejectionReason: meta.rejectionReason || null,
        createdAt: tx.createdAt.toISOString(),
        user: tx.user,
        source: 'TRANSACTION',
      };
    });

    // Deduplicate RedeemRequests that are already represented by a Transaction
    const linkedRedeemIds = new Set(
      txWithdrawals.map((tx) => (tx.metadata as any)?.redeemRequestId).filter(Boolean)
    );
    const unlinkedRedeemRequests = redeemRequests.filter((r) => !linkedRedeemIds.has(r.id));

    // Format redeem requests
    const formattedRedeem = unlinkedRedeemRequests.map((r) => ({
      id: r.id,
      userId: r.userId,
      amount: Number(r.amount),
      type: r.type,
      status: r.status as string,
      accountDetails: r.accountDetails || `${r.type} redemption`,
      payoutMethod: r.type,
      payoutDetails: null,
      reference: null,
      description: `Redeem request: ${r.type}`,
      giftCode: r.giftCode,
      rejectionReason: r.rejectionReason,
      createdAt: r.createdAt.toISOString(),
      user: r.user,
      source: 'REDEEM_REQUEST',
    }));

    const combined = [...formattedTx, ...formattedRedeem].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );

    res.json({
      success: true,
      data: combined,
    });
  } catch (error) {
    console.error('[Admin] listWithdrawals error:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch withdrawal requests' });
  }
}

export async function reviewWithdrawal(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { id } = req.params;
  const { status, reference, rejectionReason, giftCode } = req.body;
  const adminId = req.user!.id;

  if (!['COMPLETED', 'APPROVED', 'REJECTED'].includes(status)) {
    res.status(400).json({ success: false, message: 'Invalid status. Must be COMPLETED, APPROVED, or REJECTED.' });
    return;
  }

  try {
    const result = await prisma.$transaction(async (txClient) => {
      // 1. Lock Transaction row with FOR UPDATE (fail closed if DB lock fails)
      let lockedTx: any = null;
      const txRows = await txClient.$queryRaw<any[]>`
        SELECT id, status, type, amount, "walletId", "userId", reference, description, metadata
        FROM "Transaction"
        WHERE id = ${id}
        FOR UPDATE;
      `;
      if (txRows && txRows.length > 0) {
        lockedTx = txRows[0];
      }

      if (lockedTx && lockedTx.type === TransactionType.WITHDRAWAL) {
        if (lockedTx.status !== TransactionStatus.PENDING) {
          const err: any = new Error(`Withdrawal has already been ${lockedTx.status.toLowerCase()}`);
          err.statusCode = 400;
          throw err;
        }

        const meta = (typeof lockedTx.metadata === 'object' && lockedTx.metadata !== null) ? lockedTx.metadata : {};
        const linkedRedeemId = meta.redeemRequestId;
        const linkedRedemptionId = meta.redemptionId;

        if (status === 'COMPLETED' || status === 'APPROVED') {
          const ref = reference?.trim() || lockedTx.reference || `WTH-${Date.now().toString(36).toUpperCase()}`;
          const updatedMeta = {
            ...meta,
            approvedBy: adminId,
            approvedAt: new Date().toISOString(),
            ...(reference ? { reference: reference.trim() } : {}),
            ...(giftCode ? { giftCode: giftCode.trim() } : {}),
          };

          const claimTx = await txClient.transaction.updateMany({
            where: { id: lockedTx.id, status: TransactionStatus.PENDING },
            data: {
              status: TransactionStatus.COMPLETED,
              reference: ref,
              metadata: updatedMeta,
            },
          });
          if (claimTx.count === 0) {
            const err: any = new Error('Withdrawal has already been processed');
            err.statusCode = 409;
            throw err;
          }
          const updatedTx = { ...lockedTx, status: TransactionStatus.COMPLETED, reference: ref, metadata: updatedMeta };

          // Sync linked RedeemRequest inside the exact same atomic transaction
          if (linkedRedeemId) {
            await txClient.redeemRequest.updateMany({
              where: { id: linkedRedeemId, status: RedeemStatus.PENDING },
              data: {
                status: status === 'APPROVED' ? RedeemStatus.APPROVED : RedeemStatus.COMPLETED,
                giftCode: giftCode?.trim() || null,
                reviewedBy: adminId,
                reviewedAt: new Date(),
              },
            });
          }

          // Sync linked GiftCardRedemption inside the exact same atomic transaction
          if (linkedRedemptionId) {
            await txClient.giftCardRedemption.updateMany({
              where: { id: linkedRedemptionId, status: 'PENDING' },
              data: {
                status: 'APPROVED',
                code: giftCode?.trim() || null,
                reviewedAt: new Date(),
              },
            });
          }

          return {
            type: 'TRANSACTION',
            action: 'COMPLETED',
            tx: updatedTx,
            userId: lockedTx.userId,
            amount: Number(lockedTx.amount),
            reference: ref,
          };
        }

        if (status === 'REJECTED') {
          const reason = rejectionReason?.trim() || 'Withdrawal rejected by administrator';

          // Lock wallet row for update (fail closed on lock error)
          await txClient.$queryRaw`
            SELECT id, balance FROM "Wallet" WHERE id = ${lockedTx.walletId} FOR UPDATE;
          `;

          // Atomically claim PENDING withdrawal before refunding balance
          const updatedMeta = {
            ...meta,
            rejectedBy: adminId,
            rejectedAt: new Date().toISOString(),
            rejectionReason: reason,
          };
          const claimReject = await txClient.transaction.updateMany({
            where: { id: lockedTx.id, status: TransactionStatus.PENDING },
            data: {
              status: TransactionStatus.CANCELLED,
              metadata: updatedMeta,
            },
          });
          if (claimReject.count === 0) {
            const err: any = new Error('Withdrawal has already been processed');
            err.statusCode = 409;
            throw err;
          }
          const updatedTx = { ...lockedTx, status: TransactionStatus.CANCELLED, metadata: updatedMeta };

          // Refund the wallet balance exactly once
          await txClient.wallet.update({
            where: { id: lockedTx.walletId },
            data: { balance: { increment: lockedTx.amount } },
          });

          // Create REFUND transaction
          await txClient.transaction.create({
            data: {
              walletId: lockedTx.walletId,
              userId: lockedTx.userId,
              type: TransactionType.REFUND,
              status: TransactionStatus.COMPLETED,
              amount: lockedTx.amount,
              description: `Refund: Withdrawal of ₹${Number(lockedTx.amount)} rejected (${reason})`,
              metadata: { originalTransactionId: lockedTx.id, rejectionReason: reason },
            },
          });

          // Sync linked RedeemRequest inside the exact same atomic transaction
          if (linkedRedeemId) {
            await txClient.redeemRequest.updateMany({
              where: { id: linkedRedeemId, status: RedeemStatus.PENDING },
              data: {
                status: RedeemStatus.REJECTED,
                rejectionReason: reason,
                reviewedBy: adminId,
                reviewedAt: new Date(),
              },
            });
          }

          // Sync linked GiftCardRedemption inside the exact same atomic transaction
          if (linkedRedemptionId) {
            await txClient.giftCardRedemption.updateMany({
              where: { id: linkedRedemptionId, status: 'PENDING' },
              data: {
                status: 'REJECTED',
                reviewedAt: new Date(),
              },
            });
          }

          return {
            type: 'TRANSACTION',
            action: 'REJECTED',
            tx: updatedTx,
            userId: lockedTx.userId,
            amount: Number(lockedTx.amount),
            reason,
          };
        }
      }

      // 2. If not a Transaction, check if it's a RedeemRequest (fail closed on lock error)
      let lockedRedeem: any = null;
      const redeemRows = await txClient.$queryRaw<any[]>`
        SELECT id, status, amount, "userId", type, "accountDetails"
        FROM "RedeemRequest"
        WHERE id = ${id}
        FOR UPDATE;
      `;
      if (redeemRows && redeemRows.length > 0) {
        lockedRedeem = redeemRows[0];
      }

      if (lockedRedeem) {
        if (lockedRedeem.status !== RedeemStatus.PENDING) {
          const err: any = new Error(`Redeem request has already been ${lockedRedeem.status.toLowerCase()}`);
          err.statusCode = 400;
          throw err;
        }

        if (status === 'COMPLETED' || status === 'APPROVED') {
          const claimRedeem = await txClient.redeemRequest.updateMany({
            where: { id: lockedRedeem.id, status: RedeemStatus.PENDING },
            data: {
              status: status === 'APPROVED' ? RedeemStatus.APPROVED : RedeemStatus.COMPLETED,
              giftCode: giftCode?.trim() || null,
              reviewedBy: adminId,
              reviewedAt: new Date(),
            },
          });
          if (claimRedeem.count === 0) {
            const err: any = new Error('Redeem request has already been processed');
            err.statusCode = 409;
            throw err;
          }

          // Sync any linked Transaction while preserving existing metadata (e.g. redeemRequestId)
          const linkedTxs = await txClient.transaction.findMany({
            where: {
              type: TransactionType.WITHDRAWAL,
              status: TransactionStatus.PENDING,
              metadata: { path: ['redeemRequestId'], equals: lockedRedeem.id },
            },
            select: { id: true, metadata: true },
          });
          for (const lt of linkedTxs) {
            const prevMeta = typeof lt.metadata === 'object' && lt.metadata !== null ? (lt.metadata as Record<string, any>) : {};
            await txClient.transaction.updateMany({
              where: { id: lt.id, status: TransactionStatus.PENDING },
              data: {
                status: TransactionStatus.COMPLETED,
                metadata: {
                  ...prevMeta,
                  approvedBy: adminId,
                  approvedAt: new Date().toISOString(),
                  giftCode: giftCode?.trim() || null,
                },
              },
            });
          }

          return {
            type: 'REDEEM_REQUEST',
            action: 'COMPLETED',
            withdrawalId: lockedRedeem.id,
            userId: lockedRedeem.userId,
            amount: Number(lockedRedeem.amount),
          };
        }

        if (status === 'REJECTED') {
          const reason = rejectionReason?.trim() || 'Request denied by admin';
          const claimRedeemReject = await txClient.redeemRequest.updateMany({
            where: { id: lockedRedeem.id, status: RedeemStatus.PENDING },
            data: {
              status: RedeemStatus.REJECTED,
              rejectionReason: reason,
              reviewedBy: adminId,
              reviewedAt: new Date(),
            },
          });
          if (claimRedeemReject.count === 0) {
            const err: any = new Error('Redeem request has already been processed');
            err.statusCode = 409;
            throw err;
          }

          const wallet = await txClient.wallet.findUnique({ where: { userId: lockedRedeem.userId } });
          if (wallet) {
            await txClient.$queryRaw`
              SELECT id, balance FROM "Wallet" WHERE id = ${wallet.id} FOR UPDATE;
            `;

            await txClient.wallet.update({
              where: { id: wallet.id },
              data: { balance: { increment: lockedRedeem.amount } },
            });

            await txClient.transaction.create({
              data: {
                walletId: wallet.id,
                userId: lockedRedeem.userId,
                type: TransactionType.REFUND,
                status: TransactionStatus.COMPLETED,
                amount: lockedRedeem.amount,
                description: 'Redeem request rejected — funds returned',
                metadata: { redeemRequestId: lockedRedeem.id, rejectionReason: reason },
              },
            });
          }

          // Sync any linked Transaction while preserving existing metadata (e.g. redeemRequestId)
          const linkedTxs = await txClient.transaction.findMany({
            where: {
              type: TransactionType.WITHDRAWAL,
              status: TransactionStatus.PENDING,
              metadata: { path: ['redeemRequestId'], equals: lockedRedeem.id },
            },
            select: { id: true, metadata: true },
          });
          for (const lt of linkedTxs) {
            const prevMeta = typeof lt.metadata === 'object' && lt.metadata !== null ? (lt.metadata as Record<string, any>) : {};
            await txClient.transaction.updateMany({
              where: { id: lt.id, status: TransactionStatus.PENDING },
              data: {
                status: TransactionStatus.CANCELLED,
                metadata: {
                  ...prevMeta,
                  rejectedBy: adminId,
                  rejectedAt: new Date().toISOString(),
                  rejectionReason: reason,
                },
              },
            });
          }

          return {
            type: 'REDEEM_REQUEST',
            action: 'REJECTED',
            withdrawalId: lockedRedeem.id,
            userId: lockedRedeem.userId,
            amount: Number(lockedRedeem.amount),
            reason,
          };
        }
      }

      const notFoundErr: any = new Error('Withdrawal request not found');
      notFoundErr.statusCode = 404;
      throw notFoundErr;
    });

    // Write audit log immediately after commit
    await prisma.auditLog.create({
      data: {
        userId: adminId,
        action:
          result.action === 'COMPLETED'
            ? result.type === 'TRANSACTION'
              ? 'WITHDRAWAL_APPROVED'
              : 'REDEEM_APPROVED'
            : result.type === 'TRANSACTION'
            ? 'WITHDRAWAL_REJECTED'
            : 'REDEEM_REJECTED',
        targetId: result.type === 'TRANSACTION' ? result.tx.id : result.withdrawalId,
        details: {
          recordType: result.type,
          targetUserId: result.userId,
          amount: result.amount,
          action: result.action,
          reference: (result as any).reference || null,
          reason: (result as any).reason || null,
          reviewedAt: new Date().toISOString(),
        },
      },
    }).catch((err) => console.error('[AuditLog] Failed to log withdrawal review:', err));

    // Send notifications outside transaction
    if (result.type === 'TRANSACTION') {
      if (result.action === 'COMPLETED') {
        notificationService.sendToUser(result.userId, {
          type: 'PAYOUT_APPROVED',
          title: '✅ Withdrawal Successful',
          message: `Your withdrawal of ₹${result.amount} has been approved and processed!${result.reference ? ` Reference: ${result.reference}` : ''}`,
          link: '/wallet/history',
        }).catch((err) => console.error('[Notification] Failed to notify withdrawal approval:', err));

        // Push notification strictly outside and after database commit
        notificationService.notifyWithdrawalStatus({
          withdrawalId: result.tx.id,
          userId: result.userId,
          status: 'COMPLETED',
          type: 'TRANSACTION',
          linkedRedeemId: (result.tx.metadata as any)?.redeemRequestId,
          amount: Number(result.amount),
        }).catch((err) => {
          console.error(`[Push] Failed to notify withdrawalId: ${result.tx.id}, errorType: ${err?.name || 'Error'}`);
        });

        res.json({
          success: true,
          message: `Withdrawal of ₹${result.amount} approved and completed!`,
          data: result.tx,
        });
        return;
      } else if (result.action === 'REJECTED') {
        notificationService.sendToUser(result.userId, {
          type: 'PAYOUT_APPROVED',
          title: '❌ Withdrawal Request Rejected',
          message: `Your withdrawal request of ₹${result.amount} was rejected (${result.reason}). The amount has been refunded back to your wallet.`,
          link: '/wallet',
        }).catch((err) => console.error('[Notification] Failed to notify withdrawal rejection:', err));

        // Push notification strictly outside and after database commit
        notificationService.notifyWithdrawalStatus({
          withdrawalId: result.tx.id,
          userId: result.userId,
          status: 'REJECTED',
          type: 'TRANSACTION',
          linkedRedeemId: (result.tx.metadata as any)?.redeemRequestId,
        }).catch((err) => {
          console.error(`[Push] Failed to notify withdrawalId: ${result.tx.id}, errorType: ${err?.name || 'Error'}`);
        });

        res.json({
          success: true,
          message: `Withdrawal rejected and ₹${result.amount} refunded to user's wallet.`,
        });
        return;
      }
    } else if (result.type === 'REDEEM_REQUEST') {
      if (result.action === 'COMPLETED') {
        // Push notification strictly outside and after database commit
        notificationService.notifyWithdrawalStatus({
          withdrawalId: result.withdrawalId,
          userId: result.userId,
          status: 'COMPLETED',
          type: 'REDEEM_REQUEST',
          amount: Number(result.amount),
        }).catch((err) => {
          console.error(`[Push] Failed to notify withdrawalId: ${result.withdrawalId}, errorType: ${err?.name || 'Error'}`);
        });

        res.json({ success: true, message: `Redeem request marked as ${status.toLowerCase()}` });
        return;
      } else {
        // Push notification strictly outside and after database commit
        notificationService.notifyWithdrawalStatus({
          withdrawalId: result.withdrawalId,
          userId: result.userId,
          status: 'REJECTED',
          type: 'REDEEM_REQUEST',
        }).catch((err) => {
          console.error(`[Push] Failed to notify withdrawalId: ${result.withdrawalId}, errorType: ${err?.name || 'Error'}`);
        });

        res.json({ success: true, message: 'Redeem request rejected and refunded' });
        return;
      }
    }
  } catch (error: any) {
    if (error.statusCode) {
      res.status(error.statusCode).json({ success: false, message: error.message });
      return;
    }
    console.error('[Admin] reviewWithdrawal error:', error);
    res.status(500).json({ success: false, message: 'Failed to review withdrawal request' });
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Test AI Feed Video Upload & Processing (Playground)
// ─────────────────────────────────────────────────────────────────────────────
const TEST_UPLOAD_DIR = path.resolve(process.cwd(), 'uploads', 'kill-counter');
if (!fs.existsSync(TEST_UPLOAD_DIR)) {
  fs.mkdirSync(TEST_UPLOAD_DIR, { recursive: true });
}

const testVideoStorage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    if (!fs.existsSync(TEST_UPLOAD_DIR)) {
      fs.mkdirSync(TEST_UPLOAD_DIR, { recursive: true });
    }
    cb(null, TEST_UPLOAD_DIR);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase() || '.mp4';
    cb(null, `test_feed_${Date.now()}_${uuidv4().slice(0, 8)}${ext}`);
  },
});

const testVideoFilter = (_req: any, file: any, cb: any) => {
  const allowed = /\.(mp4|mkv|mov|webm|avi)$/i;
  if (allowed.test(file.originalname) || file.mimetype.startsWith('video/')) {
    cb(null, true);
  } else {
    cb(new Error('Only video files (.mp4, .mkv, .mov, .webm, .avi) are allowed'));
  }
};

const testUpload = multer({
  storage: testVideoStorage,
  fileFilter: testVideoFilter,
  limits: { fileSize: 250 * 1024 * 1024 }, // 250 MB
}).fields([
  { name: 'video', maxCount: 1 },
  { name: 'file', maxCount: 1 },
]);

export const uploadTestVideoMiddleware = (req: any, res: any, next: any) => {
  testUpload(req, res, (err: any) => {
    if (err) {
      return res.status(400).json({ success: false, message: err.message || 'File upload failed' });
    }
    if (req.files) {
      if (req.files.video?.[0]) {
        req.file = req.files.video[0];
      } else if (req.files.file?.[0]) {
        req.file = req.files.file[0];
      }
    }
    next();
  });
};

/**
 * POST /api/admin/test-ai-feed
 * Accepts a video file upload via multer.
 * Bypasses all database player checks and tournament ID restrictions.
 * Runs AI/OCR frame sampling and returns JSON with detected kills (killer, victim, weapon, timestamp, totalKillsFound).
 */
export async function testAiFeed(req: AuthenticatedRequest, res: Response): Promise<void> {
  const file = req.file;

  if (!file) {
    res.status(400).json({
      success: false,
      message: 'No video file uploaded. Please provide a video under "video" or "file".',
    });
    return;
  }

  let cropRegion: CropRegion | undefined;
  if (req.body.cropRegion) {
    try {
      cropRegion = typeof req.body.cropRegion === 'string'
        ? JSON.parse(req.body.cropRegion)
        : req.body.cropRegion;
    } catch (parseErr) {
      console.warn('[TestAIFeed] Failed to parse cropRegion, using full frames:', parseErr);
    }
  }

  const startTime = Date.now();
  const safeFileName = path.basename(file.path || '');
  const safeVideoPath = path.resolve(TEST_UPLOAD_DIR, safeFileName);
  if (!safeVideoPath.startsWith(path.resolve(TEST_UPLOAD_DIR))) {
    res.status(400).json({ success: false, message: 'Invalid video file path' });
    return;
  }

  try {
    console.log(
      `[TestAIFeed] Analyzing uploaded video: ${file.originalname} (${(file.size / (1024 * 1024)).toFixed(2)} MB)${
        cropRegion ? ` with crop region: ${JSON.stringify(cropRegion)}` : ''
      }`
    );

    const result = await detectKillsForTestFeed(safeVideoPath, cropRegion);
    const durationSeconds = Math.round((Date.now() - startTime) / 1000);

    console.log(`[TestAIFeed] Completed in ${durationSeconds}s. Found ${result.totalKillsFound} kills.`);

    res.json({
      success: true,
      message: result.apiError
        ? `Analysis completed with warnings: ${result.apiError}`
        : `Successfully analyzed gameplay video. Found ${result.totalKillsFound} kill feed event(s).`,
      totalKillsFound: result.totalKillsFound,
      kills: result.kills,
      cropDetails: result.cropDetails,
      apiError: result.apiError,
      data: {
        totalKillsFound: result.totalKillsFound,
        kills: result.kills,
        cropDetails: result.cropDetails,
        apiError: result.apiError,
        rawResponses: result.rawResponses,
        videoDetails: {
          fileName: file.originalname,
          fileSize: file.size,
          framesAnalyzed: result.framesAnalyzed,
          batchesProcessed: result.batchesProcessed,
          durationSeconds,
        },
      },
    });
  } catch (err: any) {
    console.error('[TestAIFeed] Error analyzing video:', err.message || err);
    const rawMsg = String(err.message || '');
    const isPathLeak = rawMsg.includes('/') || rawMsg.includes('\\') || rawMsg.includes('opt') || rawMsg.includes('src');
    const safeMsg = isPathLeak || !rawMsg
      ? 'Failed to analyze video feed. Please ensure the video format is supported and try again.'
      : rawMsg;

    res.status(500).json({
      success: false,
      message: safeMsg,
      totalKillsFound: 0,
      kills: [],
    });
  } finally {
    // Clean up uploaded video file from disk
    try {
      if (fs.existsSync(safeVideoPath)) {
        fs.unlinkSync(safeVideoPath);
        console.log('[TestAIFeed] Cleaned up temporary upload:', safeFileName);
      }
    } catch (cleanErr: any) {
      console.warn('[TestAIFeed] Failed to delete uploaded video:', safeFileName, cleanErr?.message || cleanErr);
    }
  }
}

/**
 * POST /api/admin/notifications/send
 * Sends broadcast or direct push notification (admin only, audit logged)
 */
export async function sendPushNotification(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const adminId = (req as any).user?.id;
    const userRole = (req as any).user?.role;
    if (!adminId || (userRole !== 'ADMIN' && userRole !== 'SUPER_ADMIN')) {
      res.status(403).json({ success: false, message: 'Admin access required' });
      return;
    }

    const { title, body, message, path: inAppPath, audience, target, targetUserId, targetUser } = req.body || {};
    const content = body || message;

    if (!title || typeof title !== 'string' || !title.trim()) {
      res.status(400).json({ success: false, message: 'Notification title is required' });
      return;
    }
    if (!content || typeof content !== 'string' || !content.trim()) {
      res.status(400).json({ success: false, message: 'Notification message is required' });
      return;
    }

    const cleanTitle = title.trim().slice(0, 100);
    const cleanBody = content.trim().slice(0, 300);
    const cleanPath = sanitizeInAppPath(inAppPath);

    let result = { successCount: 0, failureCount: 0 };
    const isSingle = audience === 'USER' || audience === 'single' || target === 'single';
    const recipient = targetUserId || targetUser;
    let resolvedUserId: string | null = null;

    if (isSingle) {
      if (!recipient || typeof recipient !== 'string') {
        res.status(400).json({ success: false, message: 'Target user is required for direct notification' });
        return;
      }

      // Check if recipient is a username, user ID, customId/uid (e.g. FA-1019), or email
      let targetId = recipient.trim();
      const userFound = await prisma.user.findFirst({
        where: {
          OR: [
            { id: targetId },
            { username: targetId },
            { uid: targetId },
            { uid: targetId.toUpperCase() },
            { email: targetId },
          ],
        },
        select: { id: true },
      });

      if (!userFound) {
        res.status(404).json({ success: false, message: `User "${recipient}" not found` });
        return;
      }
      resolvedUserId = userFound.id;

      result = await fcmService.sendToUser(resolvedUserId, {
        title: cleanTitle,
        body: cleanBody,
        path: cleanPath,
      });

      // Also create an in-app notification record
      try {
        await notificationService.sendToUser(resolvedUserId, {
          type: 'MATCH_UPDATE',
          title: cleanTitle,
          message: cleanBody,
          link: cleanPath,
        });
      } catch {}
    } else {
      // Default: ALL users
      result = await fcmService.sendToAll({
        title: cleanTitle,
        body: cleanBody,
        path: cleanPath,
      });
    }

    // Write to AuditLog
    await prisma.auditLog.create({
      data: {
        userId: adminId,
        action: 'ADMIN_PUSH_NOTIFICATION',
        targetId: isSingle ? resolvedUserId : null,
        details: {
          title: cleanTitle,
          body: cleanBody,
          path: cleanPath,
          audience: isSingle ? 'USER' : (audience || 'ALL'),
          targetUserId: isSingle ? resolvedUserId : undefined,
          sentCount: result.successCount,
          failedCount: result.failureCount,
          successCount: result.successCount,
          failureCount: result.failureCount,
          sent: result.successCount,
          failed: result.failureCount,
        },
      },
    });

    res.status(200).json({
      success: true,
      message: 'Notification sent successfully',
      sent: result.successCount,
      failed: result.failureCount,
      data: {
        sentCount: result.successCount,
        failedCount: result.failureCount,
        sent: result.successCount,
        failed: result.failureCount,
      },
      result: {
        successCount: result.successCount,
        failureCount: result.failureCount,
        sent: result.successCount,
        failed: result.failureCount,
      },
    });
  } catch (err: any) {
    console.error('[Admin] Error sending push notification:', err?.message || err);
    res.status(500).json({ success: false, message: 'Failed to send notification' });
  }
}

/**
 * GET /api/admin/notifications/history
 * Returns recent notification broadcasts from audit log
 */
export async function getPushNotificationHistory(_req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const logs = await prisma.auditLog.findMany({
      where: { action: 'ADMIN_PUSH_NOTIFICATION' },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });

    const adminIds = [...new Set(logs.map((l) => l.userId).filter(Boolean))] as string[];
    const admins =
      adminIds.length > 0
        ? await prisma.user.findMany({
            where: { id: { in: adminIds } },
            select: { id: true, username: true },
          })
        : [];
    const adminMap = new Map(admins.map((a) => [a.id, a.username]));

    const formatted = logs.map((log) => {
      const details = (log.details as any) || {};
      return {
        id: log.id,
        title: details.title || '',
        message: details.body || '',
        path: details.path || '/',
        target: details.audience || (log.targetId ? 'USER' : 'ALL'),
        targetUser: details.targetUserId || log.targetId || undefined,
        sentCount: details.sentCount ?? details.successCount ?? details.sent ?? 0,
        failedCount: details.failedCount ?? details.failureCount ?? details.failed ?? 0,
        createdAt: log.createdAt.toISOString(),
        admin: (log.userId && adminMap.get(log.userId)) || 'Admin',
      };
    });

    res.status(200).json({
      success: true,
      data: formatted,
    });
  } catch (err: any) {
    console.error('[Admin] Error fetching notification history:', err?.message || err);
    res.status(500).json({ success: false, message: 'Failed to fetch notification history' });
  }
}

