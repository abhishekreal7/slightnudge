import { type NextRequest, NextResponse } from 'next/server';
import { isRequestHostAllowed, timingSafeEqualStrings } from '@/lib/slightnudge/auth';
import { connectLocalSession } from '@/lib/slightnudge/auth-store';
import { localAccountPath, loginStateCookie, loginStateOptions } from '@/lib/slightnudge/cli-callback';

export async function GET(request: NextRequest) {
  if (process.env.NODE_ENV === 'production' || !isRequestHostAllowed(request.headers)) {
    return new NextResponse('Access denied.', { status: 403 });
  }
  const state = request.cookies.get(loginStateCookie)?.value;
  const params = request.nextUrl.searchParams;
  const account = new URL(localAccountPath, 'http://' + request.headers.get('host'));
  if (!state || !timingSafeEqualStrings(params.get('state'), state) || params.getAll('token').length !== 1) {
    account.searchParams.set('error', 'connection');
  } else {
    try {
      if (!await connectLocalSession(params.get('token')!)) account.searchParams.set('error', 'connection');
    } catch {
      account.searchParams.set('error', 'unavailable');
    }
  }
  const response = NextResponse.redirect(account, { status: 303, headers: { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } });
  response.cookies.set(loginStateCookie, '', { ...loginStateOptions, maxAge: 0 });
  return response;
}
