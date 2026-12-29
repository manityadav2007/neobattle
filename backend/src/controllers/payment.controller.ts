import { Response } from 'express';
import { prisma } from '../config/db';
import { AuthenticatedRequest } from '../middleware/authMiddleware';
import { Decimal } from '@prisma/client/runtime/library';
import { TransactionStatus, TransactionType } from '@prisma/client';
import { paymentMatchingService } from '../services/paymentMatchingService';
import { getWalletLimits, validateAmount } from '../config/walletLimits';

export async function createUpiPayment(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { amount, tournamentId, utrNumber } = req.body;
  const userId = req.user!.id;

  const validation = validateAmount(amount);
  if (!validation.valid) {
    res.status(400).json({ success: false, message: validation.message || 'Invalid amount' });
    return;
  }

  const cleanUtr = typeof utrNumber === 'string' ? utrNumber.trim() : '';
  if (!cleanUtr || cleanUtr.length < 4) {
    res.status(400).json({ success: false, message: 'Valid UTR/Transaction ID is required' });
    return;
  }

  if (tournamentId) {
    const tournament = await prisma.tournament.findUnique({ where: { id: tournamentId } });
    if (!tournament) {
      res.status(404).json({ success: false, message: 'Tournament not found' });
      return;
    }
    if (Number(tournament.entryFee) !== validation.value) {
      res.status(400).json({ success: false, message: `Amount must match entry fee (₹${Number(tournament.entryFee)})` });
      return;
    }
  } else {
    const limits = getWalletLimits();
    if (validation.value < limits.minDeposit || validation.value > limits.maxDeposit) {
      res.status(400).json({
        success: false,
        message: `Deposit amount must be between ₹${limits.minDeposit} and ₹${limits.maxDeposit.toLocaleString('en-IN')}`,
      });
      return;
    }
  }

  // Reject duplicate UTR across ALL statuses (not just PENDING)
  const existingUpi = await prisma.upiPayment.findFirst({
    where: { utrNumber: cleanUtr },
  });
  if (existingUpi) {
    res.status(409).json({ success: false, message: 'This UTR number has already been submitted' });
    return;
  }

  const existingTx = await prisma.transaction.findFirst({
    where: { reference: cleanUtr },
    select: { id: true },
  });
  if (existingTx) {
    res.status(409).json({ success: false, message: 'This UTR number has already been credited' });
    return;
  }

  const payment = await prisma.upiPayment.create({
    data: {
      userId,
      tournamentId: tournamentId || null,
      amount: new Decimal(validation.value),
      utrNumber: cleanUtr,
    },
  });

  res.status(201).json({
    success: true,
    data: payment,
    message: tournamentId ? 'Payment submitted for tournament entry. Awaiting admin approval.' : 'Deposit request submitted. Awaiting admin approval.',
  });
}

export async function approveUpiPayment(req: AuthenticatedRequest, res: Response): Promise<void> {
  const paymentId = req.params.id;
  const reviewerId = req.user!.id;

  const payment = await prisma.upiPayment.findUnique({
    where: { id: paymentId },
    include: { user: { include: { wallet: true } } },
  });

  if (!payment) {
    res.status(404).json({ success: false, message: 'Payment not found' });
    return;
  }

  if (payment.status !== 'PENDING') {
    res.status(400).json({ success: false, message: `Payment is already ${payment.status.toLowerCase()}` });
    return;
  }

  try {
    await prisma.$transaction(async (tx) => {
      // Atomically claim the pending payment first to prevent double-approval credits
      const claimed = await tx.upiPayment.updateMany({
        where: { id: paymentId, status: 'PENDING' },
        data: { status: 'APPROVED', reviewedBy: reviewerId, reviewedAt: new Date() },
      });
      if (claimed.count === 0) {
        throw new Error('ALREADY_PROCESSED');
      }

      let wallet = payment.user.wallet;
      if (!wallet) {
        wallet = await tx.wallet.create({
          data: { userId: payment.userId, balance: 0 },
        });
      }

      await tx.wallet.update({
        where: { id: wallet.id },
        data: { balance: { increment: payment.amount } },
      });

      await tx.transaction.create({
        data: {
          walletId: wallet.id,
          userId: payment.userId,
          type: TransactionType.DEPOSIT,
          status: TransactionStatus.COMPLETED,
          amount: payment.amount,
          description: payment.tournamentId
            ? `UPI payment for tournament entry (UTR: ${payment.utrNumber})`
            : `UPI wallet deposit (UTR: ${payment.utrNumber})`,
          reference: payment.utrNumber,
        },
      });

      if (payment.tournamentId) {
        const tournament = await tx.tournament.findUnique({
          where: { id: payment.tournamentId },
          include: { _count: { select: { entries: true } } },
        });
        if (!tournament) {
          throw new Error('TOURNAMENT_NOT_FOUND');
        }
        if (tournament.status !== 'REGISTRATION') {
          throw new Error('TOURNAMENT_NOT_OPEN');
        }
        if (tournament._count.entries >= tournament.maxParticipants) {
          throw new Error('TOURNAMENT_FULL');
        }

        const existing = await tx.tournamentEntry.findUnique({
          where: { tournamentId_userId: { tournamentId: payment.tournamentId, userId: payment.userId } },
        });
        if (!existing) {
          await tx.tournamentEntry.create({
            data: {
              tournamentId: payment.tournamentId,
              userId: payment.userId,
              isPaid: true,
            },
          });
        }
      }

      await tx.auditLog.create({
        data: {
          userId: reviewerId,
          action: 'UPI_PAYMENT_APPROVED',
          targetId: paymentId,
          details: {
            paymentId,
            targetUserId: payment.userId,
            amount: Number(payment.amount),
            utrNumber: payment.utrNumber,
            tournamentId: payment.tournamentId || null,
            approvedAt: new Date().toISOString(),
          },
        },
      });
    });

    res.json({ success: true, message: 'Payment approved' });
  } catch (err: any) {
    if (err?.message === 'ALREADY_PROCESSED') {
      res.status(409).json({ success: false, message: 'Payment has already been processed' });
      return;
    }
    if (err?.message === 'TOURNAMENT_NOT_FOUND') {
      res.status(404).json({ success: false, message: 'Tournament not found' });
      return;
    }
    if (err?.message === 'TOURNAMENT_NOT_OPEN') {
      res.status(400).json({ success: false, message: 'Tournament registration is closed; cannot enroll user' });
      return;
    }
    if (err?.message === 'TOURNAMENT_FULL') {
      res.status(400).json({ success: false, message: 'Tournament is full; cannot enroll user' });
      return;
    }
    console.error('[Payment] approveUpiPayment error:', err);
    res.status(500).json({ success: false, message: 'Failed to approve payment' });
  }
}

export async function rejectUpiPayment(req: AuthenticatedRequest, res: Response): Promise<void> {
  const paymentId = req.params.id;
  const reviewerId = req.user!.id;

  const payment = await prisma.upiPayment.findUnique({ where: { id: paymentId } });

  if (!payment) {
    res.status(404).json({ success: false, message: 'Payment not found' });
    return;
  }

  if (payment.status !== 'PENDING') {
    res.status(400).json({ success: false, message: `Payment is already ${payment.status.toLowerCase()}` });
    return;
  }

  try {
    await prisma.$transaction(async (tx) => {
      const claimed = await tx.upiPayment.updateMany({
        where: { id: paymentId, status: 'PENDING' },
        data: { status: 'REJECTED', reviewedBy: reviewerId, reviewedAt: new Date() },
      });
      if (claimed.count === 0) {
        throw new Error('ALREADY_PROCESSED');
      }

      await tx.auditLog.create({
        data: {
          userId: reviewerId,
          action: 'UPI_PAYMENT_REJECTED',
          targetId: paymentId,
          details: {
            paymentId,
            targetUserId: payment.userId,
            amount: Number(payment.amount),
            utrNumber: payment.utrNumber,
            rejectedAt: new Date().toISOString(),
          },
        },
      });
    });

    res.json({ success: true, message: 'Payment rejected' });
  } catch (err: any) {
    if (err?.message === 'ALREADY_PROCESSED') {
      res.status(409).json({ success: false, message: 'Payment has already been processed' });
      return;
    }
    console.error('[Payment] rejectUpiPayment error:', err);
    res.status(500).json({ success: false, message: 'Failed to reject payment' });
  }
}

export async function listPendingUpiPayments(_req: AuthenticatedRequest, res: Response): Promise<void> {
  const payments = await prisma.upiPayment.findMany({
    where: { status: 'PENDING' },
    include: {
      user: { select: { id: true, uid: true, username: true, email: true } },
      tournament: { select: { id: true, title: true } },
    },
    orderBy: { createdAt: 'desc' },
  });

  res.json({ success: true, data: payments });
}

export async function listAllUpiPayments(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { status } = req.query;
  const where: any = {};
  if (status) where.status = status;

  const payments = await prisma.upiPayment.findMany({
    where,
    include: {
      user: { select: { id: true, uid: true, username: true, email: true } },
      tournament: { select: { id: true, title: true } },
    },
    orderBy: { createdAt: 'desc' },
    take: 100,
  });

  res.json({ success: true, data: payments });
}

export async function getMyUpiPayments(req: AuthenticatedRequest, res: Response): Promise<void> {
  const payments = await prisma.upiPayment.findMany({
    where: { userId: req.user!.id },
    include: { tournament: { select: { id: true, title: true } } },
    orderBy: { createdAt: 'desc' },
  });

  res.json({ success: true, data: payments });
}

// ── Automated Dynamic QR Deposit Flow ───────────────────────────────────────

export async function initiateDynamicDeposit(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { amount } = req.body;
  const userId = req.user!.id;

  const validation = validateAmount(amount);
  if (!validation.valid) {
    res.status(400).json({ success: false, message: validation.message || 'Invalid deposit amount' });
    return;
  }

  const limits = getWalletLimits();
  if (validation.value < limits.minDeposit) {
    res.status(400).json({
      success: false,
      message: `Minimum deposit amount is ₹${limits.minDeposit}`,
    });
    return;
  }

  if (validation.value > limits.maxDeposit) {
    res.status(400).json({
      success: false,
      message: `Maximum deposit amount is ₹${limits.maxDeposit.toLocaleString('en-IN')}`,
    });
    return;
  }

  try {
    const order = await paymentMatchingService.createDepositOrder(userId, validation.value);
    res.status(201).json({
      success: true,
      data: order,
      message: `Deposit QR generated for ₹${order.requestedAmount}`,
    });
  } catch (err: any) {
    console.error('[Payment] initiateDynamicDeposit error:', err);
    res.status(400).json({
      success: false,
      message: err.message || 'Failed to initiate dynamic deposit',
    });
  }
}

export async function getDepositOrderStatus(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { transactionId } = req.params;
  const userId = req.user!.id;

  if (!transactionId) {
    res.status(400).json({ success: false, message: 'Transaction ID is required' });
    return;
  }

  try {
    const status = await paymentMatchingService.getDepositStatus(userId, transactionId);
    res.json({ success: true, data: status });
  } catch (err: any) {
    res.status(404).json({ success: false, message: err.message || 'Order not found' });
  }
}

export async function cancelDepositOrder(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { transactionId } = req.params;
  const userId = req.user!.id;

  if (!transactionId) {
    res.status(400).json({ success: false, message: 'Transaction ID is required' });
    return;
  }

  try {
    const result = await paymentMatchingService.cancelDepositOrder(userId, transactionId);
    res.json({ success: true, message: result.message });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message || 'Failed to cancel deposit order' });
  }
}

export async function getActiveDepositOrder(req: AuthenticatedRequest, res: Response): Promise<void> {
  const userId = req.user!.id;

  try {
    const active = await paymentMatchingService.getActiveDepositOrder(userId);
    if (!active) {
      res.status(404).json({ success: false, message: 'No active deposit request' });
      return;
    }
    res.json({ success: true, data: active });
  } catch (err: any) {
    console.error('[Payment] getActiveDepositOrder error:', err);
    res.status(500).json({ success: false, message: err.message || 'Failed to check active deposit' });
  }
}

export async function getResumableDepositOrder(req: AuthenticatedRequest, res: Response): Promise<void> {
  const userId = req.user!.id;
  const depositId = req.params.id;

  if (!depositId) {
    res.status(400).json({ success: false, message: 'Deposit ID is required' });
    return;
  }

  try {
    const order = await paymentMatchingService.getResumableDepositOrder(userId, depositId);
    if (!order) {
      res.status(404).json({ success: false, message: 'Deposit request not found, expired, or superseded' });
      return;
    }
    res.json({ success: true, data: order });
  } catch (err: any) {
    console.error('[Payment] getResumableDepositOrder error:', err);
    res.status(500).json({ success: false, message: err.message || 'Failed to resume deposit' });
  }
}

// ── Admin: Unmatched Payments Management ────────────────────────────────────

export async function listUnmatchedPayments(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { status } = req.query;
  const where: any = {};
  if (status && ['PENDING', 'RESOLVED'].includes(String(status).toUpperCase())) {
    where.status = String(status).toUpperCase();
  }

  try {
    const records = await prisma.unmatchedPayment.findMany({
      where,
      include: {
        resolvedUser: {
          select: { id: true, username: true, email: true, freeFireId: true },
        },
      },
      orderBy: { receivedAt: 'desc' },
      take: 200,
    });

    res.json({ success: true, data: records });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message || 'Failed to list unmatched payments' });
  }
}

export async function creditUnmatchedPayment(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { id } = req.params;
  const { targetUserId, notes } = req.body;
  const adminUserId = req.user!.id;

  if (!targetUserId) {
    res.status(400).json({ success: false, message: 'targetUserId is required' });
    return;
  }

  try {
    const result = await paymentMatchingService.resolveUnmatchedPayment(
      id,
      targetUserId,
      adminUserId,
      notes
    );
    res.json({
      success: true,
      data: result,
      message: `Successfully credited ₹${result.amount} to @${result.targetUsername}'s wallet`,
    });
  } catch (err: any) {
    console.error('[Admin] creditUnmatchedPayment error:', err);
    const msg = typeof err?.message === 'string' ? err.message : '';
    const safeMessages = new Set([
      'Unmatched payment record not found',
      'This payment has already been resolved',
      'Target user not found',
    ]);
    if (safeMessages.has(msg)) {
      res.status(msg.includes('already') ? 409 : msg.includes('not found') ? 404 : 400).json({
        success: false,
        message: msg,
      });
      return;
    }
    res.status(500).json({
      success: false,
      message: 'Failed to credit unmatched payment',
    });
  }
}

export async function listAutoDeposits(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    const deposits = await prisma.transaction.findMany({
      where: {
        type: TransactionType.DEPOSIT,
        status: TransactionStatus.COMPLETED,
        actualQrAmount: { not: null },
      },
      include: {
        user: {
          select: { id: true, uid: true, username: true, email: true, freeFireId: true },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });

    let todayCount = 0;
    let todayTotalAmount = 0;
    let allTimeCount = deposits.length;
    let allTimeTotalAmount = 0;

    for (const d of deposits) {
      const amt = Number(d.requestedAmount || d.amount);
      allTimeTotalAmount += amt;
      if (new Date(d.createdAt) >= todayStart) {
        todayCount++;
        todayTotalAmount += amt;
      }
    }

    res.json({
      success: true,
      data: {
        deposits,
        summary: {
          todayCount,
          todayTotalAmount,
          allTimeCount,
          allTimeTotalAmount,
        },
      },
    });
  } catch (err: any) {
    console.error('[Admin] listAutoDeposits error:', err);
    res.status(500).json({ success: false, message: err.message || 'Failed to list auto deposits' });
  }
}
