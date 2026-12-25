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
import { AuthenticatedRequest } from '../middleware/authMiddleware';

const SUPER_ADMIN_EMAIL = (process.env.OWNER_EMAIL || process.env.SUPER_ADMIN_EMAIL || '').trim().toLowerCase();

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

async function enforceSuperAdmin(userId: string, email: string, currentRole: string): Promise<string> {
  if (SUPER_ADMIN_EMAIL && email.trim().toLowerCase() === SUPER_ADMIN_EMAIL && currentRole !== 'SUPER_ADMIN') {
    await prisma.user.update({
      where: { id: userId },
      data: { role: 'SUPER_ADMIN' },
    });
    return 'SUPER_ADMIN';
  }
  return currentRole;
}

export async function register(req: Request, res: Response): Promise<void> {
  const { email, username, password, displayName } = req.body;

  const existing = await prisma.user.findFirst({
    where: { OR: [{ email }, { username }] },
  });

  if (existing) {
    res.status(409).json({
      success: false,
      message: existing.email === email ? 'Email already registered' : 'Username taken',
    });
    return;
  }

  const passwordHash = await hashPassword(password);
  const role =
    SUPER_ADMIN_EMAIL && email.trim().toLowerCase() === SUPER_ADMIN_EMAIL
      ? 'SUPER_ADMIN'
      : undefined;

  let user;
  const MAX_UID_RETRIES = 5;
  for (let attempt = 0; attempt < MAX_UID_RETRIES; attempt++) {
    const uid = await getNextUserUid();
    try {
      user = await prisma.user.create({
        data: {
          uid,
          email,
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
      if (err?.code === 'P2002' && (target.includes('email') || target.includes('username'))) {
        res.status(409).json({
          success: false,
          message: target.includes('email') ? 'Email already registered' : 'Username taken',
        });
        return;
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
  const { email, password } = req.body;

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

  const updatedRole = await enforceSuperAdmin(user.id, user.email, user.role);
  if (updatedRole !== user.role) {
    user = await prisma.user.findUnique({ where: { id: user.id } });
    if (!user) { res.status(500).json({ success: false, message: 'Server error' }); return; }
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

  const updatedRole = await enforceSuperAdmin(user.id, user.email, user.role);
  if (updatedRole !== user.role) {
    user = await prisma.user.findUnique({
      where: { id: user.id },
      include: { wallet: true },
    });
    if (!user) { res.status(500).json({ success: false, message: 'Server error' }); return; }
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
