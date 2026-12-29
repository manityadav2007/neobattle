import { z } from 'zod';

const INDIAN_PHONE_REGEX = /^[6-9]\d{9}$/;

export function normalizeIndianPhone(input: string): string {
  const cleaned = String(input || '').replace(/[\s\-()]/g, '');
  if (cleaned.startsWith('+91')) {
    return cleaned.slice(3);
  }
  if (cleaned.length === 12 && cleaned.startsWith('91')) {
    return cleaned.slice(2);
  }
  if (cleaned.length === 11 && cleaned.startsWith('0')) {
    return cleaned.slice(1);
  }
  return cleaned;
}

export function isValidIndianPhone(normalized: string): boolean {
  return INDIAN_PHONE_REGEX.test(normalized);
}

const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .regex(/[A-Z]/, 'Password must contain an uppercase letter')
  .regex(/[a-z]/, 'Password must contain a lowercase letter')
  .regex(/[0-9]/, 'Password must contain a number');

export const otpPurposeSchema = z.enum(['SIGNUP', 'RESET_PASSWORD']);

export const sendOtpSchema = z.object({
  email: z.string().trim().toLowerCase().email('Invalid email address'),
  purpose: otpPurposeSchema,
});

export const resetPasswordSchema = z.object({
  email: z.string().trim().toLowerCase().email('Invalid email address'),
  otp: z.string().trim().regex(/^\d{6}$/, 'OTP must be a 6-digit code'),
  newPassword: passwordSchema,
});

export const registerSchema = z.object({
  phone: z
    .string()
    .optional()
    .transform((val) => {
      if (val === undefined) return undefined;
      const trimmed = val.trim();
      return trimmed ? normalizeIndianPhone(trimmed) : undefined;
    })
    .refine((val) => val === undefined || isValidIndianPhone(val), {
      message: 'Please enter a valid 10-digit Indian mobile number',
    }),
  email: z.string().trim().toLowerCase().email('Invalid email address'),
  otp: z.string().trim().regex(/^\d{6}$/, 'OTP must be a 6-digit code'),
  username: z
    .string()
    .trim()
    .min(3, 'Username must be at least 3 characters')
    .max(20, 'Username must be at most 20 characters')
    .regex(/^[a-zA-Z0-9]+$/, 'Username can only contain letters and numbers (no spaces or special characters)'),
  password: passwordSchema,
  displayName: z.string().min(1).max(50).optional(),
});

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Invalid email address'),
  password: z.string().min(1, 'Password is required'),
});

export const refreshTokenSchema = z.object({
  refreshToken: z.string().min(1),
});

export const updateProfileSchema = z.object({
  username: z.string().min(3).max(20).regex(/^[a-zA-Z0-9_]+$/, 'Username can only contain letters, numbers, and underscores').optional(),
  displayName: z.string().min(1).max(50).optional(),
  avatarUrl: z
    .string()
    .trim()
    .max(500)
    .refine(
      (val) => {
        if (val.startsWith('/') && !val.startsWith('//')) return true;
        try {
          const parsed = new URL(val);
          return parsed.protocol === 'https:';
        } catch {
          return false;
        }
      },
      { message: 'avatarUrl must be an https:// URL or a safe relative path starting with /' }
    )
    .optional(),
  freeFireId: z.string().min(5).max(20).optional(),
  notifyTournaments: z.boolean().optional(),
  notifyResults: z.boolean().optional(),
  notifyAlerts: z.boolean().optional(),
});

export const createTeamSchema = z.object({
  name: z.string().min(3).max(30),
  tag: z.string().min(2).max(6).regex(/^[A-Z0-9]+$/),
  logoUrl: z.string().url().optional(),
});

export const joinTeamSchema = z.object({
  teamId: z.string().cuid(),
});

export const requestJoinTeamSchema = z.object({
  teamCode: z.string().min(1).max(50),
});

export const reviewJoinRequestSchema = z.object({
  action: z.enum(['ACCEPT', 'REJECT']),
});

const baseCreateTournamentSchema = z.object({
  title: z.string().min(5).max(100),
  description: z.string().max(2000).optional(),
  format: z.enum(['SOLO', 'DUO', 'SQUAD']),
  platform: z.enum(['MOBILE', 'PC']).default('MOBILE'),
  gameMode: z.enum(['FULL_MAP', 'CLASH_SQUAD']).default('FULL_MAP'),
  entryFee: z.number().min(0).max(1000),
  prizePool: z.number().min(0),
  maxParticipants: z.number().int().min(2).max(100),
  mapName: z.string().max(50).optional(),
  rules: z.string().max(5000).optional(),
  prizeFirst: z.number().min(0).optional(),
  prizeSecond: z.number().min(0).optional().nullable(),
  prizeThird: z.number().min(0).optional().nullable(),
  tournamentFormat: z.enum(['PLACEMENT', 'PER_KILL']).optional().default('PLACEMENT'),
  perKillRate: z.number().min(0).optional().nullable(),
  booyahPrize: z.number().min(0).optional().nullable(),
  registrationStart: z.string().datetime(),
  registrationEnd: z.string().datetime(),
  startTime: z.string().datetime(),
  requiredLevel: z.number().int().min(0).max(100).optional().default(0),
  minLevel: z.number().int().min(0).max(100).optional(),
  isFree: z.boolean().optional(),
});

export const createTournamentSchema = baseCreateTournamentSchema.refine(
  (data) => !(data.tournamentFormat === 'PER_KILL' && data.format !== 'SOLO'),
  {
    message: 'Per-Kill prize mode is only allowed for Solo tournaments',
    path: ['tournamentFormat'],
  }
);

export const updateTournamentSchema = baseCreateTournamentSchema.partial().extend({
  status: z.enum(['DRAFT', 'REGISTRATION', 'ACTIVE', 'COMPLETED', 'CANCELLED']).optional(),
  roomId: z.string().optional(),
  roomPassword: z.string().optional(),
});

export const registerTournamentSchema = z.object({
  tournamentId: z.string().cuid(),
  teamId: z.string().cuid().optional(),
  teamName: z.string().optional(),
  teamUids: z.array(z.string().min(3)).optional(),
  squadUids: z.array(z.string().min(3)).optional(),
});

export const walletDepositSchema = z.object({
  amount: z.number().positive(),
});

export const walletWithdrawSchema = z.object({
  amount: z.number().positive(),
  payoutMethod: z.enum(['UPI', 'BANK_TRANSFER']),
  upiId: z.string().optional(),
  bankAccountNumber: z.string().optional(),
  bankIfsc: z.string().optional(),
  accountHolderName: z.string().optional(),
});

export const verificationSubmitSchema = z.object({
  freeFireId: z.string().min(5).max(20),
  screenshotUrl: z.string().url(),
});

export const verificationReviewSchema = z.object({
  status: z.enum(['APPROVED', 'REJECTED']),
  rejectionReason: z.string().max(500).optional(),
  gameLevel: z.coerce.number().int().min(0).optional(),
});

export const updateEntryScoreSchema = z.object({
  placement: z.number().int().min(1).optional(),
  kills: z.number().int().min(0).optional(),
  points: z.number().int().min(0).optional(),
});

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  status: z.string().optional(),
  format: z.string().optional(),
  platform: z.string().optional(),
  gameMode: z.string().optional(),
  tournamentFormat: z.string().optional(),
  type: z.string().optional(),
  search: z.string().optional(),
  all: z.union([z.string(), z.boolean()]).optional(),
});
