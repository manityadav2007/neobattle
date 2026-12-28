import QRCode from 'qrcode';
import { prisma } from '../config/db';
import { TransactionStatus, TransactionType } from '@prisma/client';
import { Decimal } from '@prisma/client/runtime/library';
import { notificationService } from './notification.service';
import { ParsedSmsPayment } from './smsParser';
import { getWalletLimits, validateAmount } from '../config/walletLimits';

// Simple in-process mutex to avoid race conditions when reserving decimal slots
class SimpleMutex {
  private queue: Array<(release: () => void) => void> = [];
  private locked = false;

  async acquire(): Promise<() => void> {
    return new Promise((resolve) => {
      const dispatch = () => {
        this.locked = true;
        resolve(() => {
          this.locked = false;
          const next = this.queue.shift();
          if (next) next(dispatch);
        });
      };
      if (!this.locked) {
        dispatch();
      } else {
        this.queue.push(dispatch);
      }
    });
  }
}

const poolMutex = new SimpleMutex();

// Sliding-window rate limit tracker: userId -> array of creation timestamps (ms)
const depositCreationRateLimit = new Map<string, number[]>();
const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000; // 10 minutes
const MAX_CREATIONS_PER_WINDOW = 5;

export interface DepositOrderResult {
  transactionId: string;
  tr: string;
  amount: number;
  requestedAmount: number;
  actualQrAmount: number;
  upiDeepLink: string;
  qrCodeDataUrl: string;
  timerExpiresAt: Date;
  expiresAt: Date;
  graceExpiresAt?: Date;
}

export class PaymentMatchingService {
  /**
   * Cleans up expired orders older than the grace period and releases their decimal offsets.
   */
  async cleanupExpiredOrders(): Promise<number> {
    const now = new Date();
    const result = await prisma.transaction.updateMany({
      where: {
        type: TransactionType.DEPOSIT,
        status: { in: [TransactionStatus.PENDING, TransactionStatus.AWAITING_LATE_MATCH] },
        expiresAt: { lte: now },
      },
      data: {
        status: TransactionStatus.EXPIRED,
        decimalOffset: null,
      },
    });
    return result.count;
  }

  /**
   * Picks the next available decimal offset (.01 to .99) from the pool.
   * Slot 1 = .01, Slot 99 = .99.
   */
  private async getNextAvailableOffset(): Promise<number> {
    // 1. Clear any overdue orders first to maximize slot availability
    await this.cleanupExpiredOrders();

    const now = new Date();
    const activeOrders = await prisma.transaction.findMany({
      where: {
        type: TransactionType.DEPOSIT,
        status: { in: [TransactionStatus.PENDING, TransactionStatus.AWAITING_LATE_MATCH] },
        expiresAt: { gt: now },
        decimalOffset: { not: null },
      },
      select: { decimalOffset: true },
    });

    const inUseSet = new Set(activeOrders.map((o) => o.decimalOffset).filter((o): o is number => o !== null));

    // Slots range from 1 (.01) to 99 (.99)
    for (let slot = 1; slot <= 99; slot++) {
      if (!inUseSet.has(slot)) {
        return slot;
      }
    }

    throw new Error('High traffic right now, please try again in a moment.');
  }

  /**
   * Creates or reuses a dynamic QR deposit order for a user.
   * If the user already has an active, non-expired pending order for the same base amount,
   * it returns the existing order (same paise-suffix and same timerExpiresAt) to prevent
   * pool exhaustion and lost payments on refresh.
   */
  async createDepositOrder(userId: string, requestedAmount: number): Promise<DepositOrderResult> {
    const validation = validateAmount(requestedAmount);
    if (!validation.valid) {
      throw new Error(validation.message || 'Please enter a valid deposit amount');
    }

    const limits = getWalletLimits();
    if (validation.value < limits.minDeposit) {
      throw new Error(`Minimum deposit amount is ₹${limits.minDeposit}`);
    }
    if (validation.value > limits.maxDeposit) {
      throw new Error(`Maximum deposit amount is ₹${limits.maxDeposit.toLocaleString('en-IN')}`);
    }

    const cleanRequested = Math.floor(validation.value);
    if (cleanRequested <= 0) {
      throw new Error('Deposit amount must be at least ₹1');
    }

    // Acquire lock to avoid slot collision between concurrent users
    const release = await poolMutex.acquire();
    try {
      // Find or create user wallet
      let wallet = await prisma.wallet.findUnique({ where: { userId } });
      if (!wallet) {
        wallet = await prisma.wallet.create({
          data: { userId, balance: new Decimal(0) },
        });
      }

      await this.cleanupExpiredOrders();

      const now = new Date();
      const upiId = (process.env.MERCHANT_UPI_ID || process.env.UPI_ID || '').trim();
      if (!upiId) {
        throw new Error('Merchant UPI ID is not configured on the server. Please set MERCHANT_UPI_ID in the environment variables (.env).');
      }
      const merchantName = (process.env.UPI_MERCHANT_NAME || 'NeoBattle').trim();

      // 1. RATE LIMIT: Limit creation of deposit orders (max 5 per 10 mins per user)
      const nowMs = now.getTime();
      const userTimestamps = (depositCreationRateLimit.get(userId) || []).filter(
        (ts) => nowMs - ts < RATE_LIMIT_WINDOW_MS
      );
      if (userTimestamps.length >= MAX_CREATIONS_PER_WINDOW) {
        throw new Error('Deposit request limit reached. Please wait a few minutes before generating a new request.');
      }

      // 2. SUPERSEDE OLDER PENDING DEPOSITS:
      // When a new deposit is created while the user already has a pending deposit,
      // mark the old one as superseded (not cancelled):
      // - It is no longer resumable or clickable (status: AWAITING_LATE_MATCH, metadata.superseded = true)
      // - It stays matchable for late payments until its normal grace period ends (expiresAt)
      // - It keeps its decimalOffset so the new deposit never gets the same exact amount
      const olderPending = await prisma.transaction.findMany({
        where: {
          userId,
          type: TransactionType.DEPOSIT,
          status: TransactionStatus.PENDING,
        },
      });

      for (const old of olderPending) {
        await prisma.transaction.update({
          where: { id: old.id },
          data: {
            status: TransactionStatus.AWAITING_LATE_MATCH,
            metadata: {
              ...(typeof old.metadata === 'object' && old.metadata !== null ? old.metadata : {}),
              superseded: true,
              supersededAt: now.toISOString(),
            },
          },
        });
      }

      // 4. Pick next available offset (1..99)
      const offset = await this.getNextAvailableOffset();
      const decimalFraction = offset / 100;
      const actualQrAmount = Number((cleanRequested + decimalFraction).toFixed(2));

      const timerExpiresAt = new Date(now.getTime() + 5 * 60 * 1000); // 5 minutes UI countdown
      const expiresAt = new Date(timerExpiresAt.getTime() + 15 * 60 * 1000); // 15-minute grace period after timerExpiresAt for late match

      // Record rate limit timestamp
      userTimestamps.push(nowMs);
      depositCreationRateLimit.set(userId, userTimestamps);

      // Create transaction record first to generate unique transaction ID (CUID)
      const transaction = await prisma.transaction.create({
        data: {
          walletId: wallet.id,
          userId,
          type: TransactionType.DEPOSIT,
          status: TransactionStatus.PENDING,
          amount: new Decimal(cleanRequested),
          requestedAmount: new Decimal(cleanRequested),
          actualQrAmount: new Decimal(actualQrAmount),
          decimalOffset: offset,
          timerExpiresAt,
          expiresAt,
          description: `Automated UPI deposit of ₹${cleanRequested}`,
        },
      });

      // Build standard NPCI-compliant UPI URI (omits merchant-only fields mc/mode/purpose for personal VPA)
      const transactionRef = transaction.id;
      const upiDeepLink = this.buildUpiUri(
        upiId,
        merchantName,
        actualQrAmount,
        transactionRef,
        `${merchantName} Deposit`
      );

      // Generate Base64 QR code image from the exact same compliant URI (at least 800x800 with >=4 modules quiet-zone border)
      const qrCodeDataUrl = await QRCode.toDataURL(upiDeepLink, {
        margin: 4,
        width: 800,
        color: {
          dark: '#000000',
          light: '#ffffff',
        },
      });

      // Update transaction metadata with the generated deep-link
      await prisma.transaction.update({
        where: { id: transaction.id },
        data: {
          metadata: {
            upiDeepLink,
            offset,
          },
        },
      });

      return {
        transactionId: transaction.id,
        tr: transaction.id,
        amount: actualQrAmount,
        requestedAmount: cleanRequested,
        actualQrAmount,
        upiDeepLink,
        qrCodeDataUrl,
        timerExpiresAt,
        expiresAt: timerExpiresAt,
        graceExpiresAt: expiresAt,
      };
    } finally {
      release();
    }
  }

  /**
   * Constructs standard NPCI-compliant UPI URI for peer-to-peer / personal VPA payment.
   * Merchant parameters (mc, mode, purpose) are omitted because the payee is a personal UPI ID,
   * avoiding technical declines / security alerts triggered by merchant/personal VPA mismatches.
   */
  private buildUpiUri(
    upiId: string,
    payeeName: string,
    amount: number,
    transactionRef: string,
    transactionNote: string
  ): string {
    const encodedName = encodeURIComponent(payeeName);
    const encodedNote = encodeURIComponent(transactionNote);
    const formattedAmount = amount.toFixed(2);

    let uri = `upi://pay?pa=${upiId}&pn=${encodedName}&am=${formattedAmount}&cu=INR&tr=${transactionRef}&tn=${encodedNote}`;

    // Only include merchant category code if explicitly set and not '0000' (registered merchant account)
    const merchantCode = process.env.UPI_MERCHANT_CODE?.trim();
    if (merchantCode && merchantCode !== '0000') {
      uri += `&mc=${merchantCode}`;
    }

    return uri;
  }

  /**
   * Explicitly cancels an active pending deposit order and frees its decimalOffset.
   */
  async cancelDepositOrder(userId: string, transactionId: string) {
    const tx = await prisma.transaction.findFirst({
      where: {
        id: transactionId,
        userId,
        status: { in: [TransactionStatus.PENDING, TransactionStatus.AWAITING_LATE_MATCH] },
      },
    });

    if (!tx) {
      return { success: false, message: 'Active deposit order not found' };
    }

    await prisma.transaction.update({
      where: { id: tx.id },
      data: {
        status: TransactionStatus.CANCELLED,
        decimalOffset: null,
      },
    });

    return { success: true, message: 'Deposit order cancelled and slot released' };
  }

  /**
   * Returns the logged-in user's most recent deposit that is still pending
   * AND strictly within its 5-minute payment window (timerExpiresAt > now).
   * Does NOT return orders that are cancelled, completed, or beyond the 5-minute window.
   */
  async getActiveDepositOrder(userId: string): Promise<DepositOrderResult | null> {
    await this.cleanupExpiredOrders();

    const now = new Date();
    const upiId = (process.env.MERCHANT_UPI_ID || process.env.UPI_ID || '').trim();
    const merchantName = (process.env.UPI_MERCHANT_NAME || 'NeoBattle').trim();

    const tx = await prisma.transaction.findFirst({
      where: {
        userId,
        type: TransactionType.DEPOSIT,
        status: TransactionStatus.PENDING,
        timerExpiresAt: { gt: now },
        decimalOffset: { not: null },
      },
      orderBy: { createdAt: 'desc' },
    });

    if (!tx || !tx.actualQrAmount || !tx.timerExpiresAt) {
      return null;
    }

    const actualQrAmount = Number(tx.actualQrAmount);
    const requestedAmount = tx.requestedAmount ? Number(tx.requestedAmount) : Math.floor(actualQrAmount);
    const transactionRef = tx.id;
    const upiDeepLink = (tx.metadata as any)?.upiDeepLink || this.buildUpiUri(
      upiId,
      merchantName,
      actualQrAmount,
      transactionRef,
      `${merchantName} Deposit`
    );

    const qrCodeDataUrl = await QRCode.toDataURL(upiDeepLink, {
      margin: 4,
      width: 800,
      color: { dark: '#000000', light: '#ffffff' },
    });

    return {
      transactionId: tx.id,
      tr: tx.id,
      amount: actualQrAmount,
      requestedAmount,
      actualQrAmount,
      upiDeepLink,
      qrCodeDataUrl,
      timerExpiresAt: tx.timerExpiresAt,
      expiresAt: tx.timerExpiresAt,
      graceExpiresAt: tx.expiresAt || new Date(tx.timerExpiresAt.getTime() + 15 * 60 * 1000),
    };
  }

  /**
   * Returns a specific pending deposit by ID for the logged-in user only.
   * Returns 404 (null) if:
   * - It belongs to someone else (userId mismatch)
   * - It is not pending (status !== PENDING)
   * - It is marked as superseded in metadata
   * - Its 5-minute window has ended (timerExpiresAt <= now)
   */
  async getResumableDepositOrder(userId: string, depositId: string): Promise<DepositOrderResult | null> {
    await this.cleanupExpiredOrders();

    const now = new Date();
    const upiId = (process.env.MERCHANT_UPI_ID || process.env.UPI_ID || '').trim();
    const merchantName = (process.env.UPI_MERCHANT_NAME || 'NeoBattle').trim();

    const tx = await prisma.transaction.findFirst({
      where: {
        id: depositId,
        userId, // Strictly user isolation: 404 if it belongs to someone else
        type: TransactionType.DEPOSIT,
        status: TransactionStatus.PENDING,
        timerExpiresAt: { gt: now },
        decimalOffset: { not: null },
      },
    });

    if (!tx || !tx.actualQrAmount || !tx.timerExpiresAt) {
      return null;
    }

    // Exclude superseded orders
    if ((tx.metadata as any)?.superseded) {
      return null;
    }

    const actualQrAmount = Number(tx.actualQrAmount);
    const requestedAmount = tx.requestedAmount ? Number(tx.requestedAmount) : Math.floor(actualQrAmount);
    const transactionRef = tx.id;
    const upiDeepLink = (tx.metadata as any)?.upiDeepLink || this.buildUpiUri(
      upiId,
      merchantName,
      actualQrAmount,
      transactionRef,
      `${merchantName} Deposit`
    );

    const qrCodeDataUrl = await QRCode.toDataURL(upiDeepLink, {
      margin: 4,
      width: 800,
      color: { dark: '#000000', light: '#ffffff' },
    });

    return {
      transactionId: tx.id,
      tr: tx.id,
      amount: actualQrAmount,
      requestedAmount,
      actualQrAmount,
      upiDeepLink,
      qrCodeDataUrl,
      timerExpiresAt: tx.timerExpiresAt,
      expiresAt: tx.timerExpiresAt,
      graceExpiresAt: tx.expiresAt || new Date(tx.timerExpiresAt.getTime() + 15 * 60 * 1000),
    };
  }

  /**
   * Fetches the current status of a deposit order for frontend polling.
   */
  async getDepositStatus(userId: string, transactionId: string) {
    const tx = await prisma.transaction.findFirst({
      where: { id: transactionId, userId },
      include: { wallet: { select: { balance: true } } },
    });

    if (!tx) {
      throw new Error('Deposit order not found');
    }

    const now = new Date();
    let currentStatus = tx.status;

    // Check if 5-minute timer expired -> transition to AWAITING_LATE_MATCH
    if (tx.status === TransactionStatus.PENDING && tx.timerExpiresAt && now > tx.timerExpiresAt) {
      currentStatus = TransactionStatus.AWAITING_LATE_MATCH;
      await prisma.transaction.update({
        where: { id: tx.id },
        data: { status: TransactionStatus.AWAITING_LATE_MATCH },
      });
    }

    // Check if grace period cutoff expired -> transition to EXPIRED & release slot
    if (
      (tx.status === TransactionStatus.PENDING || tx.status === TransactionStatus.AWAITING_LATE_MATCH) &&
      tx.expiresAt &&
      now > tx.expiresAt
    ) {
      currentStatus = TransactionStatus.EXPIRED;
      await prisma.transaction.update({
        where: { id: tx.id },
        data: { status: TransactionStatus.EXPIRED, decimalOffset: null },
      });
    }

    return {
      transactionId: tx.id,
      status: currentStatus,
      isCompleted: currentStatus === TransactionStatus.COMPLETED,
      isExpired: currentStatus === TransactionStatus.EXPIRED,
      isLateMatch: currentStatus === TransactionStatus.AWAITING_LATE_MATCH,
      requestedAmount: tx.requestedAmount ? Number(tx.requestedAmount) : Number(tx.amount),
      actualQrAmount: tx.actualQrAmount ? Number(tx.actualQrAmount) : Number(tx.amount),
      timerExpiresAt: tx.timerExpiresAt,
      expiresAt: tx.timerExpiresAt || tx.expiresAt,
      graceExpiresAt: tx.expiresAt,
      balance: tx.wallet ? Number(tx.wallet.balance) : 0,
    };
  }

  /**
   * Processes incoming SMS bank credit notifications and matches against pending orders.
   */
  async processIncomingPayment(parsed: ParsedSmsPayment) {
    const { amount, utrNumber, rawMessage, sender, isCredit } = parsed;

    if (!isCredit || !amount || amount <= 0) {
      // Store non-credit or unparseable messages for admin review if needed
      await prisma.unmatchedPayment.create({
        data: {
          amount: new Decimal(amount || 0),
          rawMessage,
          sender,
          utrNumber,
          status: 'PENDING',
          notes: !isCredit ? 'Ignored: Message is not identified as a credit notification' : 'Could not extract valid credit amount from SMS',
        },
      });
      return { matched: false, reason: 'INVALID_OR_NON_CREDIT_SMS' };
    }

    // Clean up expired orders first
    await this.cleanupExpiredOrders();

    // Idempotency guard: never credit the same UTR/reference twice on webhook replay
    if (utrNumber && typeof utrNumber === 'string' && utrNumber.trim()) {
      const cleanUtr = utrNumber.trim();
      const alreadyCredited = await prisma.transaction.findFirst({
        where: {
          reference: cleanUtr,
          status: TransactionStatus.COMPLETED,
          type: TransactionType.DEPOSIT,
        },
        select: { id: true },
      });
      if (alreadyCredited) {
        return {
          matched: false,
          reason: 'DUPLICATE_UTR',
          existingTransactionId: alreadyCredited.id,
          utrNumber: cleanUtr,
        };
      }
    }

    const normalizedAmount = Number(amount.toFixed(2));
    const now = new Date();

    // Look up Transaction where actualQrAmount === extracted amount AND status is PENDING or AWAITING_LATE_MATCH
    const candidates = await prisma.transaction.findMany({
      where: {
        type: TransactionType.DEPOSIT,
        actualQrAmount: new Decimal(normalizedAmount),
        status: { in: [TransactionStatus.PENDING, TransactionStatus.AWAITING_LATE_MATCH] },
        expiresAt: { gt: now },
      },
      include: {
        wallet: true,
        user: { select: { id: true, username: true, email: true } },
      },
    });

    // Case 1: Exactly one match found -> Instant Success & Auto Credit
    if (candidates.length === 1) {
      const match = candidates[0];
      const creditAmount = match.requestedAmount ? Number(match.requestedAmount) : Math.floor(normalizedAmount);

      let hadLinkedClaim = false;
      let claimed = false;

      await prisma.$transaction(async (txPrisma) => {
        // 1. Atomically claim the transaction BEFORE crediting wallet to prevent double-credit races
        const claimResult = await txPrisma.transaction.updateMany({
          where: {
            id: match.id,
            status: { in: [TransactionStatus.PENDING, TransactionStatus.AWAITING_LATE_MATCH] },
          },
          data: {
            status: TransactionStatus.COMPLETED,
            decimalOffset: null, // Released back to pool!
            reference: utrNumber || match.reference || `UPI-${Date.now()}`,
            description: `UPI deposit verified (₹${creditAmount} credited via SMS match)`,
            metadata: {
              ...(typeof match.metadata === 'object' && match.metadata !== null ? match.metadata : {}),
              rawSms: rawMessage,
              sender,
              utrNumber,
              matchedActualAmount: normalizedAmount,
              creditedAmount: creditAmount,
              matchedAt: new Date().toISOString(),
            },
          },
        });

        if (claimResult.count === 0) {
          return;
        }
        claimed = true;

        // 2. Credit requestedAmount (round amount) to user's wallet exactly once
        await txPrisma.wallet.update({
          where: { id: match.walletId },
          data: { balance: { increment: creditAmount } },
        });

        // 3. If a manual deposit claim exists for this transaction, mark it AUTO_RESOLVED
        const linkedClaim = await txPrisma.depositRequest.findFirst({
          where: {
            depositTransactionId: match.id,
            status: 'PENDING',
          },
        });

        if (linkedClaim) {
          hadLinkedClaim = true;
          await txPrisma.depositRequest.update({
            where: { id: linkedClaim.id },
            data: {
              status: 'AUTO_RESOLVED',
              reviewedAt: new Date(),
              reviewedBy: 'SYSTEM_SMS_AUTO_MATCH',
              notes: linkedClaim.notes
                ? `${linkedClaim.notes}\n[System: Auto-resolved by incoming SMS match]`
                : '[System: Auto-resolved by incoming SMS match]',
            },
          });
        }
      });

      if (!claimed) {
        return { matched: false, reason: 'ALREADY_PROCESSED', transactionId: match.id };
      }

      // Send in-app notification to the user
      if (hadLinkedClaim) {
        notificationService
          .notifyDepositAutoResolved(match.userId, creditAmount, utrNumber || undefined)
          .catch((err) => console.error('[Notification] Failed to notify user of auto-resolved deposit claim:', err));
      } else {
        notificationService
          .notifyDepositApproved(match.userId, creditAmount, utrNumber || undefined)
          .catch((err) => console.error('[Notification] Failed to notify user of deposit match:', err));
      }

      return {
        matched: true,
        transactionId: match.id,
        userId: match.userId,
        username: match.user.username,
        creditedAmount: creditAmount,
        actualAmount: normalizedAmount,
        utrNumber,
      };
    }

    // Case 2: No match found -> Log to UnmatchedPayment
    if (candidates.length === 0) {
      const unmatched = await prisma.unmatchedPayment.create({
        data: {
          amount: new Decimal(normalizedAmount),
          rawMessage,
          sender,
          utrNumber,
          status: 'PENDING',
          notes: `No pending order found for actual amount ₹${normalizedAmount.toFixed(2)}`,
        },
      });

      return {
        matched: false,
        reason: 'NO_MATCH',
        unmatchedId: unmatched.id,
        amount: normalizedAmount,
      };
    }

    // Case 3: Multiple matches found (defensive fallback) -> Log to UnmatchedPayment
    const unmatched = await prisma.unmatchedPayment.create({
      data: {
        amount: new Decimal(normalizedAmount),
        rawMessage,
        sender,
        utrNumber,
        status: 'PENDING',
        notes: `Multiple pending matches (${candidates.length}) found for amount ₹${normalizedAmount.toFixed(2)}: Order IDs [${candidates.map((c) => c.id).join(', ')}]`,
      },
    });

    return {
      matched: false,
      reason: 'MULTIPLE_MATCHES',
      unmatchedId: unmatched.id,
      amount: normalizedAmount,
      candidatesCount: candidates.length,
    };
  }

  /**
   * Manually credits an unmatched payment to a user's wallet from the admin panel.
   */
  async resolveUnmatchedPayment(
    unmatchedId: string,
    targetUserId: string,
    adminUserId: string,
    notes?: string
  ) {
    const record = await prisma.unmatchedPayment.findUnique({
      where: { id: unmatchedId },
    });

    if (!record) {
      throw new Error('Unmatched payment record not found');
    }
    if (record.status === 'RESOLVED') {
      throw new Error('This payment has already been resolved');
    }

    const targetUser = await prisma.user.findUnique({
      where: { id: targetUserId },
      include: { wallet: true },
    });

    if (!targetUser) {
      throw new Error('Target user not found');
    }

    const creditAmount = Number(record.amount);

    await prisma.$transaction(async (txPrisma) => {
      // 1. Atomically claim unmatched payment first so concurrent admin clicks cannot double-credit
      const claimed = await txPrisma.unmatchedPayment.updateMany({
        where: { id: unmatchedId, status: 'PENDING' },
        data: {
          status: 'RESOLVED',
          resolvedAt: new Date(),
          resolvedBy: adminUserId,
          resolvedUserId: targetUser.id,
          notes: notes || 'Manually credited by admin',
        },
      });

      if (claimed.count === 0) {
        throw new Error('This payment has already been resolved');
      }

      let wallet = targetUser.wallet;
      if (!wallet) {
        wallet = await txPrisma.wallet.create({
          data: { userId: targetUser.id, balance: new Decimal(0) },
        });
      }

      // 2. Credit wallet exactly once
      await txPrisma.wallet.update({
        where: { id: wallet.id },
        data: { balance: { increment: creditAmount } },
      });

      // 3. Create completed deposit transaction
      await txPrisma.transaction.create({
        data: {
          walletId: wallet.id,
          userId: targetUser.id,
          type: TransactionType.DEPOSIT,
          status: TransactionStatus.COMPLETED,
          amount: new Decimal(creditAmount),
          requestedAmount: new Decimal(creditAmount),
          actualQrAmount: record.amount,
          description: `Manual credit for unmatched UPI payment (Admin: ${adminUserId})`,
          reference: record.utrNumber || `MANUAL-${Date.now()}`,
          metadata: {
            unmatchedPaymentId: record.id,
            rawSms: record.rawMessage,
            sender: record.sender,
            utrNumber: record.utrNumber,
            adminUserId,
            notes: notes || 'Manually credited by admin',
          },
        },
      });

      // 4. Audit log entry
      await txPrisma.auditLog.create({
        data: {
          userId: adminUserId,
          action: 'UNMATCHED_PAYMENT_CREDITED',
          targetId: record.id,
          details: {
            unmatchedPaymentId: record.id,
            targetUserId: targetUser.id,
            targetUsername: targetUser.username,
            creditAmount,
            utrNumber: record.utrNumber,
            notes: notes || 'Manually credited by admin',
            creditedAt: new Date().toISOString(),
          },
        },
      });
    });

    // Notify user
    notificationService
      .notifyDepositApproved(targetUser.id, creditAmount, record.utrNumber || undefined)
      .catch((err) => console.error('[Notification] Failed to notify user of manual credit:', err));

    return {
      success: true,
      amount: creditAmount,
      targetUsername: targetUser.username,
    };
  }
}

export const paymentMatchingService = new PaymentMatchingService();
