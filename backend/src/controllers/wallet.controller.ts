import { Response } from 'express';
import { prisma } from '../config/db';
import { AuthenticatedRequest } from '../middleware/authMiddleware';
import { TransactionStatus, TransactionType } from '@prisma/client';
import { Decimal } from '@prisma/client/runtime/library';
import { paymentGateway } from '../services/paymentGateway.service';
import { getWalletLimits, validateAmount } from '../config/walletLimits';

export async function getWalletLimitsHandler(_req: any, res: Response): Promise<void> {
  const limits = getWalletLimits();
  res.json({
    success: true,
    data: limits,
  });
}

export async function getWallet(req: AuthenticatedRequest, res: Response): Promise<void> {
  const wallet = await prisma.wallet.findUnique({
    where: { userId: req.user!.id },
    include: {
      transactions: {
        orderBy: { createdAt: 'desc' },
        take: 20,
      },
    },
  });

  if (!wallet) {
    res.status(404).json({ success: false, message: 'Wallet not found' });
    return;
  }

  res.json({
    success: true,
    data: {
      id: wallet.id,
      balance: Number(wallet.balance),
      currency: wallet.currency === 'USD' ? 'INR' : (wallet.currency || 'INR'),
      transactions: wallet.transactions.map((t) => ({
        ...t,
        amount: Number(t.amount),
      })),
      limits: getWalletLimits(),
    },
  });
}

export async function deposit(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (process.env.ENABLE_MOCK_DEPOSITS !== 'true') {
    res.status(403).json({
      success: false,
      message: 'Direct simulated deposits are disabled. Please use the verified payment gateway.',
    });
    return;
  }

  const { amount } = req.body;
  const userId = req.user!.id;

  const validation = validateAmount(amount);
  if (!validation.valid) {
    res.status(400).json({ success: false, message: validation.message || 'Valid amount is required' });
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

  const wallet = await prisma.wallet.findUnique({ where: { userId } });
  if (!wallet) {
    res.status(404).json({ success: false, message: 'Wallet not found' });
    return;
  }

  const payment = await paymentGateway.createDeposit({
    amount: validation.value,
    userId,
    description: `Wallet deposit of ₹${validation.value}`,
  });

  if (!payment.success) {
    res.status(400).json({ success: false, message: payment.message });
    return;
  }

  const [updatedWallet, transaction] = await prisma.$transaction([
    prisma.wallet.update({
      where: { id: wallet.id },
      data: { balance: { increment: validation.value } },
    }),
    prisma.transaction.create({
      data: {
        walletId: wallet.id,
        userId,
        type: TransactionType.DEPOSIT,
        status: TransactionStatus.COMPLETED,
        amount: new Decimal(validation.value),
        description: 'Wallet deposit',
        reference: payment.reference,
        metadata: { transactionId: payment.transactionId },
      },
    }),
  ]);

  res.json({
    success: true,
    message: payment.message,
    data: {
      balance: Number(updatedWallet.balance),
      transaction: { ...transaction, amount: Number(transaction.amount) },
    },
  });
}

export async function withdraw(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { amount, payoutMethod, upiId, bankAccountNumber, bankIfsc, accountHolderName } = req.body;
  const userId = req.user!.id;

  const validation = validateAmount(amount);
  if (!validation.valid) {
    res.status(400).json({ success: false, message: validation.message || 'Valid amount is required' });
    return;
  }

  const numAmount = validation.value;
  const limits = getWalletLimits();

  if (numAmount < limits.minWithdrawal) {
    res.status(400).json({
      success: false,
      message: `Minimum withdrawal amount is ₹${limits.minWithdrawal}`,
    });
    return;
  }

  if (numAmount > limits.maxWithdrawal) {
    res.status(400).json({
      success: false,
      message: `Maximum withdrawal amount per request is ₹${limits.maxWithdrawal.toLocaleString('en-IN')}`,
    });
    return;
  }

  if (!['UPI', 'BANK_TRANSFER'].includes(payoutMethod)) {
    res.status(400).json({ success: false, message: 'payoutMethod must be UPI or BANK_TRANSFER' });
    return;
  }

  let payoutDetails: Record<string, string>;
  let payoutLabel: string;

  if (payoutMethod === 'UPI') {
    if (!upiId || !/^[\w.\-]{2,}@[a-zA-Z]{2,}$/.test(upiId.trim())) {
      res.status(400).json({ success: false, message: 'A valid UPI ID is required (e.g. name@bank)' });
      return;
    }
    payoutDetails = { method: 'UPI', upiId: upiId.trim() };
    payoutLabel = `UPI: ${upiId.trim()}`;
  } else {
    if (!bankAccountNumber || bankAccountNumber.trim().length < 8) {
      res.status(400).json({ success: false, message: 'A valid bank account number is required' });
      return;
    }
    if (!bankIfsc || !/^[A-Za-z]{4}0[A-Za-z0-9]{6}$/.test(bankIfsc.trim())) {
      res.status(400).json({ success: false, message: 'A valid IFSC code is required (e.g. SBIN0001234)' });
      return;
    }
    payoutDetails = {
      method: 'BANK_TRANSFER',
      bankAccountNumber: bankAccountNumber.trim(),
      bankIfsc: bankIfsc.trim().toUpperCase(),
      ...(accountHolderName && { accountHolderName: accountHolderName.trim() }),
    };
    payoutLabel = `A/C ••${bankAccountNumber.trim().slice(-4)} (${bankIfsc.trim().toUpperCase()})`;
  }

  const wallet = await prisma.wallet.findUnique({ where: { userId } });
  if (!wallet) {
    res.status(404).json({ success: false, message: 'Wallet not found' });
    return;
  }

  if (numAmount > Number(wallet.balance)) {
    res.status(400).json({ success: false, message: 'Insufficient wallet balance' });
    return;
  }

  const withdrawDecimal = new Decimal(numAmount);

  try {
    const { updatedWallet, transaction } = await prisma.$transaction(async (tx) => {
      // 24-hour total daily withdrawal check INSIDE transaction (atomic against concurrent requests)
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

      const totalWithdrawnLast24h = recentWithdrawals.reduce(
        (sum, t) => sum + Number(t.amount),
        0
      );

      if (totalWithdrawnLast24h + numAmount > limits.maxDailyWithdrawalPerUser) {
        const remaining = Math.max(0, limits.maxDailyWithdrawalPerUser - totalWithdrawnLast24h);
        throw new Error(
          `Daily withdrawal limit of ₹${limits.maxDailyWithdrawalPerUser.toLocaleString('en-IN')} exceeded. You can withdraw up to ₹${remaining.toLocaleString('en-IN')} more today.`
        );
      }

      // Atomic conditional decrement: row check guarantees balance >= amount at execution time
      const deduct = await tx.wallet.updateMany({
        where: {
          id: wallet.id,
          balance: { gte: withdrawDecimal },
        },
        data: {
          balance: { decrement: withdrawDecimal },
        },
      });

      if (deduct.count === 0) {
        throw new Error('Insufficient wallet balance');
      }

      const txRecord = await tx.transaction.create({
        data: {
          walletId: wallet.id,
          userId,
          type: TransactionType.WITHDRAWAL,
          status: TransactionStatus.PENDING,
          amount: withdrawDecimal,
          description: `Withdrawal request to ${payoutLabel} — pending admin approval`,
          metadata: { payout: payoutDetails, isAdminReviewRequired: true },
        },
      });

      const freshWallet = await tx.wallet.findUnique({ where: { id: wallet.id } });
      return { updatedWallet: freshWallet, transaction: txRecord };
    });

    res.json({
      success: true,
      message: 'Withdrawal request submitted! Funds are held until the admin processes your payout.',
      data: {
        balance: Number(updatedWallet?.balance ?? 0),
        transaction: { ...transaction, amount: Number(transaction.amount) },
      },
    });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message || 'Withdrawal request failed' });
  }
}

export async function getTransactions(req: AuthenticatedRequest, res: Response): Promise<void> {
  const page = parseInt(req.query.page as string) || 1;
  const limit = parseInt(req.query.limit as string) || 20;
  const skip = (page - 1) * limit;

  const wallet = await prisma.wallet.findUnique({ where: { userId: req.user!.id } });
  if (!wallet) {
    res.status(404).json({ success: false, message: 'Wallet not found' });
    return;
  }

  const [transactions, total] = await Promise.all([
    prisma.transaction.findMany({
      where: { walletId: wallet.id },
      orderBy: { createdAt: 'desc' },
      skip,
      take: limit,
    }),
    prisma.transaction.count({ where: { walletId: wallet.id } }),
  ]);

  res.json({
    success: true,
    data: transactions.map((t) => ({ ...t, amount: Number(t.amount) })),
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
  });
}
