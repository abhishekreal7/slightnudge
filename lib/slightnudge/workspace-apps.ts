import { lstat, readdir, readFile, realpath } from 'node:fs/promises';
import path from 'node:path';
import { inspectProjectCompatibility, type ProjectCompatibility } from './project-compatibility';

export interface WorkspaceAppSummary {
  path: string;
  name: string;
  framework: string;
  sourceMapping: boolean;
  sourceAdapter?: ProjectCompatibility['sourceAdapter'];
}

function isInside(root: string, target: string) {
  const relative = path.relative(root, target);
  return Boolean(relative) && relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
}

async function readManifestPatterns(root: string): Promise<string[]> {
  const patterns: string[] = [];
  try {
    const raw = await readFile(path.join(root, 'package.json'), 'utf8');
    const pkg = JSON.parse(raw) as { workspaces?: unknown };
    const ws = Array.isArray(pkg.workspaces)
      ? pkg.workspaces
      : pkg.workspaces && typeof pkg.workspaces === 'object' && Array.isArray((pkg.workspaces as { packages?: unknown }).packages)
        ? (pkg.workspaces as { packages: unknown[] }).packages
        : [];
    for (const entry of ws) {
      if (typeof entry === 'string' && entry.trim() && !entry.trim().startsWith('!')) {
        patterns.push(entry.trim());
      }
    }
  } catch {
    // Missing or malformed package.json
  }
  try {
    const pnpm = await readFile(path.join(root, 'pnpm-workspace.yaml'), 'utf8');
    for (const line of pnpm.split(/\r?\n/)) {
      const match = line.match(/^\s*-\s*['"]?([^'"#\s][^'"#]*)['"]?\s*$/);
      if (match && !match[1].startsWith('!')) patterns.push(match[1].trim());
    }
  } catch {
    // No pnpm-workspace.yaml
  }
  return [...new Set(patterns)];
}

async function expandWorkspaceDirs(rootReal: string, pattern: string): Promise<string[]> {
  const clean = pattern.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
  if (!clean || clean.includes('..') || clean.startsWith('!')) return [];
  const results: string[] = [];
  if (clean.endsWith('/*')) {
    const parentRel = clean.slice(0, -2);
    const parentAbs = parentRel ? path.resolve(rootReal, parentRel) : rootReal;
    if (parentAbs !== rootReal && !isInside(rootReal, parentAbs)) return [];
    try {
      const parentReal = await realpath(parentAbs);
      if (parentReal !== rootReal && !isInside(rootReal, parentReal)) return [];
      const entries = await readdir(parentReal, { withFileTypes: true });
      for (const entry of entries) {
        if (!entry.isDirectory() || entry.name.startsWith('.') || entry.name === 'node_modules') continue;
        const candidate = path.join(parentReal, entry.name);
        try {
          const candidateReal = await realpath(candidate);
          if (isInside(rootReal, candidateReal)) results.push(candidateReal);
        } catch {
          // Skip broken symlinks
        }
      }
    } catch {
      // Directory missing
    }
    return results;
  }
  if (!clean.includes('*')) {
    const candidate = path.resolve(rootReal, clean);
    try {
      const candidateReal = await realpath(candidate);
      if (isInside(rootReal, candidateReal)) results.push(candidateReal);
    } catch {
      // Missing workspace path
    }
  }
  return results;
}

async function listAppSourceFiles(appReal: string, maxFiles = 200): Promise<string[]> {
  const collected: string[] = [];
  async function walk(dir: string, relBase: string) {
    if (collected.length >= maxFiles) return;
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (collected.length >= maxFiles) return;
      if (entry.name === 'node_modules' || entry.name === '.git' || entry.name === '.next' || entry.name === 'dist') continue;
      const full = path.join(dir, entry.name);
      const rel = relBase ? `${relBase}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        await walk(full, rel);
      } else if (entry.isFile() && /\.(?:tsx?|jsx?|astro|vue|svelte|html?|ejs|hbs|njk|php|css|scss|mdx?)$/i.test(entry.name)) {
        collected.push(rel);
      }
    }
  }
  await walk(appReal, '');
  return collected;
}

/** Discover runnable workspace sub-applications without executing repository code. */
export async function discoverWorkspaceApps(repoRoot: string): Promise<WorkspaceAppSummary[]> {
  let rootReal: string;
  try {
    rootReal = await realpath(repoRoot);
  } catch {
    return [];
  }
  const patterns = await readManifestPatterns(rootReal);
  if (!patterns.length) return [];

  const dirs = new Set<string>();
  for (const pattern of patterns) {
    for (const dir of await expandWorkspaceDirs(rootReal, pattern)) dirs.add(dir);
  }

  const apps: WorkspaceAppSummary[] = [];
  for (const appDir of dirs) {
    try {
      const pkgFile = path.join(appDir, 'package.json');
      const info = await lstat(pkgFile);
      if (!info.isFile() || info.isSymbolicLink()) continue;
      const pkg = JSON.parse(await readFile(pkgFile, 'utf8')) as { name?: string };
      const files = await listAppSourceFiles(appDir);
      const compat = await inspectProjectCompatibility(appDir, files);
      const relPath = path.relative(rootReal, appDir).split(path.sep).join('/');
      if (!relPath) continue;
      apps.push({
        path: relPath,
        name: typeof pkg.name === 'string' && pkg.name ? pkg.name : relPath,
        framework: compat.framework,
        sourceMapping: compat.sourceMapping,
        sourceAdapter: compat.sourceAdapter,
      });
    } catch {
      // Ignore unreadable packages
    }
  }
  return apps.sort((a, b) => Number(b.sourceMapping) - Number(a.sourceMapping) || a.path.localeCompare(b.path));
}
