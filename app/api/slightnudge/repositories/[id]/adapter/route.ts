import { NextResponse } from 'next/server';
import { repositorySourceAdapter } from '@/lib/slightnudge/project-source-adapter';
import { validateMutatingRequest } from '@/lib/slightnudge/auth';

function authorizeLocalRequest(request: Request) {
  if (process.env.NODE_ENV === 'production') return NextResponse.json({ error: 'Local source adapters require the desktop development app.' }, { status: 501 });
  const auth = validateMutatingRequest(request);
  if (!auth.valid) return auth.response;
  return null;
}

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const adapter = await repositorySourceAdapter(id);
    return NextResponse.json(await adapter?.status(id) ?? { enabled: false, needsUpdate: false });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Could not read adapter status.' }, { status: 404 });
  }
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const denied = authorizeLocalRequest(request);
  if (denied) return denied;
  try {
    const { id } = await context.params;
    const adapter = await repositorySourceAdapter(id);
    if (!adapter) throw new Error('Visual source mapping requires Next.js or a Vite app with React and Tailwind CSS.');
    const result = await adapter.install(id);
    if (result.alreadyInstalled) await adapter.sync(id).catch(() => undefined);
    return NextResponse.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Could not enable the source adapter.';
    return NextResponse.json({ error: message }, { status: 422 });
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const denied = authorizeLocalRequest(request);
  if (denied) return denied;
  try {
    const { id } = await context.params;
    const adapter = await repositorySourceAdapter(id);
    return NextResponse.json(await adapter?.remove(id) ?? { success: true, removed: false, restartRequired: false });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Could not remove the source adapter.';
    return NextResponse.json({ error: message }, { status: 409 });
  }
}
