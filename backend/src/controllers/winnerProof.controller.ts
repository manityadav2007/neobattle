import { Response } from 'express';
import { prisma } from '../config/db';
import { AuthenticatedRequest } from '../middleware/authMiddleware';
import { TournamentStatus, WinnerProofStatus, TransactionStatus, TransactionType } from '@prisma/client';
import { Prisma } from '@prisma/client';
import { Decimal } from '@prisma/client/runtime/library';
import { gameProfileService } from '../services/gameProfile.service';
import { notificationService } from '../services/notification.service';

export async function submitWinnerProof(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { tournamentId, winnerUid, screenshotUrl } = req.body;
  const userId = req.user!.id;

  const tournament = await prisma.tournament.findUnique({
    where: { id: tournamentId },
  });

  if (!tournament) {
    res.status(404).json({ success: false, message: 'Tournament not found' });
    return;
  }

  if (tournament.creatorId !== userId && req.user!.role !== 'ADMIN' && req.user!.role !== 'SUPER_ADMIN') {
    res.status(403).json({ success: false, message: 'Only the tournament host can submit winner proof' });
    return;
  }

  if (tournament.status !== TournamentStatus.ACTIVE && tournament.status !== TournamentStatus.COMPLETED) {
    res.status(400).json({ success: false, message: 'Tournament must be active or completed' });
    return;
  }

  // Find registered entry matching winnerUid (either solo player or team member)
  const entry = await prisma.tournamentEntry.findFirst({
    where: {
      tournamentId,
      OR: [
        { user: { OR: [{ freeFireId: winnerUid }, { freeFireUid: winnerUid }] } },
        { team: { members: { some: { user: { OR: [{ freeFireId: winnerUid }, { freeFireUid: winnerUid }] } } } } },
      ],
    },
    include: {
      user: { select: { id: true, freeFireId: true, freeFireUid: true, ign: true, username: true } },
      team: {
        include: {
          members: {
            include: {
              user: { select: { id: true, freeFireId: true, freeFireUid: true, ign: true, username: true } },
            },
          },
        },
      },
    },
  });

  if (!entry) {
    res.status(404).json({
      success: false,
      message: `No registered player found in this tournament matching Free Fire UID "${winnerUid}"`,
    });
    return;
  }

  // Determine winning user ID (direct solo registrant or matched team member)
  let winningUserId: string | null = entry.userId;
  if (entry.team && entry.team.members.length > 0) {
    const memberMatch = entry.team.members.find(
      (m) => m.user.freeFireId === winnerUid || m.user.freeFireUid === winnerUid
    );
    if (memberMatch) {
      winningUserId = memberMatch.user.id;
    }
  }

  if (!winningUserId) {
    res.status(404).json({ success: false, message: 'Could not determine winning user account' });
    return;
  }

  const profile = await gameProfileService.fetchByUid(winnerUid);
  const winnerIgn = profile?.ign || `Player_${winnerUid.slice(-4)}`;

  const existing = await prisma.winnerProof.findUnique({
    where: { tournamentId_userId: { tournamentId, userId: winningUserId } },
  });

  if (existing) {
    res.status(409).json({ success: false, message: 'Winner proof already submitted for this entry' });
    return;
  }

  const proof = await prisma.winnerProof.create({
    data: {
      tournamentId,
      userId: winningUserId,
      winnerUid,
      winnerIgn,
      screenshotUrl,
    },
  });

  await prisma.tournament.update({
    where: { id: tournamentId },
    data: { status: TournamentStatus.PENDING_PAYOUT },
  });

  res.status(201).json({ success: true, data: proof, message: 'Winner proof submitted. Awaiting SUPER_ADMIN approval.' });
}

export async function listPendingPayouts(req: AuthenticatedRequest, res: Response): Promise<void> {
  const proofs = await prisma.winnerProof.findMany({
    where: { status: WinnerProofStatus.PENDING },
    include: {
      tournament: { select: { id: true, title: true, entryFee: true, prizePool: true } },
      user: { select: { id: true, username: true, ign: true, freeFireId: true } },
    },
    orderBy: { createdAt: 'desc' },
  });

  res.json({ success: true, data: proofs });
}

export async function reviewWinnerProof(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { status, rejectionReason } = req.body;
  const proofId = req.params.id;

  const proof = await prisma.winnerProof.findUnique({
    where: { id: proofId },
    include: { tournament: true, user: { select: { id: true, username: true } } },
  });
  if (!proof) {
    res.status(404).json({ success: false, message: 'Winner proof not found' });
    return;
  }

  if (proof.status !== WinnerProofStatus.PENDING) {
    res.status(400).json({ success: false, message: 'Already reviewed' });
    return;
  }

  if (status !== WinnerProofStatus.APPROVED && status !== WinnerProofStatus.REJECTED) {
    res.status(400).json({ success: false, message: 'Status must be APPROVED or REJECTED' });
    return;
  }

  if (status === WinnerProofStatus.REJECTED && !rejectionReason) {
    res.status(400).json({ success: false, message: 'Rejection reason required' });
    return;
  }

  let updated;
  const isApproved = status === WinnerProofStatus.APPROVED;
  const t = proof.tournament;
  const prizeAmount = t ? Math.round(Number(t.prizePool)) : 0;
  const hostAmount = t ? Math.round(Number(t.hostCommission)) : 0;
  const totalCollection = t ? Math.round(Number(t.entryFee) * t.maxParticipants) : 0;
  const adminAmount = t
    ? totalCollection > 0
      ? Math.max(0, totalCollection - hostAmount - prizeAmount)
      : Math.round(Number(t.platformCommission))
    : 0;

  let winnerWallet: { id: string } | null = null;
  let hostWallet: { id: string } | null = null;
  let adminUser: { id: string } | null = null;
  let adminWallet: { id: string } | null = null;

  if (isApproved && t) {
    winnerWallet = await prisma.wallet.findUnique({ where: { userId: proof.userId } });
    hostWallet = await prisma.wallet.findUnique({ where: { userId: t.creatorId } });
    adminUser = await prisma.user.findFirst({ where: { role: 'SUPER_ADMIN' }, orderBy: { createdAt: 'asc' } });
    adminWallet = adminUser ? await prisma.wallet.findUnique({ where: { userId: adminUser.id } }) : null;

    if (!winnerWallet) {
      res.status(404).json({ success: false, message: 'Winner wallet not found' });
      return;
    }
  }

  try {
    updated = await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      // 1. Atomically claim the pending proof first so concurrent requests cannot double-pay
      const proofClaim = await tx.winnerProof.updateMany({
        where: { id: proofId, status: WinnerProofStatus.PENDING },
        data: {
          status: status as WinnerProofStatus,
          reviewedBy: req.user!.id,
          reviewedAt: new Date(),
          rejectionReason: isApproved ? null : rejectionReason,
        },
      });
      if (proofClaim.count === 0) {
        throw new Error('ALREADY_REVIEWED');
      }

      if (isApproved && t) {
        // 2. Atomically transition tournament to PAID before crediting any wallet
        const tournamentClaim = await tx.tournament.updateMany({
          where: { id: proof.tournamentId, status: { not: TournamentStatus.PAID } },
          data: { status: TournamentStatus.PAID },
        });
        if (tournamentClaim.count === 0) {
          throw new Error('ALREADY_PAID');
        }

        const winPoints = t.gameMode === 'CLASH_SQUAD' ? 2 : 4;

        await tx.tournamentEntry.updateMany({
          where: { tournamentId: t.id, userId: proof.userId },
          data: { placement: 1, points: { increment: winPoints } },
        });

        if (prizeAmount > 0 && winnerWallet) {
          await tx.wallet.update({
            where: { id: winnerWallet.id },
            data: { balance: { increment: prizeAmount } },
          });
          await tx.transaction.create({
            data: {
              walletId: winnerWallet.id, userId: proof.userId,
              type: TransactionType.PRIZE, status: TransactionStatus.COMPLETED,
              amount: new Decimal(prizeAmount),
              description: `Prize from ${t.title}`, reference: `PRIZE-${proofId.slice(0, 8)}`,
            },
          });
        }
        if (hostAmount > 0 && hostWallet) {
          await tx.wallet.update({
            where: { id: hostWallet.id },
            data: { balance: { increment: hostAmount } },
          });
          await tx.transaction.create({
            data: {
              walletId: hostWallet.id, userId: t.creatorId,
              type: TransactionType.PRIZE, status: TransactionStatus.COMPLETED,
              amount: new Decimal(hostAmount),
              description: `Host commission from ${t.title}`, reference: `HOST-COMM-${proofId.slice(0, 8)}`,
            },
          });
        }
        if (adminAmount > 0 && adminWallet && adminUser) {
          await tx.wallet.update({
            where: { id: adminWallet.id },
            data: { balance: { increment: adminAmount } },
          });
          await tx.transaction.create({
            data: {
              walletId: adminWallet.id, userId: adminUser.id,
              type: TransactionType.PRIZE, status: TransactionStatus.COMPLETED,
              amount: new Decimal(adminAmount),
              description: `Platform commission from ${t.title}`, reference: `PLAT-COMM-${proofId.slice(0, 8)}`,
            },
          });
        }
      } else {
        await tx.tournament.update({
          where: { id: proof.tournamentId },
          data: { status: TournamentStatus.COMPLETED },
        });
      }

      return tx.winnerProof.findUnique({ where: { id: proofId } });
    });
  } catch (err: any) {
    if (err?.message === 'ALREADY_REVIEWED' || err?.message === 'ALREADY_PAID') {
      res.status(409).json({
        success: false,
        message: err.message === 'ALREADY_PAID'
          ? 'Tournament prizes have already been distributed'
          : 'Already reviewed',
      });
      return;
    }
    throw err;
  }

  if (isApproved && t) {
    if (prizeAmount > 0) {
      notificationService.notifyWinnerPayout(proof.userId, t.title, prizeAmount, '1st Place').catch((err) => {
        console.error(`[Notification] Failed to notify winner ${proof.userId}:`, err);
      });
    }
    if (hostAmount > 0 && t.creatorId) {
      notificationService.notifyHostCommission(t.creatorId, t.title, hostAmount).catch((err) => {
        console.error(`[Notification] Failed to notify host ${t.creatorId}:`, err);
      });
    }
    notificationService.notifyResultApproved(proof.tournamentId, t.title).catch((err) => {
      console.error('[Notification] Failed to send result notification:', err);
    });
  }

  const fmt = (n: number) => `₹${n.toLocaleString('en-IN')}`;

  const prizeDisplay = Math.round(Number(proof.tournament.prizePool));
  const hostDisplay = Math.round(Number(proof.tournament.hostCommission));
  const collDisplay = Math.round(Number(proof.tournament.entryFee) * proof.tournament.maxParticipants);
  const platDisplay = collDisplay > 0
    ? Math.max(0, collDisplay - hostDisplay - prizeDisplay)
    : Math.round(Number(proof.tournament.platformCommission));

  res.json({
    success: true,
    data: updated,
    message: status === WinnerProofStatus.APPROVED
      ? `Payout approved. Prize (${fmt(prizeDisplay)}) → Winner, Host commission (${fmt(hostDisplay)}) → Host, Platform commission (${fmt(platDisplay)}) → Admin.`
      : 'Winner proof rejected.',
  });
}
