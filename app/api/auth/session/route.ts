import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/db/client';
import {
  SUPABASE_SESSION_COOKIE,
  SUPABASE_SESSION_COOKIE_OPTIONS,
} from '@/lib/slightnudge/supabase-account';

export async function POST(request: Request) {
  const admin = getSupabaseAdmin();
  if (!admin) {
    return NextResponse.json({ error: 'Account sign-in is not configured.' }, { status: 503 });
  }
  const token = request.headers.get('authorization')?.match(/^Bearer\s+(\S+)$/i)?.[1];
  if (!token) {
    return NextResponse.json({ error: 'Sign in to continue.' }, { status: 401 });
  }

  let refreshToken: string | undefined;
  try {
    const body = (await request.json()) as { refresh_token?: unknown } | null;
    if (typeof body?.refresh_token === 'string' && body.refresh_token.length > 0 && body.refresh_token.length <= 4096) {
      refreshToken = body.refresh_token;
    }
  } catch {
    // Request body is optional.
  }

  try {
    const { data, error } = await admin.auth.getUser(token);
    if (error || !data.user) {
      return NextResponse.json({ error: 'Your session has expired. Sign in again.' }, { status: 401 });
    }
    const response = NextResponse.json(
      { ok: true, userId: data.user.id },
      { headers: { 'Cache-Control': 'no-store' } }
    );
    response.cookies.set(
      SUPABASE_SESSION_COOKIE,
      JSON.stringify(refreshToken ? { access_token: token, refresh_token: refreshToken } : { access_token: token }),
      SUPABASE_SESSION_COOKIE_OPTIONS
    );
    return response;
  } catch {
    return NextResponse.json({ error: 'Could not verify your session. Try again.' }, { status: 503 });
  }
}

export async function DELETE() {
  const response = NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
  response.cookies.set(SUPABASE_SESSION_COOKIE, '', { ...SUPABASE_SESSION_COOKIE_OPTIONS, maxAge: 0 });
  return response;
}
