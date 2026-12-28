import { api, ApiResponse, setAuthTokens, clearAuthTokens } from './api';

export type UserRole = 'PLAYER' | 'HOST' | 'ADMIN' | 'MODERATOR' | 'SUPER_ADMIN';

export interface User {
  id: string;
  uid: string;
  email: string;
  phone?: string | null;
  username: string;
  role: UserRole;
  isVerified: boolean;
  emailVerified?: boolean;
  gameLevel: number;
  freeFireId: string | null;
  ign: string | null;
  displayName: string | null;
  avatarUrl: string | null;
  verificationScreenshotUrl: string | null;
  notifyTournaments?: boolean;
  notifyResults?: boolean;
  notifyAlerts?: boolean;
  createdAt: string;
  wallet?: { balance: number; currency: string } | null;
  // Auto-linked Free Fire API fields
  freeFireUid?: string | null;
  freeFireRegion?: string | null;
  inGameNickname?: string | null;
  inGameLevel?: number | null;
  lastSyncedAt?: string | null;
  lastRefreshAt?: string | null;
  refreshCountToday?: number;
}

export interface Tournament {
  id: string;
  uid: string;
  title: string;
  description: string | null;
  format: 'SOLO' | 'DUO' | 'SQUAD';
  platform: 'MOBILE' | 'PC';
  gameMode: 'FULL_MAP' | 'CLASH_SQUAD';
  status: 'DRAFT' | 'REGISTRATION' | 'ACTIVE' | 'COMPLETED' | 'CANCELLED' | 'PENDING_PAYOUT' | 'PAID';
  entryFee: number | string;
  prizePool: number | string;
  prizeFirst?: number | string | null;
  prizeSecond?: number | string | null;
  prizeThird?: number | string | null;
  tournamentFormat?: 'PLACEMENT' | 'PER_KILL';
  perKillRate?: number | string | null;
  booyahPrize?: number | string | null;
  finalKillList?: any;
  maxParticipants: number;
  teamSize: string | null;
  mapName: string | null;
  map?: string | null;
  roomId: string | null;
  roomPassword?: string | null;
  requiredLevel: number;
  minLevel?: number;
  rules?: string | null;
  registrationStart?: string;
  startTime: string;
  registrationEnd: string;
  endTime?: string | null;
  delayedCount?: number;
  platformCommission?: number | string;
  hostCommission?: number | string;
  remainingPool?: number | string;
  isRegistered?: boolean;
  canSeeRoom?: boolean;
  _count?: { entries: number };
  creator?: { id: string; username: string };
  creatorId: string;
  entries?: any[];
}

export interface WalletLimits {
  minDeposit: number;
  maxDeposit: number;
  minWithdrawal: number;
  maxWithdrawal: number;
  maxDailyWithdrawalPerUser: number;
}

export interface WalletData {
  id: string;
  balance: number;
  currency: string;
  transactions: Transaction[];
  limits?: WalletLimits;
}

export interface Transaction {
  id: string;
  type: string;
  status: string;
  amount: number;
  description: string | null;
  createdAt: string;
  expiresAt?: string | null;
  timerExpiresAt?: string | null;
  metadata?: any;
}

export interface TeamMemberUser {
  id: string;
  username: string;
  displayName?: string | null;
  avatarUrl: string | null;
  freeFireId?: string | null;
  ign?: string | null;
  gameLevel?: number;
  isVerified?: boolean;
}

export interface Team {
  id: string;
  name: string;
  tag: string;
  logoUrl: string | null;
  members: Array<{
    user: TeamMemberUser;
    role: string;
  }>;
  leader: { id: string; username: string; displayName?: string | null; avatarUrl?: string | null; freeFireId?: string | null; gameLevel?: number };
  _count?: { members: number };
}

export interface TeamJoinRequest {
  id: string;
  teamId: string;
  userId: string;
  status: 'PENDING' | 'ACCEPTED' | 'REJECTED';
  createdAt: string;
  user: {
    id: string;
    username: string;
    displayName?: string | null;
    avatarUrl?: string | null;
    freeFireId?: string | null;
    ign?: string | null;
    gameLevel: number;
    isVerified: boolean;
    createdAt?: string;
  };
}

export const authApi = {
  checkUsername: async (username: string) => {
    const res = await api.get<ApiResponse<{ available: boolean }>>('/auth/check-username', { params: { username } });
    return res.data;
  },
  sendOtp: async (data: { email: string; purpose: 'SIGNUP' | 'RESET_PASSWORD' }) => {
    const res = await api.post<ApiResponse<null>>('/auth/send-otp', data);
    return res.data;
  },
  register: async (data: { phone?: string; email: string; otp: string; username: string; password: string; displayName?: string }) => {
    const res = await api.post<ApiResponse<{ user: User; accessToken: string; refreshToken: string }>>('/auth/register', data);
    if (res.data.data) setAuthTokens(res.data.data.accessToken, res.data.data.refreshToken);
    return res.data;
  },
  resetPassword: async (data: { email: string; otp: string; newPassword: string }) => {
    const res = await api.post<ApiResponse<null>>('/auth/reset-password', data);
    return res.data;
  },
  login: async (data: { email: string; password: string }) => {
    const res = await api.post<ApiResponse<{ user: User; accessToken: string; refreshToken: string }>>('/auth/login', data);
    if (res.data.data) setAuthTokens(res.data.data.accessToken, res.data.data.refreshToken);
    return res.data;
  },
  logout: async () => {
    const refreshToken = localStorage.getItem('refreshToken');
    try {
      await api.post('/auth/logout', { refreshToken });
    } finally {
      clearAuthTokens();
    }
  },
  me: async () => {
    const res = await api.get<ApiResponse<User>>('/auth/me');
    return res.data;
  },
  updateIgn: async (ign: string) => {
    const res = await api.patch('/auth/ign', { ign });
    return res.data;
  },
};

export const tournamentApi = {
  list: async (params?: { page?: number; limit?: number; status?: string; format?: string; platform?: string; gameMode?: string; tournamentFormat?: string; type?: string; all?: boolean; search?: string }) => {
    const res = await api.get<ApiResponse<Tournament[]>>('/tournaments', { params });
    return res.data;
  },
  get: async (id: string) => {
    const res = await api.get<ApiResponse<Tournament>>(`/tournaments/${id}`);
    return res.data;
  },
  checkPlayer: async (uid: string, requiredLevel?: number) => {
    const res = await api.get<{
      success: boolean;
      data: {
        id?: string;
        username?: string;
        ign?: string | null;
        nickname?: string;
        level?: number;
        freeFireId: string;
        gameLevel?: number;
        isVerified?: boolean;
        avatarUrl?: string | null;
      };
      message?: string;
    }>('/tournaments/check-player', { params: { uid, requiredLevel } });
    return res.data;
  },
  register: async (tournamentId: string, teamId?: string, teamUids?: string[], teamName?: string, registrationMode?: 'TEAM' | 'MANUAL') => {
    const res = await api.post('/tournaments/register', { tournamentId, teamId, teamUids, squadUids: teamUids, teamName, registrationMode });
    return res.data;
  },
  my: async () => {
    const res = await api.get('/tournaments/my');
    return res.data;
  },
  create: async (data: Record<string, unknown>) => {
    const res = await api.post('/tournaments', data);
    return res.data;
  },
  complete: async (id: string) => {
    const res = await api.patch(`/tournaments/${id}/complete`);
    return res.data;
  },
  update: async (id: string, data: Record<string, unknown>) => {
    const res = await api.patch(`/tournaments/${id}`, data);
    return res.data;
  },
  delete: async (id: string) => {
    const res = await api.delete(`/tournaments/${id}`);
    return res.data;
  },
};

export const walletApi = {
  get: async () => {
    const res = await api.get<ApiResponse<WalletData>>('/wallet');
    return res.data;
  },
  getLimits: async () => {
    const res = await api.get<ApiResponse<WalletLimits>>('/wallet/limits');
    return res.data;
  },
  deposit: async (amount: number) => {
    const res = await api.post('/wallet/deposit', { amount });
    return res.data;
  },
  withdraw: async (
    amount: number,
    payout: {
      payoutMethod: 'UPI' | 'BANK_TRANSFER';
      upiId?: string;
      bankAccountNumber?: string;
      bankIfsc?: string;
      accountHolderName?: string;
    }
  ) => {
    const res = await api.post('/wallet/withdraw', { amount, ...payout });
    return res.data;
  },
  transactions: async (page = 1) => {
    const res = await api.get('/wallet/transactions', { params: { page } });
    return res.data;
  },
};

export const teamApi = {
  list: async (page = 1) => {
    const res = await api.get<ApiResponse<Team[]>>('/teams', { params: { page } });
    return res.data;
  },
  my: async () => {
    const res = await api.get<ApiResponse<Team | null>>('/teams/my');
    return res.data;
  },
  get: async (id: string) => {
    const res = await api.get<ApiResponse<Team>>(`/teams/${id}`);
    return res.data;
  },
  create: async (data: { name: string; tag: string; logoUrl?: string }) => {
    const res = await api.post('/teams', data);
    return res.data;
  },
  join: async (teamId: string) => {
    const res = await api.post('/teams/join', { teamId });
    return res.data;
  },
  requestJoin: async (teamCode: string) => {
    const res = await api.post<ApiResponse<TeamJoinRequest>>('/teams/request-join', { teamCode });
    return res.data;
  },
  getRequests: async (teamId: string) => {
    const res = await api.get<ApiResponse<TeamJoinRequest[]>>(`/teams/${teamId}/requests`);
    return res.data;
  },
  reviewRequest: async (requestId: string, action: 'ACCEPT' | 'REJECT') => {
    const res = await api.post<ApiResponse<Team>>(`/teams/requests/${requestId}/review`, { action });
    return res.data;
  },
  leave: async () => {
    const res = await api.post('/teams/leave');
    return res.data;
  },
  disband: async (id: string) => {
    const res = await api.delete(`/teams/${id}`);
    return res.data;
  },
};

export interface UserStats {
  totalTournamentsPlayed: number;
  totalWins: number;
  totalPrizeMoney: number;
  winRate: number;
  league: string;
}

export const userApi = {
  leaderboard: async () => {
    const res = await api.get('/users/leaderboard');
    return res.data;
  },
  stats: async (userId?: string) => {
    const endpoint = userId ? `/users/${userId}/stats` : '/users/me/stats';
    const res = await api.get<ApiResponse<UserStats>>(endpoint);
    return res.data;
  },
  updateProfile: async (data: Record<string, unknown>) => {
    const res = await api.patch('/users/profile', data);
    return res.data;
  },
  changePassword: async (data: { currentPassword: string; newPassword: string }) => {
    const res = await api.post('/users/change-password', data);
    return res.data;
  },
  deleteAccount: async (data: { password: string }) => {
    const res = await api.post('/users/delete-account', data);
    return res.data;
  },
  search: async (q: string): Promise<{ success: boolean; data: Array<{ id: string; uid: string; username: string; displayName?: string; email?: string; avatarUrl?: string; isVerified?: boolean; freeFireId?: string | null }> }> => {
    const res = await api.get(`/users/search?q=${encodeURIComponent(q)}`);
    return res.data;
  },
};

export const uploadApi = {
  avatar: async (file: File) => {
    const formData = new FormData();
    formData.append('avatar', file);
    const res = await api.post('/upload/avatar', formData, { timeout: 30000 });
    return res.data;
  },
  teamLogo: async (file: File) => {
    const formData = new FormData();
    formData.append('teamLogo', file);
    const res = await api.post('/upload/team-logo', formData, { timeout: 30000 });
    return res.data;
  },
  verificationScreenshot: async (file: File) => {
    const formData = new FormData();
    formData.append('screenshot', file);
    const res = await api.post('/upload/verification', formData, { timeout: 30000 });
    return res.data;
  },
  giftCardImage: async (file: File) => {
    const formData = new FormData();
    formData.append('image', file);
    const res = await api.post('/upload/gift-card-image', formData, { timeout: 30000 });
    return res.data;
  },
};

export const verificationApi = {
  /** Link Free Fire UID automatically via API — no screenshot, no admin review */
  link: async (data: { uid: string; region?: string }) => {
    const res = await api.post('/verification/link', { ...data, region: 'IND' });
    return res.data;
  },
  /** Refresh nickname/level from API (max 2/day rolling window) */
  refresh: async () => {
    const res = await api.post('/verification/refresh');
    return res.data;
  },
  /** Get current link status + refresh quota */
  my: async () => {
    const res = await api.get('/verification/my');
    return res.data;
  },
  /** Admin only: read-only list of linked players */
  listLinked: async (page = 1) => {
    const res = await api.get('/verification/linked', { params: { page } });
    return res.data;
  },
};

export interface DepositRequest {
  id: string;
  userId: string;
  amount: number;
  exactAmount?: number;
  baseAmount?: number;
  utrNumber?: string | null;
  notes?: string | null;
  screenshotUrl: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'AUTO_RESOLVED';
  rejectionReason?: string;
  user?: { id: string; username: string; email: string };
  createdAt: string;
  requestCreatedAt?: string | null;
  requestExpiredAt?: string | null;
  timeSinceExpiryMs?: number;
  suggestedMatch?: {
    id: string;
    amount: number;
    sender?: string | null;
    utrNumber?: string | null;
    receivedAt: string;
    rawMessage: string;
  } | null;
}

export const depositClaimApi = {
  submit: async (formData: FormData) => {
    const res = await api.post<ApiResponse<DepositRequest>>('/deposits/claim', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return res.data;
  },
  myClaims: async () => {
    const res = await api.get<ApiResponse<DepositRequest[]>>('/deposits/my-claims');
    return res.data;
  },
};

export interface RedeemRequest {
  id: string;
  userId: string;
  amount: number;
  type: 'GIFT_CARD' | 'BANK_TRANSFER';
  accountDetails?: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  rejectionReason?: string;
  user?: { id: string; username: string; email: string };
  createdAt: string;
}

export interface AdminStats {
  totalUsers: number;
  totalTournaments: number;
  activeTournaments: number;
  linkedPlayers?: number;
  pendingVerifications: number;
  totalTransactions: number;
  totalCommissionCollected: number;
  pendingPayouts: number;
  pendingDeposits: number;
  pendingRedeems: number;
  totalHosts: number;
  recentUsers: Array<{ id: string; username: string; email: string; role: string; createdAt: string }>;
}

export interface CommissionBreakdown {
  totalCollection: number;
  platformCommission: number;
  hostCommission: number;
  remainingPool: number;
  maxPrizePool: number;
  platformRate: number;
  hostRate: number;
  prizePoolRate: number;
  totalDeductionRate: number;
}

export const adminApi = {
  stats: async () => {
    const res = await api.get('/admin/stats');
    return res.data;
  },
  users: async (page = 1) => {
    const res = await api.get('/admin/users', { params: { page } });
    return res.data;
  },
  pendingVerifications: async () => {
    const res = await api.get('/verification/pending');
    return res.data;
  },
  reviewVerification: async (id: string, status: 'APPROVED' | 'REJECTED', rejectionReason?: string, gameLevel?: number) => {
    const res = await api.patch(`/verification/${id}/review`, { status, rejectionReason, ...(status === 'APPROVED' ? { gameLevel } : {}) });
    return res.data;
  },
  pendingDeposits: async () => {
    const res = await api.get('/deposits/pending');
    return res.data;
  },
  reviewDeposit: async (
    id: string,
    status: 'APPROVED' | 'REJECTED',
    rejectionReason?: string,
    unmatchedPaymentId?: string
  ) => {
    const res = await api.patch(`/deposits/${id}/review`, { status, rejectionReason, unmatchedPaymentId });
    return res.data;
  },
  pendingRedeems: async () => {
    const res = await api.get('/admin/withdrawals', { params: { status: 'PENDING' } });
    return res.data;
  },
  listRedeems: async (status?: string) => {
    const res = await api.get('/redeem/all', { params: { status } });
    return res.data;
  },
  reviewRedeem: async (id: string, status: 'APPROVED' | 'COMPLETED' | 'REJECTED', data?: { rejectionReason?: string; giftCode?: string }) => {
    const res = await api.patch(`/redeem/${id}/review`, { status, ...data });
    return res.data;
  },
  withdrawals: async (status?: string) => {
    const res = await api.get('/admin/withdrawals', { params: { status } });
    return res.data;
  },
  reviewWithdrawal: async (id: string, status: 'COMPLETED' | 'APPROVED' | 'REJECTED', data?: { reference?: string; rejectionReason?: string; giftCode?: string }) => {
    const res = await api.patch(`/admin/withdrawals/${id}/review`, { status, ...data });
    return res.data;
  },
  promoteUser: async (userId: string) => {
    const res = await api.patch(`/admin/promote-user/${userId}`);
    return res.data;
  },
  demoteUser: async (userId: string) => {
    const res = await api.patch(`/admin/demote-user/${userId}`);
    return res.data;
  },
  awardPrize: async (data: { userId: string; amount: number; tournamentId: string }) => {
    const res = await api.post('/admin/award-prize', data);
    return res.data;
  },
  distributePrizes: async (tournamentId: string) => {
    const res = await api.post(`/admin/tournaments/${tournamentId}/distribute-prizes`);
    return res.data;
  },
  verifyUserGameLevel: async (userId: string, gameLevel: number) => {
    const res = await api.patch(`/admin/users/${userId}/verify-game-level`, { gameLevel });
    return res.data;
  },
  revenue: async () => {
    const res = await api.get('/admin/revenue');
    return res.data;
  },
  transactions: async (page = 1) => {
    const res = await api.get('/admin/transactions', { params: { page, limit: 20 } });
    return res.data;
  },
};

export interface PlatformStats {
  totalUsers: number;
  totalTournaments: number;
  activeTournaments: number;
  totalTransactions: number;
  totalPrizePool: number;
}

export interface GiftCard {
  id: string;
  name: string;
  value: number;
  imageUrl: string | null;
  priceInCoins: number;
  isActive: boolean;
  createdAt: string;
}

export interface GiftCardRedemption {
  id: string;
  userId: string;
  giftCardId: string;
  status: string;
  code?: string | null;
  reviewedAt?: string | null;
  createdAt: string;
  amountPaid?: number;
  user: { id: string; username: string; email: string };
  giftCard: { name: string; value: number; priceInCoins?: number; imageUrl?: string | null };
}

export const giftCardApi = {
  list: async () => {
    const res = await api.get('/gift-cards/list');
    return res.data;
  },
  listAll: async () => {
    const res = await api.get('/gift-cards/all');
    return res.data;
  },
  create: async (data: { name: string; value: number; imageUrl?: string; priceInCoins: number }) => {
    const res = await api.post('/gift-cards/create', data);
    return res.data;
  },
  update: async (id: string, data: Record<string, unknown>) => {
    const res = await api.patch(`/gift-cards/${id}`, data);
    return res.data;
  },
  redeem: async (giftCardId: string) => {
    const res = await api.post('/gift-cards/redeem', { giftCardId });
    return res.data;
  },
  redemptions: async () => {
    const res = await api.get('/gift-cards/redemptions');
    return res.data;
  },
  myRedemptions: async () => {
    const res = await api.get('/gift-cards/redemptions/mine');
    return res.data;
  },
  updateRedemption: async (id: string, status: string, code?: string) => {
    const res = await api.patch(`/gift-cards/redemptions/${id}`, { status, code });
    return res.data;
  },
};

export const statsApi = {
  get: async () => {
    const res = await api.get<ApiResponse<PlatformStats>>('/stats');
    return res.data;
  },
};

export interface GameProfile {
  uid: string;
  ign: string;
  level: number;
  region: string;
  avatarUrl: string | null;
}

export interface WinnerProof {
  id: string;
  tournamentId: string;
  userId: string;
  winnerUid: string;
  winnerIgn: string;
  screenshotUrl: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  rejectionReason?: string;
  createdAt: string;
  tournament?: { id: string; title: string; entryFee: number; prizePool: number };
  user?: { id: string; username: string; ign?: string; freeFireId?: string };
}

export const gameApi = {
  fetchProfile: async (uid: string) => {
    const res = await api.get<ApiResponse<GameProfile>>(`/game/profile/${uid}`);
    return res.data;
  },
  lookupUid: async (uid: string) => {
    const res = await api.get<ApiResponse<{ username: string; ign: string; level: number }>>(`/game/lookup/${uid}`);
    return res.data;
  },
};

export const hostApi = {
  getMyTournaments: async () => {
    const res = await api.get('/host/tournaments');
    return res.data;
  },
  createTournament: async (data: Record<string, unknown>) => {
    const res = await api.post('/host/tournaments', data);
    return res.data;
  },
  updateStatus: async (id: string, status: string) => {
    const res = await api.patch(`/host/tournaments/${id}/status`, { status });
    return res.data;
  },
  getEntries: async (id: string) => {
    const res = await api.get(`/host/tournaments/${id}/entries`);
    return res.data;
  },
  delayTournament: async (id: string, newStartTime: string) => {
    const res = await api.patch(`/host/tournaments/${id}/delay`, { newStartTime });
    return res.data;
  },
  completeTournament: async (id: string) => {
    const res = await api.post(`/host/tournaments/${id}/complete`);
    return res.data;
  },
  updateRoomDetails: async (id: string, data: { roomId: string; roomPassword?: string }) => {
    const res = await api.patch(`/host/tournaments/${id}/room`, data);
    return res.data;
  },
  deleteTournament: async (id: string) => {
    const res = await api.delete(`/host/tournaments/${id}`);
    return res.data;
  },
};

export function formatTag(tournament: { format: string; platform?: string; gameMode?: string }): string {
  const parts = [tournament.format];
  if (tournament.gameMode) parts.push(tournament.gameMode === 'FULL_MAP' ? 'Full Map' : 'Clash Squad');
  if (tournament.platform) parts.push(tournament.platform === 'MOBILE' ? 'Mobile' : 'PC');
  return parts.join(' | ');
}

export const winnerProofApi = {
  submit: async (data: { tournamentId: string; winnerUid: string; screenshotUrl: string }) => {
    const res = await api.post('/winner-proof/submit', data);
    return res.data;
  },
  pending: async () => {
    const res = await api.get('/winner-proof/pending');
    return res.data;
  },
  review: async (id: string, status: 'APPROVED' | 'REJECTED', rejectionReason?: string) => {
    const res = await api.patch(`/winner-proof/${id}/review`, { status, rejectionReason });
    return res.data;
  },
};

export const adjustWalletApi = {
  adjust: async (data: { userId: string; amount: number; reason?: string }) => {
    const res = await api.post('/admin/wallet/adjust', data);
    return res.data;
  },
};

export interface ResultSubmission {
  id: string;
  tournamentId: string;
  hostId: string;
  firstUid: string;
  secondUid: string | null;
  thirdUid: string | null;
  screenshotUrl: string | null;
  screenshotUrls?: string[] | null;
  videoUrl?: string | null;
  killList?: any[] | null;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  rejectionReason?: string | null;
  reviewedAt?: string | null;
  createdAt: string;
  tournament?: {
    id: string; uid: string; title: string; status: string;
    format?: string;
    tournamentFormat?: 'PLACEMENT' | 'PER_KILL' | string;
    gameMode?: string;
    prizePool: number;
    prizeFirst: number; prizeSecond: number | null; prizeThird: number | null;
    perKillRate?: number | null;
    booyahPrize?: number | null;
    finalKillList?: any | null;
    platformCommission: number; hostCommission: number;
    creator: { id: string; username: string };
    entries: Array<{
      id?: string;
      userId?: string;
      user: {
        id: string;
        username: string;
        ign?: string | null;
        inGameNickname?: string | null;
        freeFireId: string | null;
        gameLevel?: number;
      } | null;
      team?: {
        id: string;
        name: string;
        tag: string | null;
        leaderId?: string | null;
        members: Array<{
          id?: string;
          role?: string;
          user: {
            id: string;
            username: string;
            ign?: string | null;
            inGameNickname?: string | null;
            freeFireId: string | null;
            gameLevel?: number;
          } | null;
        }>;
      } | null;
    }>;
  };
  host?: { id: string; username: string; email: string };
  participants?: Array<{ userId?: string; uid: string | null; username: string | null; ign: string | null; level?: number }>;
  teams?: Array<{
    id: string;
    name: string;
    tag: string | null;
    leaderId?: string | null;
    members: Array<{
      id?: string;
      role?: string;
      user: {
        id: string;
        username: string;
        ign?: string | null;
        inGameNickname?: string | null;
        freeFireId: string | null;
        gameLevel?: number;
      } | null;
    }>;
  }>;
}

export interface CropRegion {
  x: number; // percentage (0-100) or pixel value
  y: number; // percentage (0-100) or pixel value
  width: number;
  height: number;
  unit?: 'percent' | 'pixel';
}

export const resultApi = {
  processAi: async (
    tournamentId: string,
    videoFile: File,
    cropRegion?: CropRegion,
    onProgress?: (percent: number) => void
  ) => {
    const formData = new FormData();
    formData.append('video', videoFile);
    if (cropRegion) {
      formData.append('cropRegion', JSON.stringify(cropRegion));
    }
    const res = await api.post(`/results/tournament/${tournamentId}/process-ai`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: 300000,
      onUploadProgress: (progressEvent) => {
        if (onProgress && progressEvent.total) {
          const percent = Math.round((progressEvent.loaded * 100) / progressEvent.total);
          onProgress(percent);
        }
      },
    });
    return res.data;
  },
  submit: async (
    tournamentId: string,
    data: {
      firstUid?: string;
      secondUid?: string;
      thirdUid?: string;
      screenshotUrl?: string;
      videoUrl?: string;
      killList?: any[];
      booyahUid?: string;
    }
  ) => {
    const res = await api.post(`/results/tournament/${tournamentId}/submit`, data);
    return res.data;
  },
  submitScreenshots: async (tournamentId: string, formData: FormData) => {
    const res = await api.post(`/results/tournament/${tournamentId}/submit-screenshots`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: 120000,
    });
    return res.data;
  },
  mine: async () => {
    const res = await api.get('/results/mine');
    return res.data;
  },
  pending: async () => {
    const res = await api.get('/results/pending');
    return res.data;
  },
  review: async (id: string, action: 'APPROVE' | 'REJECT', rejectionReason?: string) => {
    const res = await api.patch(`/results/${id}/review`, { action, rejectionReason });
    return res.data;
  },
};

export const depositApi = {
  request: async (data: { amount: number; screenshotUrl: string }) => {
    const res = await api.post('/deposits/request', data);
    return res.data;
  },
};

export interface DynamicDepositOrder {
  transactionId: string;
  tr?: string;
  amount?: number;
  requestedAmount: number;
  actualQrAmount: number;
  upiDeepLink: string;
  qrCodeDataUrl: string;
  timerExpiresAt: string;
  expiresAt: string;
}

export interface DepositOrderStatus {
  transactionId: string;
  status: 'PENDING' | 'AWAITING_LATE_MATCH' | 'COMPLETED' | 'EXPIRED' | 'FAILED';
  isCompleted: boolean;
  isExpired: boolean;
  isLateMatch: boolean;
  requestedAmount: number;
  actualQrAmount: number;
  timerExpiresAt: string;
  expiresAt: string;
  balance: number;
}

export interface UnmatchedPaymentRecord {
  id: string;
  amount: number | string;
  rawMessage: string;
  sender: string | null;
  utrNumber: string | null;
  receivedAt: string;
  status: 'PENDING' | 'RESOLVED';
  resolvedAt: string | null;
  resolvedBy: string | null;
  resolvedUserId: string | null;
  notes: string | null;
  resolvedUser?: {
    id: string;
    username: string;
    email: string;
    freeFireId: string | null;
  } | null;
}

export interface AutoDepositRecord {
  id: string;
  userId: string;
  amount: number | string;
  requestedAmount: number | string | null;
  actualQrAmount: number | string | null;
  description: string | null;
  reference: string | null;
  status: string;
  createdAt: string;
  metadata?: any;
  user: {
    id: string;
    uid: string;
    username: string;
    email: string;
    freeFireId?: string | null;
  };
}

export interface AutoDepositSummary {
  todayCount: number;
  todayTotalAmount: number;
  allTimeCount: number;
  allTimeTotalAmount: number;
}

export const dynamicDepositApi = {
  getActive: async (): Promise<{ success: boolean; data: DynamicDepositOrder | null }> => {
    try {
      const res = await api.get('/payment/deposit/active');
      return res.data;
    } catch (err: any) {
      if (err.response?.status === 404) {
        return { success: false, data: null };
      }
      throw err;
    }
  },
  getResumable: async (id: string): Promise<{ success: boolean; data: DynamicDepositOrder | null }> => {
    try {
      const res = await api.get(`/payment/deposit/resume/${id}`);
      return res.data;
    } catch (err: any) {
      if (err.response?.status === 404) {
        return { success: false, data: null };
      }
      throw err;
    }
  },
  initiate: async (amount: number): Promise<{ success: boolean; data: DynamicDepositOrder; message?: string }> => {
    const res = await api.post('/payment/deposit/initiate', { amount });
    return res.data;
  },
  getStatus: async (transactionId: string): Promise<{ success: boolean; data: DepositOrderStatus }> => {
    const res = await api.get(`/payment/deposit/status/${transactionId}`);
    return res.data;
  },
  cancel: async (transactionId: string): Promise<{ success: boolean; message?: string }> => {
    const res = await api.post(`/payment/deposit/cancel/${transactionId}`);
    return res.data;
  },
  listUnmatched: async (status?: 'PENDING' | 'RESOLVED' | ''): Promise<{ success: boolean; data: UnmatchedPaymentRecord[] }> => {
    const query = status ? `?status=${status}` : '';
    const res = await api.get(`/payment/unmatched${query}`);
    return res.data;
  },
  creditUnmatched: async (id: string, targetUserId: string, notes?: string): Promise<{ success: boolean; data: any; message: string }> => {
    const res = await api.post(`/payment/unmatched/${id}/credit`, { targetUserId, notes });
    return res.data;
  },
  listAutoDeposits: async (): Promise<{ success: boolean; data: { deposits: AutoDepositRecord[]; summary: AutoDepositSummary } }> => {
    const res = await api.get('/payment/auto-deposits');
    return res.data;
  },
};

export const redeemApi = {
  request: async (data: { amount: number; type: string; accountDetails?: string }) => {
    const res = await api.post('/redeem/request', data);
    return res.data;
  },
  myRequests: async () => {
    const res = await api.get('/redeem/my-requests');
    return res.data;
  },
};

export interface EsportsSeason {
  id: string;
  seasonNumber: number;
  registrationDeadline: string | null;
  registrationOpen: boolean;
  matchDate: string | null;
  matchMap: string | null;
  matchMode: string | null;
  nextSeasonDate: string | null;
  prizePool?: number | string | null;
  prizeBreakdown?: string | null;
  winnerTeamId: string | null;
  createdAt: string;
  teams: EsportsTeam[];
  winner: EsportsTeam | null;
}

export interface EsportsTeam {
  id: string;
  seasonId: string;
  teamName: string;
  player1Uid: string;
  player1Ign: string;
  player2Uid: string;
  player2Ign: string;
  player3Uid: string;
  player3Ign: string;
  player4Uid: string;
  player4Ign: string;
  screenshotUrl: string;
  teamLogoUrl: string | null;
  status: 'REGISTERED' | 'DISQUALIFIED' | 'WINNER';
  registeredById: string;
  registeredBy: { id: string; username: string; email: string };
  createdAt: string;
}

export interface EsportsBan {
  id: string;
  uid: string;
  reason: string | null;
  bannedById: string;
  bannedBy: { id: string; username: string };
  createdAt: string;
}

export const esportsApi = {
  season: async () => {
    const res = await api.get('/esports/season');
    return res.data;
  },
  register: async (data: { teamName: string; player1Uid: string; player2Uid: string; player3Uid: string; player4Uid: string; screenshotUrl: string; teamLogoUrl?: string }) => {
    const res = await api.post('/esports/register', data);
    return res.data;
  },
  myTeam: async () => {
    const res = await api.get('/esports/my-team');
    return res.data;
  },
  leaderboard: async () => {
    const res = await api.get('/esports/leaderboard');
    return res.data;
  },
  bans: async () => {
    const res = await api.get('/esports/bans');
    return res.data;
  },
  addBan: async (data: { uid: string; reason?: string }) => {
    const res = await api.post('/esports/bans', data);
    return res.data;
  },
  removeBan: async (id: string) => {
    const res = await api.delete(`/esports/bans/${id}`);
    return res.data;
  },
  updateSeasonConfig: async (data: { seasonNumber?: number; registrationDeadline?: string | null; registrationOpen?: boolean; matchDate?: string | null; matchMap?: string | null; matchMode?: string | null; nextSeasonDate?: string | null; prizePool?: number | string | null; prizeBreakdown?: string | null }) => {
    const res = await api.patch('/esports/season/config', data);
    return res.data;
  },
  createSeason: async (seasonNumber: number) => {
    const res = await api.post('/esports/season/create', { seasonNumber });
    return res.data;
  },
  endSeason: async (winnerTeamId?: string) => {
    const res = await api.post('/esports/season/end', { winnerTeamId });
    return res.data;
  },
};

export const notificationApi = {
  list: async () => {
    const res = await api.get('/notifications');
    return res.data;
  },
  markRead: async (id: string) => {
    const res = await api.patch(`/notifications/${id}/read`);
    return res.data;
  },
  markAllRead: async () => {
    const res = await api.patch('/notifications/read-all');
    return res.data;
  },
};

export function formatCurrency(
  amount: number | string,
  options?: { showDecimals?: boolean; minimumFractionDigits?: number; maximumFractionDigits?: number }
): string {
  const num = typeof amount === 'string' ? parseFloat(amount) : amount;
  if (isNaN(num)) return '₹0';
  const hasDecimals = num % 1 !== 0;
  const shouldShowDecimals = options?.showDecimals ?? hasDecimals;
  const minDigits = options?.minimumFractionDigits ?? (shouldShowDecimals ? 2 : 0);
  const maxDigits = options?.maximumFractionDigits ?? (shouldShowDecimals ? 2 : 0);
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: minDigits,
    maximumFractionDigits: maxDigits,
  }).format(num);
}

export function formatDate(date: string): string {
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(date));
}

export const DEFAULT_MAP_IMAGE = '/maps/bermuda.jpg';

export function getMapTheme(mapName: string | null): { gradient: string; accent: string; label: string; overlay: string; image: string } {
  const map = (mapName || '').toLowerCase();
  if (map.includes('bermuda')) return {
    gradient: '135deg, #0f766e 0%, #0d9488 25%, #0891b2 50%, #155e75 75%, #0c4a6e 100%',
    accent: '#2dd4bf',
    label: 'Bermuda',
    overlay: 'radial-gradient(circle at 20% 30%, rgba(45,212,191,0.12) 0%, transparent 60%), radial-gradient(circle at 80% 70%, rgba(14,116,144,0.15) 0%, transparent 50%)',
    image: '/maps/bermuda.jpg',
  };
  if (map.includes('kalahari')) return {
    gradient: '135deg, #92400e 0%, #a16207 25%, #ca8a04 50%, #854d0e 75%, #713f12 100%',
    accent: '#fbbf24',
    label: 'Kalahari',
    overlay: 'radial-gradient(circle at 60% 20%, rgba(251,191,36,0.15) 0%, transparent 55%), radial-gradient(circle at 30% 80%, rgba(146,64,14,0.18) 0%, transparent 50%)',
    image: '/maps/kalahari.jpg',
  };
  if (map.includes('purgatorio') || map.includes('purgatory')) return {
    gradient: '135deg, #4c1d95 0%, #6d28d9 25%, #7c3aed 50%, #581c87 75%, #3b0764 100%',
    accent: '#a78bfa',
    label: 'Purgatory',
    overlay: 'radial-gradient(circle at 40% 30%, rgba(167,139,250,0.12) 0%, transparent 55%), radial-gradient(circle at 70% 80%, rgba(124,58,237,0.15) 0%, transparent 50%)',
    image: '/maps/purgatory.jpg',
  };
  if (map.includes('alpine')) return {
    gradient: '135deg, #0c4a6e 0%, #075985 25%, #0284c7 50%, #0e7490 75%, #155e75 100%',
    accent: '#38bdf8',
    label: 'Alpine',
    overlay: 'radial-gradient(circle at 30% 20%, rgba(56,189,248,0.15) 0%, transparent 55%), radial-gradient(circle at 80% 60%, rgba(12,74,110,0.18) 0%, transparent 50%)',
    image: DEFAULT_MAP_IMAGE,
  };
  if (map.includes('nexterra')) return {
    gradient: '135deg, #7f1d1d 0%, #991b1b 25%, #b91c1c 50%, #9f1239 75%, #881337 100%',
    accent: '#fb7185',
    label: 'Nexterra',
    overlay: 'radial-gradient(circle at 50% 25%, rgba(251,113,133,0.12) 0%, transparent 55%), radial-gradient(circle at 20% 80%, rgba(185,28,28,0.18) 0%, transparent 50%)',
    image: '/maps/nexterra.jpg',
  };
  return {
    gradient: '135deg, #1e293b 0%, #334155 25%, #475569 50%, #1e293b 75%, #0f172a 100%',
    accent: '#f97316',
    label: mapName || 'Unknown',
    overlay: 'radial-gradient(circle at 50% 50%, rgba(249,115,22,0.08) 0%, transparent 60%)',
    image: DEFAULT_MAP_IMAGE,
  };
}

export function getMapImage(mapName?: string | null): string {
  const theme = getMapTheme(mapName ?? null);
  return theme.image || DEFAULT_MAP_IMAGE;
}

export function getCountdown(date?: string | Date | null): string {
  if (!date) return '—';
  const diff = new Date(date).getTime() - Date.now();
  if (diff <= 0) return 'Started';
  const d = Math.floor(diff / 86400000);
  const h = Math.floor((diff % 86400000) / 3600000);
  const m = Math.floor((diff % 3600000) / 60000);
  if (d > 0) return `${d}d ${h}h`;
  return `${h}h ${m}m`;
}

export function resolveAssetUrl(path: string | null | undefined): string | undefined {
  if (!path) return undefined;
  if (path.startsWith('http://') || path.startsWith('https://')) return path;
  const baseUrl = process.env.NEXT_PUBLIC_API_URL?.replace(/\/api$/, '');
  return `${baseUrl}${path.startsWith('/') ? '' : '/'}${path}`;
}

export function getStatusColor(status: string): string {
  const norm = (status || '').toUpperCase().replace(/\s+/g, '_');
  const colors: Record<string, string> = {
    REGISTRATION: 'text-green-400 bg-green-400/10',
    REGISTRATION_CLOSED: 'text-zinc-400 bg-zinc-400/10',
    SLOTS_FULL: 'text-amber-400 bg-amber-400/10',
    ACTIVE: 'text-fire-400 bg-fire-400/10',
    LIVE: 'text-fire-400 bg-fire-400/10',
    PLAYING: 'text-amber-300 bg-amber-400/10',
    ENDED: 'text-blue-400 bg-blue-400/10',
    COMPLETED: 'text-blue-400 bg-blue-400/10',
    CANCELLED: 'text-red-400 bg-red-400/10',
    DRAFT: 'text-zinc-400 bg-zinc-400/10',
    PENDING_PAYOUT: 'text-yellow-400 bg-yellow-400/10',
    PAID: 'text-purple-400 bg-purple-400/10',
  };
  return colors[norm] || colors[status] || 'text-zinc-400 bg-zinc-400/10';
}

/** Grace window after startTime during which a started tournament is still 'Playing' (1 hour) */
export const TOURNAMENT_PLAY_GRACE_MS = 60 * 60 * 1000;

/**
 * Display status derived from DB status + start time + end time + participants capacity:
 * - COMPLETED, PAID, or >1h past startTime, or past endTime → 'Ended'
 * - Active match within 1h after startTime → 'Playing'
 * - ACTIVE before startTime → 'Live'
 * - Past registrationEnd but before startTime → 'Registration Closed'
 * - Capacity full (entryCount >= maxParticipants) and still in registration phase → 'Slots Full'
 */
export function getEffectiveStatus(t?: {
  status?: string;
  startTime?: string | Date | null;
  endTime?: string | Date | null;
  registrationEnd?: string | Date | null;
  maxParticipants?: number;
  _count?: { entries: number };
} | null): string {
  if (!t || !t.status) return 'Unknown';
  if (t.status === 'COMPLETED' || t.status === 'PAID') return 'Ended';
  if (t.status === 'CANCELLED') return 'Cancelled';
  if (t.status === 'PENDING_PAYOUT') return 'Awaiting Payout';

  const now = Date.now();

  // Explicit endTime passed
  if (t.endTime && new Date(t.endTime).getTime() <= now) {
    return 'Ended';
  }

  if (t.startTime) {
    const start = new Date(t.startTime).getTime();
    // 1h past startTime -> tournament is finished / Ended
    if (now >= start + TOURNAMENT_PLAY_GRACE_MS) return 'Ended';
    // Between startTime and startTime + 1h -> match is live Playing
    if (now >= start) return 'Playing';
    // Before startTime, if DB status is ACTIVE
    if (t.status === 'ACTIVE') return 'Live';
  }

  // If registration window ended but tournament hasn't started yet
  if (t.registrationEnd && new Date(t.registrationEnd).getTime() <= now && t.status === 'REGISTRATION') {
    return 'Registration Closed';
  }

  // If participant slots are full during registration phase
  if (
    t.status === 'REGISTRATION' &&
    t.maxParticipants &&
    t._count &&
    t._count.entries >= t.maxParticipants
  ) {
    return 'Slots Full';
  }

  return t.status;
}

export function isTournamentEnded(t?: {
  status?: string;
  startTime?: string | Date | null;
  endTime?: string | Date | null;
} | null): boolean {
  if (!t) return false;
  return getEffectiveStatus(t) === 'Ended';
}

export const killCounterApi = {
  searchTournaments: async (search?: string) => {
    const res = await api.get<ApiResponse<Tournament[]>>('/admin/kill-counter/tournaments', {
      params: { search },
    });
    return res.data;
  },
  getTournamentRoster: async (id: string) => {
    const res = await api.get<ApiResponse<{
      tournament: Tournament;
      entries: any[];
      candidates: any[];
      isTeamTournament: boolean;
      finalKillList?: any;
    }>>(`/admin/kill-counter/tournaments/${id}`);
    return res.data;
  },
  uploadVideo: async (
    tournamentId: string,
    file: File,
    cropRegion?: CropRegion,
    onUploadProgress?: (percent: number) => void
  ) => {
    const formData = new FormData();
    formData.append('tournamentId', tournamentId);
    formData.append('video', file);
    if (cropRegion) {
      formData.append('cropRegion', JSON.stringify(cropRegion));
    }

    const res = await api.post<ApiResponse<{
      jobId: string;
      tournamentId: string;
      fileName: string;
      fileSize: number;
    }>>('/admin/kill-counter/upload-video', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      onUploadProgress: (progressEvent) => {
        if (progressEvent.total && onUploadProgress) {
          const percent = Math.round((progressEvent.loaded * 100) / progressEvent.total);
          onUploadProgress(percent);
        }
      },
    });
    return res.data;
  },
  startAnalysis: async (jobId: string, cropRegion?: CropRegion) => {
    const res = await api.post<ApiResponse<{
      jobId: string;
      status: string;
      progress: any;
    }>>(`/admin/kill-counter/jobs/${jobId}/start`, {
      cropRegion,
    });
    return res.data;
  },
  getJobStatus: async (jobId: string) => {
    const res = await api.get<ApiResponse<{
      id: string;
      tournamentId: string;
      status: 'ready' | 'processing' | 'completed' | 'failed';
      progress: {
        currentBatch: number;
        totalBatches: number;
        percent: number;
        statusText: string;
      };
      matchedKills: Record<string, {
        player: any;
        kills: number;
        detections: Array<{ eliminated: string; timestamp: number; confidence: string; score: number }>;
      }>;
      unmatchedDetections: Array<{
        id: string;
        eliminator: string;
        eliminated: string;
        timestamp: number;
        bestCandidate?: any;
        score: number;
      }>;
      totalDetectionsCount: number;
      error?: string | null;
      startedAt?: number;
      completedAt?: number;
    }>>(`/admin/kill-counter/jobs/${jobId}/status`);
    return res.data;
  },
  getScreenshotData: async (id: string) => {
    const res = await api.get<ApiResponse<{
      tournament: any;
      submission?: any;
      screenshots?: Array<{ storageKey: string; signedUrl: string }>;
      candidates: any[];
      teams?: any[];
      isTeamTournament?: boolean;
      existingScreenshots?: Array<{ key: string; url: string }>;
      pendingSubmission?: any;
      finalKillList?: any;
    }>>(`/admin/kill-counter/tournaments/${id}/screenshot-data`);
    return res.data;
  },
  scanScreenshots: async (formData: FormData) => {
    const res = await api.post<ApiResponse<{
      detectedRows?: any[];
      matchedPlayers?: any[];
      missingPlayers?: any[];
      tokenUsage?: any;
      matchedRows?: any[];
      rawDetections?: any[];
      usage?: any;
    }>>('/admin/kill-counter/scan-screenshots', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: 120000,
    });
    return res.data;
  },
  distributePerKill: async (payload: {
    tournamentId: string;
    confirmedWinnerUid: string;
    kills: Array<{ playerId: string; kills: number }>;
  }) => {
    const res = await api.post<ApiResponse<{
      totalKills: number;
      totalPrize: number;
      hostCommission: number;
      platformCommission: number;
      winner: string;
    }>>('/admin/kill-counter/distribute-per-kill', payload);
    return res.data;
  },
  finalizeKills: async (tournamentId: string, finalKills: any[], unmatchedCount?: number) => {
    const res = await api.post<ApiResponse<{
      tournament: Tournament;
      finalKillRecord: any;
    }>>(`/admin/kill-counter/tournaments/${tournamentId}/finalize`, {
      finalKills,
      unmatchedCount,
    });
    return res.data;
  },
};

export interface TestAiDetectedKill {
  killer: string;
  victim: string;
  weapon: string;
  timestamp: number;
  formattedTime: string;
  eliminator?: string;
  eliminated?: string;
}

export interface TestAiFeedResponse {
  success: boolean;
  message: string;
  totalKillsFound: number;
  kills: TestAiDetectedKill[];
  cropDetails?: {
    applied: boolean;
    sourceWidth: number;
    sourceHeight: number;
    pixelLeft: number;
    pixelTop: number;
    pixelWidth: number;
    pixelHeight: number;
    areaPercent: number;
  } | null;
  data?: {
    totalKillsFound: number;
    kills: TestAiDetectedKill[];
    cropDetails?: {
      applied: boolean;
      sourceWidth: number;
      sourceHeight: number;
      pixelLeft: number;
      pixelTop: number;
      pixelWidth: number;
      pixelHeight: number;
      areaPercent: number;
    } | null;
    videoDetails?: {
      fileName: string;
      fileSize: number;
      framesAnalyzed: number;
      batchesProcessed: number;
      durationSeconds: number;
    };
  };
}

export const testAiCounterApi = {
  testFeed: async (
    file: File,
    cropRegion?: CropRegion,
    onUploadProgress?: (percent: number) => void
  ): Promise<TestAiFeedResponse> => {
    const formData = new FormData();
    formData.append('video', file);
    if (cropRegion) {
      formData.append('cropRegion', JSON.stringify(cropRegion));
    }

    const res = await api.post<TestAiFeedResponse>('/admin/test-ai-feed', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: 180000, // 3-minute timeout for frame extraction and Gemini inference
      onUploadProgress: (progressEvent) => {
        if (progressEvent.total && onUploadProgress) {
          const percent = Math.round((progressEvent.loaded * 100) / progressEvent.total);
          onUploadProgress(percent);
        }
      },
    });
    return res.data;
  },
};

