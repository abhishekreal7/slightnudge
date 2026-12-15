import { randomBytes } from 'node:crypto';
import { NextResponse } from 'next/server';
import { isRequestHostAllowed } from '@/lib/slightnudge/auth';
import { clearLocalSession } from '@/lib/slightnudge/auth-store';
import { slightNudgeOrigin } from '@/lib/slightnudge/billing';
import { localAccountPath, localSessionPath, loginStateCookie, loginStateOptions } from '@/lib/slightnudge/cli-callback';

export async function POST(request: Request) {
  const host = request.headers.get('host');
  const origin = 'http://' + host;
  if (process.env.NODE_ENV === 'production' || !isRequestHostAllowed(request.headers) || request.headers.get('origin') !== origin) {
    return new NextResponse('Access denied.', { status: 403 });
  }

  const action = (await request.formData().catch(() => null))?.get('operation');
  const headers = { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' };
  if (action === 'logout') {
    clearLocalSession();
    const response = NextResponse.redirect(new URL(localAccountPath, origin), { status: 303, headers });
    response.cookies.set(loginStateCookie, '', { ...loginStateOptions, maxAge: 0 });
    return response;
  }
  if (action !== 'login') return new NextResponse('Invalid operation.', { status: 400, headers });

  const state = randomBytes(32).toString('base64url');
  const callback = new URL(localSessionPath + '/callback', origin);
  callback.searchParams.set('state', state);
  const signIn = new URL('/auth/cli', slightNudgeOrigin);
  signIn.searchParams.set('callback', callback.href);
  const response = NextResponse.redirect(signIn, { status: 303, headers });
  response.cookies.set(loginStateCookie, state, loginStateOptions);
  return response;
}
