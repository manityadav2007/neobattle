import crypto from 'crypto';
import { Request, Response } from 'express';
import { prisma } from '../config/db';
import {
  hashPassword,
  comparePassword,
  generateTokenPair,
  verifyRefreshToken,
  revokeRefreshToken,
  sanitizeUser,
} from '../utils/auth.utils';
import { sendOtpEmail, OtpPurpose } from '../utils/mailer';
import { isValidIndianPhone, normalizeIndianPhone } from '../utils/validation.schemas';
import { AuthenticatedRequest } from '../middleware/authMiddleware';

const SUPER_ADMIN_EMAIL = (process.env.OWNER_EMAIL || process.env.SUPER_ADMIN_EMAIL || '').trim().toLowerCase();
const OWNER_PHONE = normalizeIndianPhone(process.env.OWNER_PHONE || '');

const OTP_TTL_MS = 10 * 60 * 1000; // 10 minutes
const OTP_COOLDOWN_MS = 60 * 1000; // 60 seconds
const OTP_MAX_ATTEMPTS = 5;

function hashOtp(email: string, purpose: OtpPurpose, otp: string): string {
  return crypto
    .createHash('sha256')
    .update(`${purpose}:${email}:${otp}`)
    .digest('hex');
}

function timingSafeEqualHex(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

async function verifyOtpCode(
  email: string,
  purpose: OtpPurpose,
  otp: string
): Promise<{ valid: boolean; otpId?: string; message?: string }> {
  const record = await prisma.emailOtp.findFirst({
    where: { email, purpose },
    orderBy: { createdAt: 'desc' },
  });

  if (!record) {
    return { valid: false, message: 'No active OTP found. Please request a new code.' };
  }

  if (record.expiresAt.getTime() < Date.now()) {
    await prisma.emailOtp.deleteMany({ where: { email, purpose } });
    return { valid: false, message: 'OTP has expired. Please request a new code.' };
  }

  if (record.attempts >= OTP_MAX_ATTEMPTS) {
    await prisma.emailOtp.deleteMany({ where: { email, purpose } });
    return { valid: false, message: 'Too many invalid attempts. Please request a new OTP.' };
  }

  const expectedHash = hashOtp(email, purpose, otp);
  if (!timingSafeEqualHex(expectedHash, record.codeHash)) {
    const nextAttempts = record.attempts + 1;
    if (nextAttempts >= OTP_MAX_ATTEMPTS) {
      await prisma.emailOtp.deleteMany({ where: { email, purpose } });
      return { valid: false, message: 'Too many invalid attempts. Please request a new OTP.' };
    }
    await prisma.emailOtp.update({
      where: { id: record.id },
      data: { attempts: nextAttempts },
    });
    const remaining = OTP_MAX_ATTEMPTS - nextAttempts;
    return {
      valid: false,
      message: `Invalid OTP code. ${remaining} attempt${remaining === 1 ? '' : 's'} remaining.`,
    };
  }

  return { valid: true, otpId: record.id };
}

function isConfiguredOwner(email?: string | null, phone?: string | null): boolean {
  const normEmail = (email || '').trim().toLowerCase();
  const normPhone = phone ? normalizeIndianPhone(phone) : '';
  const matchesEmail = Boolean(SUPER_ADMIN_EMAIL) && Boolean(normEmail) && normEmail === SUPER_ADMIN_EMAIL;
  const matchesPhone = isValidIndianPhone(OWNER_PHONE) && isValidIndianPhone(normPhone) && normPhone === OWNER_PHONE;
  return matchesEmail || matchesPhone;
}

async function getNextUserUid(): Promise<string> {
  const rows = await prisma.$queryRaw<Array<{ max_num: number | bigint | null }>>`
    SELECT MAX(CAST(SUBSTRING(uid FROM 4) AS INTEGER)) AS max_num
    FROM "User"
    WHERE uid ~ '^FA-[0-9]+$'
  `;
  const rawMax = rows?.[0]?.max_num;
  const maxNum = rawMax != null ? Number(rawMax) : 1000;
  const safeBase = Number.isFinite(maxNum) && maxNum >= 1000 ? maxNum : 1000;
  return `FA-${safeBase + 1}`;
}

async function enforceSuperAdmin(
  userId: string,
  email: string,
  phone: string | null | undefined,
  currentRole: string
): Promise<string> {
  if (isConfiguredOwner(email, phone) && currentRole !== 'SUPER_ADMIN') {
    await prisma.user.update({
      where: { id: userId },
      data: { role: 'SUPER_ADMIN' },
    });
    return 'SUPER_ADMIN';
  }
  return currentRole;
}

export async function sendOtp(req: AuthenticatedRequest, res: Response): Promise<void> {
  const email = String(req.body.email || '').trim().toLowerCase();
  const purpose = req.body.purpose as OtpPurpose;

  // Logged-in users requesting a password reset OTP can only send it to their own registered email
  if (purpose === 'RESET_PASSWORD' && req.user?.email) {
    const authEmail = req.user.email.trim().toLowerCase();
    if (email !== authEmail) {
      res.status(403).json({
        success: false,
        message: 'You can only send a password reset OTP to your own registered email address.',
        field: 'email',
      });
      return;
    }
  }

  const existingUser = await prisma.user.findUnique({ where: { email } });

  if (purpose === 'SIGNUP' && existingUser) {
    res.status(409).json({
      success: false,
      message: 'This email is already registered',
      field: 'email',
    });
    return;
  }

  if (purpose === 'RESET_PASSWORD' && !existingUser) {
    res.status(404).json({
      success: false,
      message: "This account doesn't exist.",
      field: 'email',
    });
    return;
  }

  const latestOtp = await prisma.emailOtp.findFirst({
    where: { email, purpose },
    orderBy: { createdAt: 'desc' },
  });

  if (latestOtp) {
    const elapsed = Date.now() - latestOtp.createdAt.getTime();
    if (elapsed < OTP_COOLDOWN_MS) {
      const waitSeconds = Math.ceil((OTP_COOLDOWN_MS - elapsed) / 1000);
      res.status(429).json({
        success: false,
        message: `Please wait ${waitSeconds}s before requesting another OTP.`,
        retryAfter: waitSeconds,
      });
      return;
    }
  }

  const otp = String(crypto.randomInt(100000, 1000000));
  const codeHash = hashOtp(email, purpose, otp);
  const expiresAt = new Date(Date.now() + OTP_TTL_MS);

  await prisma.emailOtp.deleteMany({ where: { email, purpose } });
  const created = await prisma.emailOtp.create({
    data: {
      email,
      codeHash,
      purpose,
      expiresAt,
      attempts: 0,
    },
  });

  try {
    await sendOtpEmail(email, otp, purpose);
  } catch (err: any) {
    await prisma.emailOtp.deleteMany({ where: { id: created.id } }).catch(() => {});
    res.status(502).json({
      success: false,
      message: err?.message || 'Failed to send OTP email. Please try again.',
    });
    return;
  }

  res.json({
    success: true,
    message:
      purpose === 'SIGNUP'
        ? 'Verification OTP sent to your email.'
        : 'Reset OTP sent to your registered email address.',
  });
}

export async function register(req: Request, res: Response): Promise<void> {
  const email = String(req.body.email || '').trim().toLowerCase();
  const otp = String(req.body.otp || '').trim();
  const rawPhone = typeof req.body.phone === 'string' ? req.body.phone.trim() : '';
  const phone = rawPhone ? normalizeIndianPhone(rawPhone) : undefined;
  const username = String(req.body.username || '').trim();
  const { password, displayName } = req.body;

  if (phone && !isValidIndianPhone(phone)) {
    res.status(400).json({
      success: false,
      message: 'Please enter a valid 10-digit Indian mobile number',
    });
    return;
  }

  const orConditions: Array<{ email?: string; username?: string; phone?: string }> = [
    { email },
    { username },
  ];
  if (phone) {
    orConditions.push({ phone });
  }

  const existing = await prisma.user.findFirst({
    where: { OR: orConditions },
  });

  if (existing) {
    let message = 'Account details are already registered';
    let field = 'form';
    if (phone && existing.phone === phone) {
      message = 'This phone number is already registered';
      field = 'phone';
    } else if (existing.email.toLowerCase() === email) {
      message = 'This email is already registered';
      field = 'email';
    } else if (existing.username === username) {
      message = 'This username is already taken';
      field = 'username';
    }
    res.status(409).json({ success: false, message, field });
    return;
  }

  const otpCheck = await verifyOtpCode(email, 'SIGNUP', otp);
  if (!otpCheck.valid) {
    res.status(400).json({
      success: false,
      message: otpCheck.message || 'Invalid or expired OTP',
      field: 'otp',
    });
    return;
  }

  const passwordHash = await hashPassword(password);
  const role = isConfiguredOwner(email, phone) ? 'SUPER_ADMIN' : undefined;

  let user;
  const MAX_UID_RETRIES = 5;
  for (let attempt = 0; attempt < MAX_UID_RETRIES; attempt++) {
    const uid = await getNextUserUid();
    try {
      user = await prisma.user.create({
        data: {
          uid,
          email,
          ...(phone ? { phone } : {}),
          username,
          passwordHash,
          displayName: displayName || username,
          emailVerified: true,
          role: role as any,
          wallet: { create: {} },
        },
      });
      break;
    } catch (err: any) {
      const target = Array.isArray(err?.meta?.target)
        ? err.meta.target.join(',')
        : String(err?.meta?.target || '');
      const isUidCollision = err?.code === 'P2002' && target.includes('uid');
      if (isUidCollision && attempt < MAX_UID_RETRIES - 1) {
        continue;
      }
      if (err?.code === 'P2002') {
        if (target.includes('phone')) {
          res.status(409).json({ success: false, message: 'This phone number is already registered', field: 'phone' });
          return;
        }
        if (target.includes('email')) {
          res.status(409).json({ success: false, message: 'This email is already registered', field: 'email' });
          return;
        }
        if (target.includes('username')) {
          res.status(409).json({ success: false, message: 'This username is already taken', field: 'username' });
          return;
        }
      }
      throw err;
    }
  }

  if (!user) {
    res.status(500).json({ success: false, message: 'Failed to allocate a unique user ID' });
    return;
  }

  await prisma.emailOtp.deleteMany({ where: { email, purpose: 'SIGNUP' } });

  const tokens = await generateTokenPair(user);

  res.status(201).json({
    success: true,
    message: 'Registration successful',
    data: { user: sanitizeUser(user), ...tokens },
  });
}

export async function resetPassword(req: AuthenticatedRequest, res: Response): Promise<void> {
  const email = String(req.body.email || '').trim().toLowerCase();
  const otp = String(req.body.otp || '').trim();
  const newPassword = String(req.body.newPassword || '');

  // Logged-in users can only reset the password for their own registered email
  if (req.user?.email && email !== req.user.email.trim().toLowerCase()) {
    res.status(403).json({
      success: false,
      message: 'You can only reset the password for your own registered email address.',
      field: 'email',
    });
    return;
  }

  const otpCheck = await verifyOtpCode(email, 'RESET_PASSWORD', otp);
  if (!otpCheck.valid) {
    res.status(400).json({
      success: false,
      message: otpCheck.message || 'Invalid or expired OTP',
      field: 'otp',
    });
    return;
  }

  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) {
    await prisma.emailOtp.deleteMany({ where: { email, purpose: 'RESET_PASSWORD' } });
    res.status(400).json({
      success: false,
      message: 'Invalid or expired OTP',
      field: 'otp',
    });
    return;
  }

  const passwordHash = await hashPassword(newPassword);

  await prisma.$transaction([
    prisma.user.update({
      where: { id: user.id },
      data: { passwordHash },
    }),
    prisma.emailOtp.deleteMany({ where: { email, purpose: 'RESET_PASSWORD' } }),
    prisma.refreshToken.deleteMany({ where: { userId: user.id } }),
  ]);

  res.json({
    success: true,
    message: 'Password reset successful. Please sign in with your new password.',
  });
}

export async function login(req: Request, res: Response): Promise<void> {
  const email = String(req.body.email || '').trim().toLowerCase();
  const { password } = req.body;

  let user = await prisma.user.findUnique({ where: { email } });

  if (!user || !user.isActive) {
    res.status(401).json({ success: false, message: 'Invalid credentials' });
    return;
  }

  const valid = await comparePassword(password, user.passwordHash);
  if (!valid) {
    res.status(401).json({ success: false, message: 'Invalid credentials' });
    return;
  }

  const updatedRole = await enforceSuperAdmin(user.id, user.email, user.phone, user.role);
  if (updatedRole !== user.role) {
    user = await prisma.user.findUnique({ where: { id: user.id } });
    if (!user) {
      res.status(500).json({ success: false, message: 'Server error' });
      return;
    }
  }

  const tokens = await generateTokenPair(user);

  res.json({
    success: true,
    message: 'Login successful',
    data: { user: sanitizeUser(user), ...tokens },
  });
}

export async function refresh(req: Request, res: Response): Promise<void> {
  const { refreshToken } = req.body;

  const userId = await verifyRefreshToken(refreshToken);
  if (!userId) {
    res.status(401).json({ success: false, message: 'Invalid or expired refresh token' });
    return;
  }

  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user || !user.isActive) {
    res.status(401).json({ success: false, message: 'User not found' });
    return;
  }

  await revokeRefreshToken(refreshToken);
  const tokens = await generateTokenPair(user);

  res.json({ success: true, data: tokens });
}

export async function logout(req: Request, res: Response): Promise<void> {
  const { refreshToken } = req.body;
  if (refreshToken) {
    await revokeRefreshToken(refreshToken);
  }
  res.json({ success: true, message: 'Logged out successfully' });
}

export async function me(req: AuthenticatedRequest, res: Response): Promise<void> {
  let user = await prisma.user.findUnique({
    where: { id: req.user!.id },
    include: { wallet: true },
  });

  if (!user) {
    res.status(404).json({ success: false, message: 'User not found' });
    return;
  }

  const updatedRole = await enforceSuperAdmin(user.id, user.email, user.phone, user.role);
  if (updatedRole !== user.role) {
    user = await prisma.user.findUnique({
      where: { id: user.id },
      include: { wallet: true },
    });
    if (!user) {
      res.status(500).json({ success: false, message: 'Server error' });
      return;
    }
  }

  res.json({
    success: true,
    data: {
      ...sanitizeUser(user),
      isOwner: user.role === 'SUPER_ADMIN' || isConfiguredOwner(user.email, user.phone),
      ign: user.ign,
      wallet: user.wallet
        ? { balance: Number(user.wallet.balance), currency: user.wallet.currency === 'USD' ? 'INR' : (user.wallet.currency || 'INR') }
        : null,
    },
  });
}

export async function checkUsername(req: Request, res: Response): Promise<void> {
  const { username } = req.query;
  if (!username || typeof username !== 'string' || username.length < 3) {
    res.status(400).json({ success: false, message: 'Username must be at least 3 characters' });
    return;
  }
  const existing = await prisma.user.findUnique({ where: { username } });
  res.json({ success: true, data: { available: !existing } });
}

export async function updateIgn(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { ign } = req.body;
  if (!ign || typeof ign !== 'string') {
    res.status(400).json({ success: false, message: 'IGN is required' });
    return;
  }

  const user = await prisma.user.update({
    where: { id: req.user!.id },
    data: { ign, ignUpdatedAt: new Date() },
  });

  res.json({ success: true, data: { ign: user.ign } });
}
