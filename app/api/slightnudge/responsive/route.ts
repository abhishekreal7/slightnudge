import { NextResponse } from 'next/server';
import { validateMutatingRequest } from '@/lib/slightnudge/auth';
import { resolveCloneRoot, resolveWorkspaceSourcePath, resolveRepositorySourcePath } from '@/lib/slightnudge/repository-store';
import { findInstalledPackage, findProjectRoot, getProjectResponsiveScopes } from '@/lib/slightnudge/tailwind-verifier';

export async function POST(request: Request) {
  const auth = validateMutatingRequest(request); if (!auth.valid) return auth.response;
  try {
    const body = await request.json();
    if (typeof body.filePath !== 'string') return NextResponse.json({ error: 'Choose a project source file.' }, { status: 400 });
    const imported = typeof body.repositoryId === 'string' ? await resolveRepositorySourcePath(body.repositoryId, body.filePath) : undefined;
    const projectRoot = imported?.repositoryRoot ?? findProjectRoot(resolveWorkspaceSourcePath(body.filePath));
    const cloneRoot = imported && await resolveCloneRoot(body.repositoryId);
    if (!findInstalledPackage('tailwindcss', projectRoot, cloneRoot)) {
      return NextResponse.json({ breakpoints: [], tailwindInstalled: false });
    }
    return NextResponse.json({ breakpoints: await getProjectResponsiveScopes(projectRoot), tailwindInstalled: true });
  } catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : 'Could not read project breakpoints.' }, { status: 422 }); }
}
