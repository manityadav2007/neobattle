import { RequestHandler } from 'express';
import { UserRole } from '@prisma/client';
import { isValidIndianPhone, normalizeIndianPhone } from '../utils/validation.schemas';

const SUPER_ROLES: UserRole[] = [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.MODERATOR];
const SUPER_ONLY: UserRole[] = [UserRole.SUPER_ADMIN, UserRole.ADMIN];

export const adminCheck: RequestHandler = (req, res, next): void => {
  if (!req.user) {
    res.status(401).json({ success: false, message: 'Unauthorized' });
    return;
  }

  if (!SUPER_ROLES.includes(req.user.role)) {
    res.status(403).json({ success: false, message: 'Admin access required' });
    return;
  }

  next();
};

export const adminOnly: RequestHandler = (req, res, next): void => {
  if (!req.user) {
    res.status(401).json({ success: false, message: 'Unauthorized' });
    return;
  }

  if (!SUPER_ONLY.includes(req.user.role)) {
    res.status(403).json({ success: false, message: 'Admin only' });
    return;
  }

  next();
};

export const superAdminOnly: RequestHandler = (req, res, next): void => {
  if (!req.user) {
    res.status(401).json({ success: false, message: 'Unauthorized' });
    return;
  }

  if (req.user.role !== UserRole.SUPER_ADMIN) {
    res.status(403).json({ success: false, message: 'Super admin only' });
    return;
  }

  next();
};

export const hostOrSuper: RequestHandler = (req, res, next): void => {
  if (!req.user) {
    res.status(401).json({ success: false, message: 'Unauthorized' });
    return;
  }

  if (req.user.role !== UserRole.HOST && !SUPER_ROLES.includes(req.user.role)) {
    res.status(403).json({ success: false, message: 'Host or admin access required' });
    return;
  }

  next();
};

const OWNER_EMAIL = (process.env.OWNER_EMAIL || '').trim().toLowerCase();
const OWNER_PHONE = normalizeIndianPhone(process.env.OWNER_PHONE || '');

export const ownerOnly: RequestHandler = (req, res, next): void => {
  if (!req.user) {
    res.status(401).json({ success: false, message: 'Unauthorized' });
    return;
  }

  const isOwnerEmail = Boolean(OWNER_EMAIL) && req.user.email.trim().toLowerCase() === OWNER_EMAIL;
  const userPhone = req.user.phone ? normalizeIndianPhone(req.user.phone) : '';
  const isOwnerPhone =
    isValidIndianPhone(OWNER_PHONE) && isValidIndianPhone(userPhone) && userPhone === OWNER_PHONE;

  if (req.user.role !== UserRole.SUPER_ADMIN && !isOwnerEmail && !isOwnerPhone) {
    res.status(403).json({ success: false, message: 'Owner access required' });
    return;
  }

  next();
};
