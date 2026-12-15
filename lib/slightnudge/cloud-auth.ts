import { NextResponse } from 'next/server';
import { isPaidEditorPlan, type BillingState } from './billing';
import { verifyCliToken, type CliIdentity } from './cli-token';
import { corsHeaders } from './cors';
import { readSupabaseAccount, supabaseUserNotFound } from './supabase-account';

export const MAX_CLOUD_SOURCE_BYTES = 512 * 1024;
const ALLOWED_SOURCE_EXT = /\.(?:tsx|jsx|ts|js)$/i;

export interface CloudAccountContext {
  identity: CliIdentity;
  account: BillingState & { email: string };
}

export function normalizeLogicalSourcePath(input: unknown): string {
  if (typeof input !== 'string') {
    throw new Error('A logical source path is required.');
  }
  const normalized = input.trim().replace(/\\/g, '/').replace(/^\.\//, '');
  if (
    !normalized ||
    normalized.length > 512 ||
    normalized.startsWith('/') ||
    /^[A-Za-z]:/.test(normalized) ||
    normalized.split('/').some((segment) => !segment || segment === '.' || segment === '..') ||
    !ALLOWED_SOURCE_EXT.test(normalized)
  ) {
    throw new Error('Provide a valid relative JSX/TSX source path.');
  }
  return normalized;
}

export function validateSourceTextInput(input: unknown): string {
  if (typeof input !== 'string') {
    throw new Error('Source text must be provided as a string.');
  }
  if (Buffer.byteLength(input, 'utf8') > MAX_CLOUD_SOURCE_BYTES) {
    throw new Error('Source file exceeds the 512 KB cloud transform limit.');
  }
  return input;
}

export async function requireCloudAccount(
  request: Request,
  options: { requirePaidPlan?: boolean } = {}
): Promise<
  | { valid: true; context: CloudAccountContext }
  | { valid: false; response: NextResponse }
> {
  const headers = { ...corsHeaders(request), 'Cache-Control': 'no-store' };
  const deny = (status: number, code: string, error: string) => ({
    valid: false as const,
    response: NextResponse.json({ success: false, code, error }, { status, headers }),
  });

  const token = request.headers.get('authorization')?.match(/^Bearer ([^\s]+)$/i)?.[1];
  if (!token) {
    return deny(401, 'EDITOR_SIGN_IN_REQUIRED', 'Sign in with your SlightNudge account before editing.');
  }

  let identity: CliIdentity | undefined;
  try {
    identity = verifyCliToken(token);
  } catch {
    return deny(503, 'EDITOR_BILLING_UNAVAILABLE', 'Cloud token signing is unavailable.');
  }
  if (!identity) {
    return deny(401, 'EDITOR_SIGN_IN_REQUIRED', 'Your SlightNudge session is invalid or expired. Sign in again.');
  }

  try {
    const account = await readSupabaseAccount(identity.userId);
    if (!account) {
      return deny(401, 'EDITOR_SIGN_IN_REQUIRED', 'Account not found. Sign in again.');
    }
    if (options.requirePaidPlan && (!isPaidEditorPlan(account.plan) || account.status !== 'active')) {
      return deny(402, 'EDITOR_PLAN_REQUIRED', 'Cloud source transforms require an active Monthly or Lifetime plan.');
    }
    return {
      valid: true,
      context: {
        identity,
        account: { email: account.email, plan: account.plan, status: account.status },
      },
    };
  } catch (error) {
    if (supabaseUserNotFound(error)) {
      return deny(401, 'EDITOR_SIGN_IN_REQUIRED', 'Account not found. Sign in again.');
    }
    return deny(503, 'EDITOR_BILLING_UNAVAILABLE', 'Could not verify your plan. Retry in a moment.');
  }
}
