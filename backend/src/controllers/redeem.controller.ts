import { Response } from 'express';
import { prisma } from '../config/db';
import { AuthenticatedRequest } from '../middleware/authMiddleware';
import { Decimal } from '@prisma/client/runtime/library';
import { TransactionStatus, TransactionType } from '@prisma/client';
import { getWalletLimits, validateAmount } from '../config/walletLimits';
import * as adminController from './admin.controller';

export async function createRedeemRequest(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { amount, type, accountDetails } = req.body;
  const userId = req.user!.id;

  const validation = validateAmount(amount);
  if (!validation.valid) {
    res.status(400).json({ success: false, message: validation.message || 'Invalid amount' });
    return;
  }

  if (!['GIFT_CARD', 'BANK_TRANSFER'].includes(type)) {
    res.status(400).json({ success: false, message: 'Invalid redeem type' });
    return;
  }

  const numAmount = validation.value;
  const limits = getWalletLimits();

  if (numAmount < limits.minWithdrawal) {
    res.status(400).json({
      success: false,
      message: `Minimum withdrawal/redeem amount is ₹${limits.minWithdrawal}`,
    });
    return;
  }

  if (numAmount > limits.maxWithdrawal) {
    res.status(400).json({
      success: false,
      message: `Maximum withdrawal/redeem amount per request is ₹${limits.maxWithdrawal.toLocaleString('en-IN')}`,
    });
    return;
  }

  const redeemDecimal = new Decimal(numAmount);

  try {
    const request = await prisma.$transaction(async (tx) => {
      // 24-hour total daily withdrawal/redeem limit check INSIDE transaction
      const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
      const recentWithdrawals = await tx.transaction.findMany({
        where: {
          userId,
          type: TransactionType.WITHDRAWAL,
          status: { in: [TransactionStatus.PENDING, TransactionStatus.COMPLETED] },
          createdAt: { gte: twentyFourHoursAgo },
        },
        select: { amount: true },
      });
      const totalWithdrawnLast24h = recentWithdrawals.reduce((sum, t) => sum + Number(t.amount), 0);
      if (totalWithdrawnLast24h + numAmount > limits.maxDailyWithdrawalPerUser) {
        const remaining = Math.max(0, limits.maxDailyWithdrawalPerUser - totalWithdrawnLast24h);
        throw new Error(
          `DAILY_LIMIT:Daily withdrawal limit of ₹${limits.maxDailyWithdrawalPerUser.toLocaleString('en-IN')} exceeded. You can withdraw up to ₹${remaining.toLocaleString('en-IN')} more today.`
        );
      }

      const wallet = await tx.wallet.findUnique({ where: { userId } });
      if (!wallet) {
        throw new Error('WALLET_NOT_FOUND');
      }

      // Atomic conditional decrement guarantees balance >= amount under concurrent requests
      const deducted = await tx.wallet.updateMany({
        where: { id: wallet.id, balance: { gte: redeemDecimal } },
        data: { balance: { decrement: redeemDecimal } },
      });

      if (deducted.count === 0) {
        throw new Error('INSUFFICIENT_BALANCE');
      }

      const created = await tx.redeemRequest.create({
        data: {
          userId,
          amount: redeemDecimal,
          type,
          accountDetails: typeof accountDetails === 'string' ? accountDetails.trim() || null : null,
        },
      });

      await tx.transaction.create({
        data: {
          walletId: wallet.id,
          userId,
          type: TransactionType.WITHDRAWAL,
          status: TransactionStatus.PENDING,
          amount: redeemDecimal,
          description: `Redeem request: ${type} — pending admin approval`,
          metadata: { redeemRequestId: created.id },
        },
      });

      return created;
    });

    res.status(201).json({
      success: true,
      message: 'Redeem request submitted for admin approval. Funds held until review.',
      data: request,
    });
  } catch (err: any) {
    if (err?.message === 'WALLET_NOT_FOUND') {
      res.status(404).json({ success: false, message: 'Wallet not found' });
      return;
    }
    if (err?.message === 'INSUFFICIENT_BALANCE') {
      res.status(400).json({ success: false, message: 'Insufficient balance' });
      return;
    }
    if (typeof err?.message === 'string' && err.message.startsWith('DAILY_LIMIT:')) {
      res.status(400).json({ success: false, message: err.message.slice('DAILY_LIMIT:'.length) });
      return;
    }
    console.error('[Redeem] createRedeemRequest error:', err);
    res.status(500).json({ success: false, message: 'Failed to submit redeem request' });
  }
}

export async function listRedeemRequests(req: AuthenticatedRequest, res: Response): Promise<void> {
  const reqPath = (req as any).path || (req as any).originalUrl || (req as any).url || '';
  if (!req.query?.status && typeof reqPath === 'string' && reqPath.includes('pending')) {
    if (!req.query) req.query = {};
    req.query.status = 'PENDING';
  }
  return adminController.listWithdrawals(req, res);
}

export async function listMyRequests(req: AuthenticatedRequest, res: Response): Promise<void> {
  const requests = await prisma.redeemRequest.findMany({
    where: { userId: req.user!.id },
    orderBy: { createdAt: 'desc' },
  });

  res.json({
    success: true,
    data: requests.map((r) => ({ ...r, amount: Number(r.amount) })),
  });
}

export async function reviewRedeemRequest(req: AuthenticatedRequest, res: Response): Promise<void> {
  return adminController.reviewWithdrawal(req, res);
}
