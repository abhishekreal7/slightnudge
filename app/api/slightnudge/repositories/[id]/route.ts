import { execFile } from 'node:child_process';
import path from 'node:path';
import { promisify } from 'node:util';
import { NextResponse } from 'next/server';
import { listLocalRepositories, resolveCloneRoot, resolveRepositoryRoot, setRepositoryAppRoot, type LocalRepository } from '@/lib/slightnudge/repository-store';
import { projectSourceAdapter } from '@/lib/slightnudge/project-source-adapter';
import { inspectProjectCompatibility } from '@/lib/slightnudge/project-compatibility';
import { discoverWorkspaceApps } from '@/lib/slightnudge/workspace-apps';
import { validateMutatingRequest } from '@/lib/slightnudge/auth';

const execFileAsync = promisify(execFile);

async function buildRepositoryPayload(id: string, repository: LocalRepository) {
  const [root, cloneRoot] = await Promise.all([resolveRepositoryRoot(id), resolveCloneRoot(id)]);
  const { stdout } = await execFileAsync('git', ['ls-files'], { cwd: root, timeout: 10_000, maxBuffer: 1024 * 1024, windowsHide: true });
  const rawFiles = stdout.split(/\r?\n/).filter(Boolean);
  const files = rawFiles.filter((file) => /\.(?:tsx?|jsx?|astro|vue|svelte|html?|ejs|hbs|njk|php|css|scss|mdx?)$/i.test(file) && !/(^|\/)(node_modules|\.next|dist)\//.test(file)).slice(0, 1200);
  const [compatibility, workspaceApps] = await Promise.all([
    inspectProjectCompatibility(root, rawFiles),
    discoverWorkspaceApps(cloneRoot),
  ]);
  const { framework } = compatibility;
  const appPath = path.relative(cloneRoot, root).split(path.sep).join('/');
  const adapter = await projectSourceAdapter(compatibility)?.status(id) ?? { enabled: false, needsUpdate: false };
  return {
    repository: { id: repository.id, name: repository.name, owner: repository.owner, url: repository.url, defaultBranch: repository.defaultBranch, importedAt: repository.importedAt },
    appPath,
    workspaceApps,
    files,
    framework,
    compatibility,
    sourceAdapterEnabled: adapter.enabled,
    sourceAdapterNeedsUpdate: adapter.needsUpdate,
  };
}

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const repository = (await listLocalRepositories()).find((item) => item.id === id);
    if (!repository) return NextResponse.json({ error: 'Repository not found.' }, { status: 404 });
    return NextResponse.json(await buildRepositoryPayload(id, repository));
  } catch {
    return NextResponse.json({ error: 'Could not read the imported repository.' }, { status: 500 });
  }
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  if (process.env.NODE_ENV === 'production') {
    return NextResponse.json({ error: 'Workspace switching requires the local development studio.' }, { status: 501 });
  }
  const auth = validateMutatingRequest(request);
  if (!auth.valid) return auth.response;
  try {
    const { id } = await context.params;
    const body = await request.json() as { appPath?: unknown };
    if (typeof body?.appPath !== 'string') {
      return NextResponse.json({ error: 'Choose a valid workspace application path.' }, { status: 400 });
    }
    const { repository } = await setRepositoryAppRoot(id, body.appPath);
    return NextResponse.json(await buildRepositoryPayload(id, repository));
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Could not switch workspace application.' }, { status: 422 });
  }
}
