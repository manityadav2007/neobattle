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
import { isValidIndianPhone, normalizeIndianPhone } from '../utils/validation.schemas';
import { AuthenticatedRequest } from '../middleware/authMiddleware';

const SUPER_ADMIN_EMAIL = (process.env.OWNER_EMAIL || process.env.SUPER_ADMIN_EMAIL || '').trim().toLowerCase();
const OWNER_PHONE = normalizeIndianPhone(process.env.OWNER_PHONE || '');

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

export async function register(req: Request, res: Response): Promise<void> {
  const email = String(req.body.email || '').trim().toLowerCase();
  const phone = normalizeIndianPhone(String(req.body.phone || ''));
  const username = String(req.body.username || '').trim();
  const { password, displayName } = req.body;

  if (!isValidIndianPhone(phone)) {
    res.status(400).json({
      success: false,
      message: 'Please enter a valid 10-digit Indian mobile number',
    });
    return;
  }

  const existing = await prisma.user.findFirst({
    where: { OR: [{ email }, { phone }, { username }] },
  });

  if (existing) {
    let message = 'Account details are already registered';
    let field = 'form';
    if (existing.phone === phone) {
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
          phone,
          username,
          passwordHash,
          displayName: displayName || username,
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

  const tokens = await generateTokenPair(user);

  res.status(201).json({
    success: true,
    message: 'Registration successful',
    data: { user: sanitizeUser(user), ...tokens },
  });
}

export async function login(req: Request, res: Response): Promise<void> {
  const rawIdentifier = String(req.body.identifier ?? req.body.email ?? '').trim();
  const { password } = req.body;

  if (!rawIdentifier) {
    res.status(400).json({ success: false, message: 'Phone number or email is required' });
    return;
  }

  const normalizedPhone = normalizeIndianPhone(rawIdentifier);
  const isPhoneLogin = !rawIdentifier.includes('@') && isValidIndianPhone(normalizedPhone);

  let user = isPhoneLogin
    ? await prisma.user.findUnique({ where: { phone: normalizedPhone } })
    : await prisma.user.findUnique({ where: { email: rawIdentifier.toLowerCase() } });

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
