import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

const OWNER_EMAIL = (
  process.env.OWNER_EMAIL ||
  process.env.NEXT_PUBLIC_OWNER_EMAIL ||
  ''
).trim().toLowerCase();

const OWNER_PHONE = (
  process.env.OWNER_PHONE ||
  process.env.NEXT_PUBLIC_OWNER_PHONE ||
  ''
).replace(/[\s\-()]/g, '').replace(/^\+91/, '').replace(/^91(?=\d{10}$)/, '').replace(/^0(?=\d{10}$)/, '');

const ADMIN_ROLES = ['SUPER_ADMIN', 'ADMIN'];
const HOST_ACCESS_ROLES = ['HOST', 'SUPER_ADMIN', 'ADMIN'];

const MAIN_BROWSER_HOSTS = new Set(['neobattle.live', 'www.neobattle.live']);
const APP_SUBDOMAIN_HOSTS = new Set(['live.neobattle.app', 'app.neobattle.live']);
const CAPACITOR_APP_IDS = new Set(['live.neobattle.app', 'live.neobattle.twa']);

// Routes intentionally accessible to normal browser visitors on neobattle.live / www.neobattle.live
const BROWSER_ALLOWED_EXACT = new Set([
  '/',
  '/download',
  '/privacy',
  '/terms',
  '/contact',
  '/fair-play',
]);

const BROWSER_ALLOWED_PREFIXES = ['/admin', '/download/', '/downloads/', '/api/'];

function normalizeRole(role?: string | null): string {
  if (!role) return '';
  return String(role).trim().toUpperCase().replace(/[\s-]+/g, '_');
}

function normalizeEmail(email?: string | null): string {
  if (!email) return '';
  return String(email).trim().toLowerCase();
}

function normalizePhone(phone?: string | null): string {
  if (!phone) return '';
  return String(phone)
    .replace(/[\s\-()]/g, '')
    .replace(/^\+91/, '')
    .replace(/^91(?=\d{10}$)/, '')
    .replace(/^0(?=\d{10}$)/, '');
}

function getRequestHost(req: NextRequest): string {
  const raw = req.headers.get('x-forwarded-host') || req.headers.get('host') || req.nextUrl.hostname || '';
  return raw.split(',')[0].trim().split(':')[0].toLowerCase();
}

function isCapacitorAppRequest(req: NextRequest, host: string): boolean {
  if (APP_SUBDOMAIN_HOSTS.has(host)) return true;

  const customAppHeader = req.headers.get('x-neobattle-app');
  if (customAppHeader === '1' || customAppHeader === 'true') return true;

  const requestedWith = (req.headers.get('x-requested-with') || '').trim().toLowerCase();
  if (CAPACITOR_APP_IDS.has(requestedWith)) return true;

  const userAgent = req.headers.get('user-agent') || '';
  if (userAgent.includes('NeoBattleApp') || userAgent.includes('Capacitor')) return true;
  if (/android/i.test(userAgent) && /;\s*wv\)/i.test(userAgent)) return true;

  const referer = req.headers.get('referer') || '';
  if (
    referer.startsWith('android-app://live.neobattle.') ||
    referer.startsWith('capacitor://')
  ) {
    return true;
  }

  return false;
}

function isBrowserAllowedPath(pathname: string, req: NextRequest): boolean {
  if (BROWSER_ALLOWED_EXACT.has(pathname)) return true;
  if (BROWSER_ALLOWED_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(prefix))) {
    return true;
  }

  // Allow /arena to reach the client-side Capacitor / iOS standalone PWA guard
  // (normal browsers are immediately redirected to /?download=required by /arena page).
  if (pathname === '/arena' || pathname === '/arena/') {
    return true;
  }

  // Allow owner browser login ONLY when initiated from /admin (?from=admin)
  if (pathname === '/login' && req.nextUrl.searchParams.get('from') === 'admin') {
    return true;
  }

  return false;
}

function parseJwtPayload(token: string): { sub?: string; email?: string; phone?: string; role?: string; exp?: number } | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(base64.length + (4 - (base64.length % 4)) % 4, '=');
    const binary = atob(padded);
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    const decodedText = new TextDecoder().decode(bytes);
    return JSON.parse(decodedText);
  } catch {
    return null;
  }
}

async function verifyJwt(token: string, secret: string): Promise<{ sub?: string; email?: string; phone?: string; role?: string; exp?: number } | null> {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;

    const cleanSecret = secret.trim().replace(/^["']|["']$/g, '');
    const enc = new TextEncoder();
    const key = await crypto.subtle.importKey(
      'raw',
      enc.encode(cleanSecret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['verify']
    );

    const data = enc.encode(`${parts[0]}.${parts[1]}`);
    const sigStr = parts[2].replace(/-/g, '+').replace(/_/g, '/');
    const paddedSig = sigStr.padEnd(sigStr.length + (4 - (sigStr.length % 4)) % 4, '=');
    const sigBytes = Uint8Array.from(atob(paddedSig), (c) => c.charCodeAt(0));

    const isValid = await crypto.subtle.verify('HMAC', key, sigBytes, data);
    if (!isValid) return null;

    const payload = parseJwtPayload(token);
    if (!payload) return null;

    if (payload.exp && Date.now() >= payload.exp * 1000) {
      return null;
    }

    return payload;
  } catch {
    return null;
  }
}

function isOwner(role: string | null, email: string | null, phone?: string | null): boolean {
  const normRole = normalizeRole(role);
  const normEmail = normalizeEmail(email);
  const normPhone = normalizePhone(phone);
  return (
    normRole === 'SUPER_ADMIN' ||
    (Boolean(OWNER_EMAIL) && Boolean(normEmail) && normEmail === OWNER_EMAIL) ||
    (Boolean(OWNER_PHONE) && Boolean(normPhone) && normPhone === OWNER_PHONE)
  );
}

function isSuperAdmin(role: string | null, email: string | null, phone?: string | null): boolean {
  const normRole = normalizeRole(role);
  return ADMIN_ROLES.includes(normRole) || isOwner(role, email, phone);
}

function isHostOrSuper(role: string | null, email: string | null, phone?: string | null): boolean {
  const normRole = normalizeRole(role);
  return HOST_ACCESS_ROLES.includes(normRole) || isOwner(role, email, phone);
}

function extractToken(req: NextRequest): string | null {
  const candidateNames = ['accessToken', 'token', 'authToken', 'auth_token'];
  for (const name of candidateNames) {
    const cookieVal = req.cookies.get(name)?.value;
    if (cookieVal) {
      let cleaned = decodeURIComponent(cookieVal).trim();
      if (cleaned.startsWith('Bearer ')) {
        cleaned = cleaned.slice(7).trim();
      }
      if (cleaned.split('.').length === 3) {
        return cleaned;
      }
    }
  }

  const authHeader = req.headers.get('authorization');
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const cleaned = authHeader.slice(7).trim();
    if (cleaned.split('.').length === 3) {
      return cleaned;
    }
  }

  return null;
}

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const host = getRequestHost(req);
  const isMainDomain = MAIN_BROWSER_HOSTS.has(host);
  const isAppReq = isCapacitorAppRequest(req, host);

  // 1. Lock down main browser domain (neobattle.live / www.neobattle.live):
  //    normal browser visitors can only access the APK download landing page, legal/contact pages, and /admin.
  if (isMainDomain && !isAppReq && !isBrowserAllowedPath(pathname, req)) {
    return NextResponse.redirect(new URL('/', req.url));
  }

  // 2. Role protection for /admin and /host-dashboard
  const isAdminPath = pathname === '/admin' || pathname.startsWith('/admin/');
  const isHostPath = pathname === '/host-dashboard' || pathname.startsWith('/host-dashboard/');

  if (!isAdminPath && !isHostPath) {
    return NextResponse.next();
  }

  const token = extractToken(req);
  if (!token) {
    const loginUrl = new URL(isAdminPath ? '/login?from=admin' : '/login', req.url);
    return NextResponse.redirect(loginUrl);
  }

  const jwtSecret = (process.env.JWT_SECRET || process.env.NEXT_PUBLIC_JWT_SECRET || '').trim();
  let payload: { sub?: string; email?: string; phone?: string; role?: string; exp?: number } | null = null;

  if (jwtSecret) {
    payload = await verifyJwt(token, jwtSecret);
  }

  if (!payload) {
    const candidate = parseJwtPayload(token);
    if (candidate && (!candidate.exp || Date.now() < candidate.exp * 1000)) {
      payload = candidate;
    }
  }

  if (!payload) {
    const loginUrl = new URL(isAdminPath ? '/login?from=admin' : '/login', req.url);
    return NextResponse.redirect(loginUrl);
  }

  const role = payload.role || null;
  const email = payload.email || null;
  const phone = payload.phone || null;

  if (isAdminPath) {
    if (!isSuperAdmin(role, email, phone)) {
      return NextResponse.redirect(new URL(isMainDomain && !isAppReq ? '/' : '/dashboard', req.url));
    }
    return NextResponse.next();
  }

  if (isHostPath) {
    if (!isHostOrSuper(role, email, phone)) {
      return NextResponse.redirect(new URL('/dashboard', req.url));
    }
    return NextResponse.next();
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    '/((?!api/|_next/static|_next/image|favicon\\.ico|robots\\.txt|sitemap\\.xml|manifest\\.webmanifest|sw\\.js|\\.well-known/|downloads/|.*\\.(?:png|jpg|jpeg|gif|svg|webp|ico|apk|json|txt|xml|woff2?|ttf|eot|css|js|map)$).*)',
  ],
};
