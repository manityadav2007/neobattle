import { Response } from 'express';
import { prisma } from '../config/db';
import { AuthenticatedRequest } from '../middleware/authMiddleware';
import { Decimal } from '@prisma/client/runtime/library';
import { getWalletLimits } from '../config/walletLimits';

export async function listGiftCards(_req: AuthenticatedRequest, res: Response): Promise<void> {
  const cards = await prisma.giftCard.findMany({
    where: { isActive: true },
    orderBy: { value: 'asc' },
  });
  res.json({ success: true, data: cards });
}

export async function listAllGiftCards(_req: AuthenticatedRequest, res: Response): Promise<void> {
  const cards = await prisma.giftCard.findMany({ orderBy: { createdAt: 'desc' } });
  res.json({ success: true, data: cards });
}

export async function createGiftCard(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { name, value, imageUrl, priceInCoins } = req.body;
  if (!name || value === undefined || priceInCoins === undefined) {
    res.status(400).json({ success: false, message: 'name, value, and priceInCoins are required' });
    return;
  }
  const card = await prisma.giftCard.create({
    data: { name, value: Number(value), imageUrl: imageUrl || null, priceInCoins: Number(priceInCoins) },
  });
  res.status(201).json({ success: true, data: card, message: 'Gift card created' });
}

export async function updateGiftCard(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { id } = req.params;
  const { name, value, imageUrl, priceInCoins, isActive } = req.body;
  const card = await prisma.giftCard.update({
    where: { id },
    data: {
      ...(name !== undefined && { name }),
      ...(value !== undefined && { value: Number(value) }),
      ...(imageUrl !== undefined && { imageUrl }),
      ...(priceInCoins !== undefined && { priceInCoins: Number(priceInCoins) }),
      ...(isActive !== undefined && { isActive }),
    },
  });
  res.json({ success: true, data: card, message: 'Gift card updated' });
}

export async function redeemGiftCard(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { giftCardId } = req.body;
  const userId = req.user!.id;

  const giftCard = await prisma.giftCard.findUnique({ where: { id: giftCardId } });
  if (!giftCard) {
    res.status(404).json({ success: false, message: 'Gift card not found' });
    return;
  }
  if (!giftCard.isActive) {
    res.status(400).json({ success: false, message: 'This gift card is currently unavailable' });
    return;
  }

  const priceNum = Number(giftCard.priceInCoins);
  const priceDecimal = new Decimal(priceNum);
  const limits = getWalletLimits();

  try {
    const redemption = await prisma.$transaction(async (tx) => {
      // 24-hour cumulative daily withdrawal/redemption cap inside transaction
      const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
      const recentWithdrawals = await tx.transaction.findMany({
        where: {
          userId,
          type: 'WITHDRAWAL',
          status: { in: ['PENDING', 'COMPLETED'] },
          createdAt: { gte: twentyFourHoursAgo },
        },
        select: { amount: true },
      });
      const totalWithdrawnLast24h = recentWithdrawals.reduce((sum, t) => sum + Number(t.amount), 0);
      if (totalWithdrawnLast24h + priceNum > limits.maxDailyWithdrawalPerUser) {
        const remaining = Math.max(0, limits.maxDailyWithdrawalPerUser - totalWithdrawnLast24h);
        throw new Error(
          `DAILY_LIMIT:Daily withdrawal limit of ₹${limits.maxDailyWithdrawalPerUser.toLocaleString('en-IN')} exceeded. You can withdraw up to ₹${remaining.toLocaleString('en-IN')} more today.`
        );
      }

      const deduct = await tx.wallet.updateMany({
        where: { userId, balance: { gte: priceDecimal } },
        data: { balance: { decrement: priceDecimal } },
      });

      if (deduct.count === 0) {
        throw new Error('Insufficient wallet balance');
      }

      const created = await tx.giftCardRedemption.create({
        data: { userId, giftCardId, status: 'PENDING' },
      });

      const userWallet = await tx.wallet.findUnique({ where: { userId } });
      if (!userWallet) throw new Error('Wallet not found');

      await tx.transaction.create({
        data: {
          userId,
          walletId: userWallet.id,
          type: 'WITHDRAWAL',
          status: 'PENDING',
          amount: priceDecimal,
          description: `Gift card purchase: ${giftCard.name} (₹${Number(giftCard.value)}) — pending admin approval`,
          metadata: { redemptionId: created.id, method: 'GIFT_CARD' },
        },
      });

      return created;
    });

    res.json({
      success: true,
      data: redemption,
      message: 'Purchase complete! Your redeem code will appear in My Redemptions once the admin approves your request.',
    });
  } catch (err: any) {
    const msg = typeof err?.message === 'string' ? err.message : '';
    if (msg.startsWith('DAILY_LIMIT:')) {
      res.status(400).json({ success: false, message: msg.slice('DAILY_LIMIT:'.length) });
      return;
    }
    if (msg === 'Insufficient wallet balance' || msg === 'Wallet not found') {
      res.status(400).json({ success: false, message: msg });
      return;
    }
    console.error('[GiftCard] redeemGiftCard error:', err);
    res.status(500).json({ success: false, message: 'Purchase failed' });
  }
}

export async function listRedemptions(req: AuthenticatedRequest, res: Response): Promise<void> {
  const redemptions = await prisma.giftCardRedemption.findMany({
    orderBy: { createdAt: 'desc' },
    include: {
      user: { select: { id: true, username: true, email: true } },
      giftCard: { select: { name: true, value: true, priceInCoins: true } },
    },
  });
  res.json({ success: true, data: redemptions });
}

export async function listMyRedemptions(req: AuthenticatedRequest, res: Response): Promise<void> {
  const redemptions = await prisma.giftCardRedemption.findMany({
    where: { userId: req.user!.id },
    orderBy: { createdAt: 'desc' },
    include: {
      giftCard: { select: { id: true, name: true, value: true, priceInCoins: true, imageUrl: true } },
    },
  });

  res.json({
    success: true,
    data: redemptions.map((r) => ({
      ...r,
      amountPaid: Number(r.giftCard.priceInCoins),
      code: r.status === 'APPROVED' ? r.code : null,
    })),
  });
}

export async function updateRedemptionStatus(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { id } = req.params;
  const { status, code } = req.body;

  if (!['APPROVED', 'REJECTED'].includes(status)) {
    res.status(400).json({ success: false, message: 'Status must be APPROVED or REJECTED' });
    return;
  }
  if (status === 'APPROVED' && !code?.trim()) {
    res.status(400).json({ success: false, message: 'A redeem code is required to approve' });
    return;
  }

  const redemption = await prisma.giftCardRedemption.findUnique({
    where: { id },
    include: { giftCard: true },
  });
  if (!redemption) {
    res.status(404).json({ success: false, message: 'Redemption not found' });
    return;
  }
  if (redemption.status !== 'PENDING') {
    res.status(400).json({ success: false, message: 'Already reviewed' });
    return;
  }

  try {
    await prisma.$transaction(async (tx) => {
      // Atomically claim redemption first so concurrent rejections cannot double-refund
      const claimed = await tx.giftCardRedemption.updateMany({
        where: { id, status: 'PENDING' },
        data: {
          status,
          ...(status === 'APPROVED' ? { code: code!.trim() } : {}),
          reviewedAt: new Date(),
        },
      });
      if (claimed.count === 0) {
        throw new Error('ALREADY_REVIEWED');
      }

      if (status === 'APPROVED') {
        await tx.transaction.updateMany({
          where: { metadata: { path: ['redemptionId'], equals: id }, type: 'WITHDRAWAL', status: 'PENDING' },
          data: { status: 'COMPLETED', description: `Gift card delivered: ${redemption.giftCard.name} (₹${Number(redemption.giftCard.value)})` },
        });
      }

      if (status === 'REJECTED') {
        const wallet = await tx.wallet.findUnique({ where: { userId: redemption.userId } });
        if (wallet) {
          await tx.wallet.update({
            where: { id: wallet.id },
            data: { balance: { increment: redemption.giftCard.priceInCoins } },
          });
          await tx.transaction.create({
            data: {
              userId: redemption.userId,
              walletId: wallet.id,
              type: 'REFUND',
              status: 'COMPLETED',
              amount: new Decimal(Number(redemption.giftCard.priceInCoins)),
              description: `Refund — gift card request rejected: ${redemption.giftCard.name}`,
              metadata: { redemptionId: id },
            },
          });
        }
        await tx.transaction.updateMany({
          where: { metadata: { path: ['redemptionId'], equals: id }, type: 'WITHDRAWAL', status: 'PENDING' },
          data: { status: 'CANCELLED' },
        });
      }

      await tx.auditLog.create({
        data: {
          userId: req.user!.id,
          action: status === 'APPROVED' ? 'GIFT_CARD_REDEMPTION_APPROVED' : 'GIFT_CARD_REDEMPTION_REJECTED',
          targetId: id,
          details: {
            redemptionId: id,
            targetUserId: redemption.userId,
            giftCardName: redemption.giftCard.name,
            amount: Number(redemption.giftCard.priceInCoins),
            status,
            reviewedAt: new Date().toISOString(),
          },
        },
      });
    });
  } catch (err: any) {
    if (err?.message === 'ALREADY_REVIEWED') {
      res.status(409).json({ success: false, message: 'Already reviewed' });
      return;
    }
    throw err;
  }

  res.json({
    success: true,
    message: status === 'APPROVED'
      ? 'Code assigned — user can now view it in My Redemptions'
      : 'Rejected — wallet refunded and stock restored',
  });
}
