import { NextResponse } from 'next/server';
import { readSupabaseAccount, supabaseUserNotFound } from '@/lib/slightnudge/supabase-account';
import { verifyCliToken } from '@/lib/slightnudge/cli-token';

export async function GET(request: Request) {
  const headers = { 'Cache-Control': 'no-store' };
  const token = request.headers.get('authorization')?.match(/^Bearer ([^\s]+)$/i)?.[1];
  const invalid = () => NextResponse.json({ valid: false }, { status: 401, headers });
  if (!token) return invalid();
  try {
    const identity = verifyCliToken(token);
    if (!identity) return invalid();
    const account = await readSupabaseAccount(identity.userId);
    if (!account) return invalid();
    const { email, plan, status } = account;
    return NextResponse.json({ valid: true, email, plan, status }, { headers });
  } catch (error) {
    if (supabaseUserNotFound(error)) return invalid();
    return NextResponse.json({ valid: false, error: 'Account verification is unavailable.' }, { status: 503, headers });
  }
}
