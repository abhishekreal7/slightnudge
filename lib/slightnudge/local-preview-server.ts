import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { access, lstat, readFile } from 'node:fs/promises';
import net from 'node:net';
import path from 'node:path';
import { promisify } from 'node:util';
import { loopbackCandidates, resolveRepositoryRoot, validateLocalPreviewUrl } from './repository-store';
import { startStaticHtmlPreviewServer } from './static-html-preview';

const execFileAsync = promisify(execFile);

export type SupportedLocalFramework = 'Vite' | 'Next.js' | 'HTML' | 'Astro' | 'Nuxt' | 'SvelteKit' | 'React Router' | 'Remix';

export interface LocalPreviewServerStatus {
  state: 'stopped' | 'starting' | 'running' | 'exited';
  url: string | null;
  managed: boolean;
  framework: SupportedLocalFramework | 'unknown';
  pid?: number;
  message: string;
  logs: string;
}

interface ManagedServerEntry {
  repositoryId: string;
  root: string;
  framework: SupportedLocalFramework;
  url: string;
  port: number;
  process?: ChildProcess;
  close?: () => Promise<void>;
  state: 'starting' | 'running' | 'exited';
  logs: string;
  exitCode: number | null;
  lastError?: string;
}

const globalStore = globalThis as typeof globalThis & {
  __slightnudgeLocalPreviewServers?: Map<string, ManagedServerEntry>;
  __slightnudgeLocalPreviewStarting?: Map<string, Promise<LocalPreviewServerStatus>>;
};
const managedServers = (globalStore.__slightnudgeLocalPreviewServers ??= new Map());
const startingPromises = (globalStore.__slightnudgeLocalPreviewStarting ??= new Map());

async function pathExists(targetPath: string) {
  try {
    await access(targetPath);
    return true;
  } catch {
    return false;
  }
}

async function isFile(targetPath: string) {
  try {
    return (await lstat(targetPath)).isFile();
  } catch {
    return false;
  }
}

function appendLog(entry: ManagedServerEntry, chunk: unknown) {
  const text = String(chunk || '');
  if (!text) return;
  entry.logs = (entry.logs + text).slice(-6000);
}

async function isPortFree(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const tester = net.createServer();
    tester.once('error', () => resolve(false));
    tester.once('listening', () => {
      tester.close(() => resolve(true));
    });
    tester.listen(port, '127.0.0.1');
  });
}

async function findFreeLoopbackPort(preferred: number): Promise<number> {
  for (let offset = 0; offset < 25; offset++) {
    const candidate = preferred + offset;
    if (candidate >= 1024 && candidate <= 65535 && candidate !== 3000 && (await isPortFree(candidate))) {
      return candidate;
    }
  }
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      server.close(() => (port ? resolve(port) : reject(new Error('No free local port available.'))));
    });
  });
}

async function probeLoopbackHtml(target: URL, timeoutMs = 2000): Promise<URL | null> {
  for (const candidate of loopbackCandidates(target)) {
    try {
      const response = await fetch(candidate, {
        cache: 'no-store',
        redirect: 'manual',
        headers: { accept: 'text/html' },
        signal: AbortSignal.timeout(timeoutMs),
      });
      const contentType = response.headers.get('content-type') || '';
      await response.body?.cancel().catch(() => undefined);
      if (response.ok && contentType.toLowerCase().includes('text/html')) {
        return candidate;
      }
    } catch {
      // Try next loopback variant
    }
  }
  return null;
}

async function detectRepoFramework(root: string): Promise<{ framework: SupportedLocalFramework; scripts: Record<string, string> }> {
  const manifestPath = path.join(root, 'package.json');
  if (!(await isFile(manifestPath))) {
    if (await isFile(path.join(root, 'index.html'))) return { framework: 'HTML', scripts: {} };
    throw new Error('This repository does not contain a package.json or index.html entry.');
  }
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8')) as {
    scripts?: Record<string, string>;
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
  };
  const deps = { ...manifest.dependencies, ...manifest.devDependencies };
  const hasFrameworkPkg = Boolean(
    deps.next || deps.astro || deps.nuxt || deps['@sveltejs/kit'] || deps['@react-router/dev'] || deps['@remix-run/react'] || deps['@remix-run/dev'] || deps.vite
  );
  if (!hasFrameworkPkg && (await isFile(path.join(root, 'index.html')))) {
    return { framework: 'HTML', scripts: manifest.scripts || {} };
  }
  if (!manifest.scripts?.dev) {
    throw new Error('This repository does not define a “dev” script in package.json.');
  }
  const framework: SupportedLocalFramework = deps.next ? 'Next.js'
    : deps.astro ? 'Astro'
    : deps.nuxt ? 'Nuxt'
    : deps['@sveltejs/kit'] ? 'SvelteKit'
    : deps['@react-router/dev'] ? 'React Router'
    : (deps['@remix-run/react'] || deps['@remix-run/dev']) ? 'Remix'
    : deps.vite ? 'Vite'
    : (() => { throw new Error('Automatic local startup supports Vite, Next.js, HTML/CSS, Astro, Nuxt, SvelteKit, React Router, and Remix projects.'); })();
  return { framework, scripts: manifest.scripts };
}

async function ensureDependenciesInstalled(root: string): Promise<void> {
  if (await pathExists(path.join(root, 'node_modules'))) return;
  const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const hasLock = await isFile(path.join(root, 'package-lock.json'));
  const args = hasLock ? ['ci', '--no-audit', '--no-fund'] : ['install', '--no-audit', '--no-fund', '--package-lock=false'];
  await execFileAsync(npmCmd, args, {
    cwd: root,
    timeout: 180_000,
    maxBuffer: 1024 * 1024,
    windowsHide: true,
    shell: process.platform === 'win32',
  });
}

async function killProcessTree(child: ChildProcess) {
  const pid = child.pid;
  if (!pid || child.exitCode !== null) return;
  if (process.platform === 'win32') {
    try {
      await execFileAsync('taskkill.exe', ['/pid', String(pid), '/T', '/F'], { windowsHide: true, timeout: 5000 });
      return;
    } catch {
      // Fallback to Node kill below
    }
  }
  try {
    child.kill('SIGTERM');
  } catch {
    // Process may already be gone
  }
}

function statusFromEntry(entry: ManagedServerEntry): LocalPreviewServerStatus {
  const message = entry.state === 'running'
    ? `Preview server running on ${entry.url}.`
    : entry.state === 'starting'
      ? `Starting ${entry.framework} preview server on ${entry.url}…`
      : entry.lastError || `Preview server exited (code ${entry.exitCode ?? 'unknown'}).`;
  return {
    state: entry.state,
    url: entry.state === 'exited' ? null : entry.url,
    managed: true,
    framework: entry.framework,
    pid: entry.process?.pid,
    message,
    logs: entry.logs,
  };
}

function defaultPortFor(framework: SupportedLocalFramework) {
  if (framework === 'Next.js' || framework === 'Nuxt') return 3001;
  if (framework === 'Astro') return 4321;
  return 5173;
}

export async function getLocalPreviewServerStatus(repositoryId: string): Promise<LocalPreviewServerStatus> {
  const root = await resolveRepositoryRoot(repositoryId);
  const { framework } = await detectRepoFramework(root);
  const entry = managedServers.get(repositoryId);
  if (entry && (entry.close || entry.process?.exitCode === null)) {
    if (entry.state === 'starting') {
      const liveUrl = await probeLoopbackHtml(new URL(entry.url), 1200);
      if (liveUrl) {
        entry.state = 'running';
        entry.url = liveUrl.toString();
      }
    }
    return statusFromEntry(entry);
  }
  const defaultPort = defaultPortFor(framework);
  const external = await probeLoopbackHtml(new URL(`http://127.0.0.1:${defaultPort}`), 1000);
  if (external) {
    return {
      state: 'running',
      url: external.toString(),
      managed: false,
      framework,
      message: `Preview server is already reachable on ${external.toString()}.`,
      logs: '',
    };
  }
  return entry ? statusFromEntry(entry) : {
    state: 'stopped',
    url: null,
    managed: false,
    framework,
    message: 'Preview server is not running.',
    logs: '',
  };
}

export async function startLocalPreviewServer(
  repositoryId: string,
  requestedUrl?: string
): Promise<LocalPreviewServerStatus> {
  const existingPromise = startingPromises.get(repositoryId);
  if (existingPromise) return existingPromise;

  const task = (async (): Promise<LocalPreviewServerStatus> => {
    const root = await resolveRepositoryRoot(repositoryId);
    const { framework, scripts } = await detectRepoFramework(root);

    let preferredPort = defaultPortFor(framework);
    let probeTarget = new URL(`http://127.0.0.1:${preferredPort}/`);
    if (requestedUrl) {
      probeTarget = validateLocalPreviewUrl(requestedUrl);
      preferredPort = Number(probeTarget.port) || preferredPort;
    }

    // Reuse an already-running preview server on the requested loopback address
    const alreadyReachable = await probeLoopbackHtml(probeTarget, 1500);
    if (alreadyReachable) {
      return {
        state: 'running',
        url: alreadyReachable.toString(),
        managed: Boolean(managedServers.get(repositoryId)?.close || managedServers.get(repositoryId)?.process?.exitCode === null),
        framework,
        pid: managedServers.get(repositoryId)?.process?.pid,
        message: `Connected to running preview server on ${alreadyReachable.toString()}.`,
        logs: managedServers.get(repositoryId)?.logs || '',
      };
    }

    const previous = managedServers.get(repositoryId);
    if (previous && (previous.close || previous.process?.exitCode === null)) {
      const alive = await probeLoopbackHtml(new URL(previous.url), 1500);
      if (alive) {
        previous.state = 'running';
        previous.url = alive.toString();
        return statusFromEntry(previous);
      }
      if (previous.close) await previous.close();
      if (previous.process) await killProcessTree(previous.process);
    }

    const port = await findFreeLoopbackPort(preferredPort);

    if (framework === 'HTML') {
      const staticServer = await startStaticHtmlPreviewServer(root, port, repositoryId);
      const entry: ManagedServerEntry = {
        repositoryId,
        root,
        framework,
        url: `${staticServer.url}/`,
        port: staticServer.port,
        close: staticServer.close,
        state: 'running',
        logs: `Static HTML+CSS preview server listening on ${staticServer.url}/`,
        exitCode: null,
      };
      managedServers.set(repositoryId, entry);
      return statusFromEntry(entry);
    }

    await ensureDependenciesInstalled(root);
    const baseUrl = `http://127.0.0.1:${port}/`;

    const viteBin = path.join(root, 'node_modules', 'vite', 'bin', 'vite.js');
    const nextBin = path.join(root, 'node_modules', 'next', 'dist', 'bin', 'next');
    const astroBin = path.join(root, 'node_modules', 'astro', 'astro.js');

    let child: ChildProcess;
    if (framework === 'Vite' && /\bvite\b/.test(scripts.dev || '') && (await isFile(viteBin))) {
      child = spawn(process.execPath, [viteBin, '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {
        cwd: root,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    } else if (framework === 'Astro' && (await isFile(astroBin))) {
      child = spawn(process.execPath, [astroBin, 'dev', '--host', '127.0.0.1', '--port', String(port)], {
        cwd: root,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    } else if (framework === 'Next.js' && /\bnext\b/.test(scripts.dev || '') && (await isFile(nextBin))) {
      child = spawn(process.execPath, [nextBin, 'dev', '--hostname', '127.0.0.1', '--port', String(port)], {
        cwd: root,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    } else {
      const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
      const args = ['Next.js', 'Nuxt'].includes(framework)
        ? ['run', 'dev', '--', '--hostname', '127.0.0.1', '--port', String(port)]
        : ['run', 'dev', '--', '--host', '127.0.0.1', '--port', String(port)];
      child = spawn(npmCmd, args, {
        cwd: root,
        windowsHide: true,
        shell: process.platform === 'win32',
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    }

    const entry: ManagedServerEntry = {
      repositoryId,
      root,
      framework,
      url: baseUrl,
      port,
      process: child,
      state: 'starting',
      logs: '',
      exitCode: null,
    };
    managedServers.set(repositoryId, entry);

    child.stdout?.on('data', (chunk) => appendLog(entry, chunk));
    child.stderr?.on('data', (chunk) => appendLog(entry, chunk));
    child.once('exit', (code) => {
      entry.exitCode = code;
      if (entry.state !== 'exited') {
        entry.state = 'exited';
      }
    });
    child.once('error', (err) => {
      entry.lastError = err.message;
      entry.state = 'exited';
    });

    const deadline = Date.now() + 25_000;
    while (Date.now() < deadline) {
      if (child.exitCode !== null || entry.state === 'exited') {
        throw new Error(entry.lastError || `Preview server exited before becoming ready.${entry.logs ? `\n${entry.logs.slice(-600)}` : ''}`);
      }
      const reachable = await probeLoopbackHtml(new URL(baseUrl), 1500);
      if (reachable) {
        entry.state = 'running';
        entry.url = reachable.toString();
        return statusFromEntry(entry);
      }
      await new Promise((resolve) => setTimeout(resolve, 350));
    }

    return statusFromEntry(entry);
  })().finally(() => {
    startingPromises.delete(repositoryId);
  });

  startingPromises.set(repositoryId, task);
  return task;
}

export async function stopLocalPreviewServer(repositoryId: string): Promise<LocalPreviewServerStatus> {
  const entry = managedServers.get(repositoryId);
  if (entry) {
    if (entry.close) await entry.close();
    if (entry.process) await killProcessTree(entry.process);
    entry.state = 'exited';
    managedServers.delete(repositoryId);
  }
  return {
    state: 'stopped',
    url: null,
    managed: false,
    framework: entry?.framework || 'unknown',
    message: 'Preview server stopped.',
    logs: '',
  };
}
