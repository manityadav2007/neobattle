import { Response } from 'express';
import { prisma } from '../config/db';
import { AuthenticatedRequest } from '../middleware/authMiddleware';
import { Decimal } from '@prisma/client/runtime/library';
import { GameMode, Platform, TournamentFormat, TournamentStatus, TournamentType } from '@prisma/client';
import { validatePrizePool } from '../services/commission.service';
import { escrowService } from '../services/escrow.service';
import { notificationService } from '../services/notification.service';
import { cacheDel, cacheDelPattern } from '../config/redis';

export async function getMyTournaments(req: AuthenticatedRequest, res: Response): Promise<void> {
  const tournaments = await prisma.tournament.findMany({
    where: { creatorId: req.user!.id },
    include: {
      _count: { select: { entries: true } },
      entries: {
        include: {
          user: { select: { id: true, username: true, ign: true, inGameNickname: true, freeFireId: true, freeFireUid: true, gameLevel: true, inGameLevel: true, isVerified: true } },
          team: {
            select: {
              id: true,
              name: true,
              tag: true,
              members: {
                include: {
                  user: { select: { id: true, username: true, ign: true, inGameNickname: true, freeFireId: true, freeFireUid: true, gameLevel: true, inGameLevel: true, isVerified: true } },
                },
              },
            },
          },
        },
      },
    },
    orderBy: { createdAt: 'desc' },
  });

  const data = tournaments.map((t) => {
    const isTeam = t.format === 'DUO' || t.format === 'SQUAD';
    return {
      ...t,
      entries: isTeam ? t.entries.filter((e) => e.teamId !== null || e.team !== null) : t.entries,
    };
  });

  res.json({ success: true, data });
}

export async function createTournament(req: AuthenticatedRequest, res: Response): Promise<void> {
  const data = req.body;

  const entryFeeValue = Number(data.entryFee);
  const isFree =
    data.isFree === true ||
    !Number.isFinite(entryFeeValue) ||
    entryFeeValue <= 0;

  const entryFeeNum = isFree ? 0 : entryFeeValue;
  const prizePoolNum = isFree ? 0 : Number(data.prizePool);
  const maxPlayers = data.maxParticipants;

  if (data.tournamentFormat === 'PER_KILL' && data.format !== 'SOLO') {
    res.status(400).json({ success: false, message: 'Per-Kill tournament format is only allowed for Solo tournaments' });
    return;
  }

  const tourFormat: TournamentType = (data.format === 'SOLO' && data.tournamentFormat === 'PER_KILL') ? 'PER_KILL' : 'PLACEMENT';
  const isPerKill = tourFormat === 'PER_KILL';
  const perKillRateNum = isPerKill && data.perKillRate != null ? new Decimal(Number(data.perKillRate)) : null;
  const booyahPrizeNum = isPerKill && data.booyahPrize != null ? new Decimal(Number(data.booyahPrize)) : null;

  if (!isFree) {
    const validation = validatePrizePool(entryFeeNum, maxPlayers, prizePoolNum, data.gameMode, {
      isPerKill,
      booyahPrize: Number(data.booyahPrize) || 0,
      perKillRate: Number(data.perKillRate) || 0,
    });
    if (!validation.valid) {
      res.status(400).json({ success: false, message: validation.message, breakdown: validation.breakdown });
      return;
    }

    const lastTour = await prisma.tournament.findFirst({ orderBy: { uid: 'desc' } });
    const lastTourNum = lastTour?.uid ? parseInt(lastTour.uid.replace('T-', '')) || 9000 : 9000;
    const tourUid = `T-${lastTourNum + 1}`;

    const tournament = await prisma.tournament.create({
      data: {
        uid: tourUid,
        title: data.title,
        description: data.description,
        format: data.format as TournamentFormat,
        tournamentFormat: tourFormat,
        perKillRate: perKillRateNum,
        booyahPrize: booyahPrizeNum,
        platform: (data.platform as Platform) || 'MOBILE',
        gameMode: (data.gameMode as GameMode) || 'FULL_MAP',
        requiredLevel: parseInt(String(data.requiredLevel ?? data.minLevel ?? 0), 10) || 0,
        entryFee: new Decimal(entryFeeNum),
        prizePool: new Decimal(prizePoolNum),
        maxParticipants: data.maxParticipants,
        mapName: data.mapName,
        rules: data.rules,
        status: TournamentStatus.REGISTRATION,
        registrationStart: new Date(data.registrationStart),
        registrationEnd: new Date(data.registrationEnd),
        startTime: new Date(data.startTime),
        creatorId: req.user!.id,
        platformCommission: new Decimal(validation.breakdown.platformCommission),
        hostCommission: new Decimal(validation.breakdown.hostCommission),
        remainingPool: new Decimal(validation.breakdown.remainingPool),
        prizeFirst: isPerKill ? (booyahPrizeNum ?? new Decimal(0)) : (data.prizeFirst !== undefined ? new Decimal(data.prizeFirst) : new Decimal(0)),
        prizeSecond: isPerKill ? null : (data.prizeSecond !== undefined && data.prizeSecond !== null ? new Decimal(data.prizeSecond) : null),
        prizeThird: isPerKill ? null : (data.prizeThird !== undefined && data.prizeThird !== null ? new Decimal(data.prizeThird) : null),
      },
      include: { creator: { select: { id: true, username: true } } },
    });

    // Fire-and-forget: notify subscribed users about the new tournament
    notificationService.notifyNewTournament(tournament.id, tournament.title, entryFeeNum, {
      mode: tournament.gameMode,
      prizePool: tournament.prizePool?.toString(),
      name: tournament.title,
    }).catch((err) => {
      console.error('[Host] Failed to send new-tournament notifications:', err);
    });

    res.status(201).json({ success: true, data: tournament, breakdown: validation.breakdown });
    return;

  }

  // Free tournament — skip budget validation, zero out all commission fields
  const lastTour = await prisma.tournament.findFirst({ orderBy: { uid: 'desc' } });
  const lastTourNum = lastTour?.uid ? parseInt(lastTour.uid.replace('T-', '')) || 9000 : 9000;
  const tourUid = `T-${lastTourNum + 1}`;

  const tournament = await prisma.tournament.create({
    data: {
      uid: tourUid,
      title: data.title,
      description: data.description,
      format: data.format as TournamentFormat,
      tournamentFormat: tourFormat,
      perKillRate: perKillRateNum,
      booyahPrize: booyahPrizeNum,
      platform: (data.platform as Platform) || 'MOBILE',
      gameMode: (data.gameMode as GameMode) || 'FULL_MAP',
      requiredLevel: parseInt(String(data.requiredLevel ?? data.minLevel ?? 0), 10) || 0,
      entryFee: new Decimal(0),
      prizePool: new Decimal(Number(data.prizePool) || 0),
      maxParticipants: data.maxParticipants,
      mapName: data.mapName,
      rules: data.rules,
      status: TournamentStatus.REGISTRATION,
      registrationStart: new Date(data.registrationStart),
      registrationEnd: new Date(data.registrationEnd),
      startTime: new Date(data.startTime),
      creatorId: req.user!.id,
      platformCommission: new Decimal(0),
      hostCommission: new Decimal(0),
      remainingPool: new Decimal(0),
      prizeFirst: isPerKill ? (booyahPrizeNum ?? new Decimal(0)) : new Decimal(Number(data.prizeFirst) || 0),
      prizeSecond: isPerKill ? null : (data.prizeSecond != null && Number(data.prizeSecond) > 0 ? new Decimal(Number(data.prizeSecond)) : null),
      prizeThird: isPerKill ? null : (data.prizeThird != null && Number(data.prizeThird) > 0 ? new Decimal(Number(data.prizeThird)) : null),
    },
    include: { creator: { select: { id: true, username: true } } },
  });

  // Fire-and-forget: notify subscribed users about the new free tournament
  notificationService.notifyNewTournament(tournament.id, tournament.title, 0, {
    mode: tournament.gameMode,
    prizePool: tournament.prizePool?.toString(),
    name: tournament.title,
  }).catch((err) => {
    console.error('[Host] Failed to send new-tournament notifications:', err);
  });

  res.status(201).json({ success: true, data: tournament });
}

export async function completeTournament(req: AuthenticatedRequest, res: Response): Promise<void> {
  const tournamentId = req.params.id;

  const tournament = await prisma.tournament.findUnique({
    where: { id: tournamentId },
    include: {
      entries: {
        where: { placement: 1 },
        include: { user: { include: { wallet: true } } },
      },
      _count: { select: { entries: true } },
    },
  });

  if (!tournament) {
    res.status(404).json({ success: false, message: 'Tournament not found' });
    return;
  }

  if (tournament.creatorId !== req.user!.id && req.user!.role !== 'SUPER_ADMIN') {
    res.status(403).json({ success: false, message: 'Not authorized' });
    return;
  }

  if (
    tournament.status === TournamentStatus.COMPLETED ||
    tournament.status === TournamentStatus.PAID ||
    tournament.status === TournamentStatus.CANCELLED
  ) {
    res.status(400).json({ success: false, message: `Tournament is already ${tournament.status.toLowerCase()}` });
    return;
  }

  const winnerEntries = tournament.entries.filter((e) => e.placement === 1);
  if (winnerEntries.length === 0) {
    res.status(400).json({ success: false, message: 'No winner entry found. Update placement to 1 first.' });
    return;
  }

  const winner = winnerEntries[0];
  const winnerWallet = winner.user?.wallet;
  if (!winnerWallet) {
    res.status(400).json({ success: false, message: 'Winner wallet not found' });
    return;
  }

  const hostCommissionNum = Number(tournament.hostCommission);
  const platformCommissionNum = Number(tournament.platformCommission);
  const prizePoolNum = Number(tournament.prizePool);
  const totalEntryCollection = Number(tournament.remainingPool) + hostCommissionNum + platformCommissionNum;
  const fractionalSurplus = prizePoolNum > 0 ? totalEntryCollection - prizePoolNum - hostCommissionNum - platformCommissionNum : 0;
  const adminAmount = platformCommissionNum + (fractionalSurplus > 0 ? fractionalSurplus : 0);

  const ownerEmail = (process.env.OWNER_EMAIL || '').trim().toLowerCase();
  const adminUser = await prisma.user.findFirst({
    where: ownerEmail
      ? { OR: [{ role: 'SUPER_ADMIN' }, { email: ownerEmail }] }
      : { role: 'SUPER_ADMIN' },
    orderBy: { createdAt: 'asc' },
  });

  try {
    const updated = await prisma.$transaction(async (tx) => {
      // 1. Atomic status transition check - prevents concurrent execution
      const transition = await tx.tournament.updateMany({
        where: {
          id: tournamentId,
          status: { notIn: [TournamentStatus.COMPLETED, TournamentStatus.PAID, TournamentStatus.CANCELLED] },
        },
        data: { status: TournamentStatus.COMPLETED, endTime: new Date() },
      });

      if (transition.count === 0) {
        throw new Error('Tournament has already been completed or paid out');
      }

      // 2. Host commission
      if (hostCommissionNum > 0) {
        const hostWallet = await tx.wallet.findUnique({ where: { userId: tournament.creatorId } });
        if (hostWallet) {
          await tx.wallet.update({
            where: { id: hostWallet.id },
            data: { balance: { increment: hostCommissionNum } },
          });
          await tx.transaction.create({
            data: {
              walletId: hostWallet.id,
              userId: tournament.creatorId,
              type: 'PRIZE',
              status: 'COMPLETED',
              amount: new Decimal(hostCommissionNum),
              description: `Host commission for: ${tournament.title}`,
              reference: `HOST-${tournamentId.slice(0, 8)}-${Date.now().toString(36)}`,
            },
          });
        }
      }

      // 3. Platform commission
      if (adminAmount > 0 && adminUser) {
        let adminWallet = await tx.wallet.findUnique({ where: { userId: adminUser.id } });
        if (!adminWallet) {
          adminWallet = await tx.wallet.create({ data: { userId: adminUser.id } });
        }
        await tx.wallet.update({
          where: { id: adminWallet.id },
          data: { balance: { increment: adminAmount } },
        });
        await tx.transaction.create({
          data: {
            walletId: adminWallet.id,
            userId: adminUser.id,
            type: 'PRIZE',
            status: 'COMPLETED',
            amount: new Decimal(adminAmount),
            description: `Platform commission + surplus for: ${tournament.title}`,
            reference: `PLAT-${tournamentId.slice(0, 8)}-${Date.now().toString(36)}`,
          },
        });
      }

      // 4. Winner placement prize
      if (prizePoolNum > 0) {
        await tx.wallet.update({
          where: { id: winnerWallet.id },
          data: { balance: { increment: prizePoolNum } },
        });
        await tx.transaction.create({
          data: {
            walletId: winnerWallet.id,
            userId: winner.user!.id,
            type: 'PRIZE',
            status: 'COMPLETED',
            amount: new Decimal(prizePoolNum),
            description: `Winner prize for: ${tournament.title}`,
            reference: `WIN-${tournamentId.slice(0, 8)}-${Date.now().toString(36)}`,
          },
        });
      }

      return tx.tournament.findUnique({ where: { id: tournamentId } });
    });

    // 5. Release escrows if any
    const escrows = await escrowService.getTournamentEscrows(tournamentId);
    const heldEscrows = escrows.filter((e) => e.status === 'HELD');
    for (const escrow of heldEscrows) {
      await escrowService.releaseToWinner(escrow.id, winnerWallet.id, winner.user!.id);
    }

    // Notify participants and winner
    notificationService.notifyTournamentCompleted(tournamentId, tournament.title).catch((err) => {
      console.error('[Host] Failed to notify tournament completion:', err);
    });
    if (prizePoolNum > 0) {
      notificationService.notifyWinnerPayout(winner.user!.id, tournament.title, prizePoolNum, '1st Place').catch((err) => {
        console.error('[Host] Failed to notify winner payout:', err);
      });
    }

    res.json({
      success: true,
      message: `Tournament completed! Winner: ${winner.user?.username || 'Unknown'}. Prize: ₹${prizePoolNum}. Host commission: ₹${hostCommissionNum}`,
      data: updated,
    });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message || 'Failed to complete tournament' });
  }
}

export async function updateTournamentStatus(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { status } = req.body;
  const tournament = await prisma.tournament.findUnique({
    where: { id: req.params.id },
  });

  if (!tournament) {
    res.status(404).json({ success: false, message: 'Tournament not found' });
    return;
  }

  if (tournament.creatorId !== req.user!.id && req.user!.role !== 'ADMIN' && req.user!.role !== 'SUPER_ADMIN') {
    res.status(403).json({ success: false, message: 'Not authorized' });
    return;
  }

  const updated = await prisma.tournament.update({
    where: { id: req.params.id },
    data: { status: status as TournamentStatus },
  });

  if (status === TournamentStatus.COMPLETED || status === 'COMPLETED') {
    notificationService.notifyTournamentCompleted(updated.id, tournament.title).catch((err) => {
      console.error('[Host] Failed to notify tournament completion:', err);
    });
  }

  res.json({ success: true, data: updated });
}

export async function delayTournament(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { newStartTime } = req.body;
  const tournament = await prisma.tournament.findUnique({
    where: { id: req.params.id },
  });

  if (!tournament) {
    res.status(404).json({ success: false, message: 'Tournament not found' });
    return;
  }

  if (tournament.creatorId !== req.user!.id && req.user!.role !== 'ADMIN' && req.user!.role !== 'SUPER_ADMIN') {
    res.status(403).json({ success: false, message: 'Not authorized' });
    return;
  }

  if (tournament.delayedCount >= 3) {
    res.status(400).json({ success: false, message: 'Maximum 3 delays allowed per tournament' });
    return;
  }

  const newDate = new Date(newStartTime);
  if (newDate <= tournament.startTime) {
    res.status(400).json({ success: false, message: 'New start time must be after current start time' });
    return;
  }

  const updated = await prisma.tournament.update({
    where: { id: req.params.id },
    data: {
      startTime: newDate,
      delayedCount: { increment: 1 },
      delayedAt: new Date(),
      status: tournament.status === TournamentStatus.ACTIVE ? TournamentStatus.REGISTRATION : tournament.status,
    },
  });

  await notificationService.notifyTournamentDelayed(tournament.id, newDate);

  res.json({ success: true, message: `Tournament delayed to ${newDate.toLocaleString()}`, data: updated });
}

export async function getTournamentEntries(req: AuthenticatedRequest, res: Response): Promise<void> {
  const tournament = await prisma.tournament.findUnique({
    where: { id: req.params.id },
  });

  if (!tournament) {
    res.status(404).json({ success: false, message: 'Tournament not found' });
    return;
  }

  if (tournament.creatorId !== req.user!.id && req.user!.role !== 'ADMIN' && req.user!.role !== 'SUPER_ADMIN') {
    res.status(403).json({ success: false, message: 'Not authorized' });
    return;
  }

  const entries = await prisma.tournamentEntry.findMany({
    where: { tournamentId: req.params.id },
    include: {
      user: { select: { id: true, username: true, ign: true, inGameNickname: true, freeFireId: true, displayName: true, gameLevel: true, isVerified: true } },
      team: {
        select: {
          id: true,
          name: true,
          tag: true,
          members: {
            include: {
              user: { select: { id: true, username: true, ign: true, inGameNickname: true, freeFireId: true, gameLevel: true, isVerified: true } },
            },
          },
        },
      },
    },
    orderBy: { registeredAt: 'asc' },
  });

  const isTeam = tournament.format === 'DUO' || tournament.format === 'SQUAD';
  const displayEntries = isTeam ? entries.filter((e) => e.teamId !== null) : entries;

  res.json({ success: true, data: displayEntries });
}

export async function updateRoomDetails(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { roomId, roomPassword } = req.body;
  const tournament = await prisma.tournament.findUnique({
    where: { id: req.params.id },
  });

  if (!tournament) {
    res.status(404).json({ success: false, message: 'Tournament not found' });
    return;
  }

  if (tournament.creatorId !== req.user!.id && req.user!.role !== 'ADMIN' && req.user!.role !== 'SUPER_ADMIN') {
    res.status(403).json({ success: false, message: 'Not authorized' });
    return;
  }

  const updated = await prisma.tournament.update({
    where: { id: req.params.id },
    data: {
      roomId: typeof roomId === 'string' ? roomId.trim() : null,
      roomPassword: typeof roomPassword === 'string' ? roomPassword.trim() : null,
    },
  });

  try {
    await cacheDelPattern('tournaments:list*');
    await cacheDel(`tournament:${req.params.id}`);
  } catch (cacheErr) {
    console.warn('[HostController] Failed to clear cache:', cacheErr);
  }

  // Hook into room code release: dispatch match starting / room code alert to registered players
  if (updated.roomId) {
    notificationService.notifyRoomCodeReady(updated.id, tournament.title).catch((err) => {
      console.error('[HostController] Failed to notify room code release:', err);
    });
  }

  res.json({
    success: true,
    message: 'Room credentials updated successfully',
    data: {
      id: updated.id,
      roomId: updated.roomId,
      roomPassword: updated.roomPassword,
    },
  });
}
