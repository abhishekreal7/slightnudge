import { createClient, type User } from '@supabase/supabase-js';
import { cookies } from 'next/headers';
import { getSupabaseAdmin } from '@/lib/db/client';
import { billingState } from './billing';
import type { CliIdentity } from './cli-token';

export const SUPABASE_SESSION_COOKIE = 'sn_supabase_session';
export const SUPABASE_SESSION_COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: 'lax' as const,
  secure: process.env.NODE_ENV === 'production',
  path: '/',
  maxAge: 60 * 60 * 24 * 30,
};

function anonCredentials() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey || url.includes('your-project')) return null;
  return { url, anonKey };
}

export function supabaseAccountIsConfigured() {
  return Boolean(getSupabaseAdmin() && anonCredentials());
}

export function toSupabaseAccount(user: User | null | undefined): CliIdentity | undefined {
  if (!user || !user.email || !user.email_confirmed_at) return undefined;
  const bannedUntil = user.banned_until ? Date.parse(user.banned_until) : NaN;
  if (Number.isFinite(bannedUntil) && bannedUntil > Date.now()) return undefined;
  return { userId: user.id, email: user.email, ...billingState(user.app_metadata ?? {}) };
}

export async function readSupabaseAccount(userId: string): Promise<CliIdentity | undefined> {
  const admin = getSupabaseAdmin();
  if (!admin) throw new Error('Supabase admin client is not configured.');
  const { data, error } = await admin.auth.admin.getUserById(userId);
  if (error) throw error;
  return toSupabaseAccount(data.user);
}

export function parseSessionCookieValue(raw?: string): { accessToken: string; refreshToken?: string } | null {
  if (!raw || raw.length > 16384) return null;
  try {
    const parsed = JSON.parse(raw) as { access_token?: unknown; refresh_token?: unknown };
    if (typeof parsed?.access_token === 'string' && parsed.access_token.length > 0) {
      return {
        accessToken: parsed.access_token,
        refreshToken: typeof parsed.refresh_token === 'string' && parsed.refresh_token.length > 0 ? parsed.refresh_token : undefined,
      };
    }
  } catch {
    return null;
  }
  return null;
}

export type AuthenticatedSessionResult =
  | { state: 'unauthenticated' }
  | { state: 'unverified'; email?: string }
  | { state: 'authenticated'; account: CliIdentity };

async function resolveSessionUser(
  accessToken: string,
  refreshToken?: string,
): Promise<{ user: User | null; refreshedSession?: { access_token: string; refresh_token: string } }> {
  const admin = getSupabaseAdmin();
  if (!admin) return { user: null };
  const { data, error } = await admin.auth.getUser(accessToken);
  if (!error && data.user) return { user: data.user };

  const anon = anonCredentials();
  if (!refreshToken || !anon) return { user: null };
  const client = createClient(anon.url, anon.anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const refreshed = await client.auth.refreshSession({ refresh_token: refreshToken });
  if (refreshed.error || !refreshed.data.user) return { user: null };
  const session = refreshed.data.session;
  return {
    user: refreshed.data.user,
    refreshedSession: session?.access_token && session?.refresh_token
      ? { access_token: session.access_token, refresh_token: session.refresh_token }
      : undefined,
  };
}

export async function inspectAuthenticatedSupabaseSession(): Promise<AuthenticatedSessionResult> {
  if (!supabaseAccountIsConfigured()) return { state: 'unauthenticated' };
  const cookieStore = await cookies();
  const parsed = parseSessionCookieValue(cookieStore.get(SUPABASE_SESSION_COOKIE)?.value);
  if (!parsed) return { state: 'unauthenticated' };
  const { user, refreshedSession } = await resolveSessionUser(parsed.accessToken, parsed.refreshToken);
  if (!user) return { state: 'unauthenticated' };
  if (refreshedSession) {
    try {
      cookieStore.set(SUPABASE_SESSION_COOKIE, JSON.stringify(refreshedSession), SUPABASE_SESSION_COOKIE_OPTIONS);
    } catch {
      // Server Components cannot mutate response cookies during render; Server Actions & Route Handlers persist the rotated token.
    }
  }
  const bannedUntil = user.banned_until ? Date.parse(user.banned_until) : NaN;
  if (Number.isFinite(bannedUntil) && bannedUntil > Date.now()) return { state: 'unauthenticated' };
  const account = toSupabaseAccount(user);
  if (!account) return { state: 'unverified', email: user.email };
  return { state: 'authenticated', account };
}

export async function readAuthenticatedSupabaseAccount(): Promise<CliIdentity | undefined> {
  const result = await inspectAuthenticatedSupabaseSession();
  return result.state === 'authenticated' ? result.account : undefined;
}

export function loginRedirectPath(returnPath: string) {
  const safePath = returnPath.startsWith('/') && !returnPath.startsWith('//') && !/[\\\u0000-\u0020\u007f]/.test(returnPath)
    ? returnPath
    : '/workspace';
  return `/login?next=${encodeURIComponent(safePath)}`;
}

export function supabaseUserNotFound(error: unknown) {
  return typeof error === 'object' && error !== null && (
    ('status' in error && error.status === 404) ||
    ('code' in error && error.code === 'user_not_found')
  );
}
