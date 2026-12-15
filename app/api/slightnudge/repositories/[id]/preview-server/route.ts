import { NextResponse } from 'next/server';
import { validateMutatingRequest } from '@/lib/slightnudge/auth';
import {
  getLocalPreviewServerStatus,
  startLocalPreviewServer,
  stopLocalPreviewServer,
} from '@/lib/slightnudge/local-preview-server';

function localOnlyGuard() {
  if (process.env.NODE_ENV === 'production') {
    return NextResponse.json(
      { error: 'Managed local preview servers require the desktop development app.' },
      { status: 501 }
    );
  }
  return null;
}

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const blocked = localOnlyGuard();
  if (blocked) return blocked;
  const origin = request.headers.get('origin');
  try {
    if (origin && new URL(origin).origin !== new URL(request.url).origin) {
      return NextResponse.json({ error: 'Preview server status is available only from this local SlightNudge workspace.' }, { status: 403 });
    }
    const { id } = await context.params;
    return NextResponse.json(await getLocalPreviewServerStatus(id));
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Could not read preview server status.' },
      { status: 404 }
    );
  }
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const blocked = localOnlyGuard();
  if (blocked) return blocked;
  const auth = validateMutatingRequest(request);
  if (!auth.valid) return auth.response;

  try {
    const contentLength = Number(request.headers.get('content-length') || 0);
    if (contentLength > 4096) {
      return NextResponse.json({ error: 'The preview server request is too large.' }, { status: 413 });
    }
    const { id } = await context.params;
    let requestedUrl: string | undefined;
    const raw = await request.text();
    if (raw.trim()) {
      const body = JSON.parse(raw);
      if (!body || typeof body !== 'object' || Array.isArray(body)) {
        return NextResponse.json({ error: 'Invalid preview server configuration.' }, { status: 400 });
      }
      if (typeof body.url === 'string' && body.url.trim()) {
        requestedUrl = body.url.trim();
      }
    }
    const status = await startLocalPreviewServer(id, requestedUrl);
    return NextResponse.json(status, { status: status.state === 'running' ? 200 : 202 });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Could not start the local preview server.' },
      { status: 422 }
    );
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const blocked = localOnlyGuard();
  if (blocked) return blocked;
  const auth = validateMutatingRequest(request);
  if (!auth.valid) return auth.response;

  try {
    const { id } = await context.params;
    return NextResponse.json(await stopLocalPreviewServer(id));
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Could not stop the local preview server.' },
      { status: 409 }
    );
  }
}
