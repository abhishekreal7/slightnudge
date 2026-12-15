import { NextResponse } from 'next/server';
import { listLocalRepositories, loopbackCandidates, validateLocalPreviewUrl } from '@/lib/slightnudge/repository-store';
import { validateMutatingRequest } from '@/lib/slightnudge/auth';
import { syncRepositorySourceAdapter } from '@/lib/slightnudge/project-source-adapter';

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  if (process.env.NODE_ENV === 'production') {
    return NextResponse.json({ error: 'Local preview connections require the desktop development app.' }, { status: 501 });
  }
  const auth = validateMutatingRequest(request);
  if (!auth.valid) return auth.response;

  let targetHost = '127.0.0.1:3001';
  try {
    const contentLength = Number(request.headers.get('content-length') || 0);
    if (contentLength > 4096) return NextResponse.json({ error: 'The preview request is too large.' }, { status: 413 });

    const { id } = await context.params;
    const repository = (await listLocalRepositories()).find((item) => item.id === id);
    if (!repository) return NextResponse.json({ error: 'Repository not found.' }, { status: 404 });

    const body = await request.json();
    if (!body || typeof body !== 'object' || Array.isArray(body) || typeof body.url !== 'string' || body.url.length > 2048) {
      return NextResponse.json({ error: 'Enter your local preview URL.' }, { status: 400 });
    }
    const url = validateLocalPreviewUrl(body.url);
    targetHost = url.host;
    const parentUrl = new URL(request.url);
    const parentOrigin = parentUrl.origin;
    const effectivePort = (target: URL) => target.port || (target.protocol === 'https:' ? '443' : '80');
    const isLoopback = (hostname: string) => ['localhost', '127.0.0.1', '[::1]', '::1'].includes(hostname.toLowerCase());
    if (url.origin === parentOrigin || (isLoopback(url.hostname) && isLoopback(parentUrl.hostname) && effectivePort(url) === effectivePort(parentUrl))) {
      return NextResponse.json({ error: 'Use a port different from SlightNudge, such as http://127.0.0.1:3001.' }, { status: 422 });
    }
    await syncRepositorySourceAdapter(id);
    const deadline = Date.now() + 15_000;
    let resolvedUrl = url;
    let response: Response | undefined;
    let lastFetchError: unknown;
    for (const candidate of loopbackCandidates(url)) {
      const remaining = deadline - Date.now();
      if (remaining < 500) break;
      try {
        response = await fetch(candidate, {
          cache: 'no-store',
          redirect: 'manual',
          headers: { accept: 'text/html' },
          // Development servers may compile this route again after recovery.
          // Keep the check bounded without rejecting an ordinary cold rebuild.
          signal: AbortSignal.timeout(remaining),
        });
        resolvedUrl = candidate;
        break;
      } catch (err) {
        if (err instanceof TypeError && err.message.toLowerCase().includes('fetch')) {
          lastFetchError = err;
          continue;
        }
        throw err;
      }
    }
    if (!response) throw lastFetchError || new TypeError('fetch failed');
    const contentType = response.headers.get('content-type') || '';
    const frameOptions = response.headers.get('x-frame-options')?.trim().toLowerCase();
    const csp = response.headers.get('content-security-policy') || '';
    const frameAncestors = csp.match(/(?:^|;)\s*frame-ancestors\s+([^;]+)/i)?.[1]?.trim().split(/\s+/) || [];
    await response.body?.cancel().catch(() => undefined);

    if (response.status >= 300 && response.status < 400) {
      return NextResponse.json({ error: 'The preview server redirected. Enter its final local URL.' }, { status: 422 });
    }
    if (!response.ok || !contentType.toLowerCase().includes('text/html')) {
      return NextResponse.json({ error: `The local server responded with ${response.status}. Open the app page in your browser first.` }, { status: 422 });
    }
    if (frameOptions === 'deny' || (frameOptions === 'sameorigin' && parentOrigin !== resolvedUrl.origin)) {
      return NextResponse.json({ error: 'This app blocks embedded previews. Allow the SlightNudge local origin in its frame policy, then reconnect.' }, { status: 422 });
    }
    const frameAllowed = frameAncestors.length === 0 || frameAncestors.includes('*') || frameAncestors.some((source) =>
      (source === "'self'" && parentOrigin === resolvedUrl.origin) || source.replace(/^'|'$/g, '') === parentOrigin,
    );
    if (!frameAllowed) {
      return NextResponse.json({ error: 'This app’s Content Security Policy blocks embedded previews. Allow the SlightNudge local origin, then reconnect.' }, { status: 422 });
    }
    return NextResponse.json({ success: true, url: resolvedUrl.toString(), status: response.status });
  } catch (error) {
    if (error instanceof Error && error.name === 'TimeoutError') {
      return NextResponse.json({ error: 'The local preview is still starting or compiling. Wait for its dev server to finish, then reconnect.' }, { status: 504 });
    }
    if (error instanceof TypeError && error.message.toLowerCase().includes('fetch')) {
      return NextResponse.json({ error: `Could not reach the preview server. Start it on ${targetHost} and try again.` }, { status: 502 });
    }
    const message = error instanceof Error ? error.message : 'Could not connect to that preview server.';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
