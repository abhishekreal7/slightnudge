import { type NextFetchEvent, type NextRequest, NextResponse } from 'next/server';

export function proxy(request: NextRequest, _event?: NextFetchEvent) {
  if (request.nextUrl.pathname.startsWith('/api/slightnudge/')) {
    if (process.env.NODE_ENV === 'production') return NextResponse.json({ error: 'Source editing requires the local development companion.' }, { status: 501 });
    return NextResponse.next();
  }
  return NextResponse.next();
}

export const config = { matcher: ['/api/slightnudge/:path*'] };
