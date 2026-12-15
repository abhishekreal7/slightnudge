#!/usr/bin/env node
/**
 * Thin local bridge CLI (`npx slightnudge`).
 * Contains zero proprietary AST or code-adaptation logic — handles only
 * local project detection, local dev-server startup, session check, and
 * opening SlightNudge in Chrome.
 */
import { spawn } from 'node:child_process';
import { accessSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const companionRoot = path.resolve(__dirname, '..');

function printHelp() {
  console.log(`
SlightNudge Thin Local Bridge

Usage:
  npx slightnudge [project-dir] [options]

Options:
  --port <port>          Companion Studio port (default: 3000)
  --preview-port <port>  Preferred project dev server port (default: auto)
  --cloud <origin>       Cloud auth/brain origin (default: https://slightnudge.com)
  --cloud-mode           Route inspection/transforms through Cloud Brain API
  --no-open              Do not launch Chrome automatically
  --check                Verify project & local bridge config without spawning servers
  -h, --help             Show this help message
`);
}

function parseArgs(argv) {
  const options = {
    projectDir: process.cwd(),
    studioPort: Number(process.env.SLIGHTNUDGE_PORT || 3000),
    previewPort: 0,
    cloudOrigin: process.env.SLIGHTNUDGE_CLOUD_ORIGIN || 'https://slightnudge.com',
    cloudMode: process.env.SLIGHTNUDGE_CLOUD_TRANSFORM === '1',
    openBrowser: true,
    checkOnly: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '-h' || arg === '--help') {
      options.help = true;
    } else if (arg === '--no-open') {
      options.openBrowser = false;
    } else if (arg === '--cloud-mode') {
      options.cloudMode = true;
    } else if (arg === '--check') {
      options.checkOnly = true;
    } else if (arg === '--port' && argv[i + 1]) {
      options.studioPort = Number(argv[++i]);
    } else if (arg === '--preview-port' && argv[i + 1]) {
      options.previewPort = Number(argv[++i]);
    } else if (arg === '--cloud' && argv[i + 1]) {
      options.cloudOrigin = argv[++i];
    } else if (!arg.startsWith('-')) {
      options.projectDir = path.resolve(arg);
    } else {
      throw new Error(`Unknown option: ${arg}`);
    }
  }
  if (!Number.isInteger(options.studioPort) || options.studioPort < 1024 || options.studioPort > 65535) {
    throw new Error('Studio --port must be between 1024 and 65535.');
  }
  return options;
}

function inspectProjectDir(projectDir) {
  const pkgPath = path.join(projectDir, 'package.json');
  if (!existsSync(pkgPath)) {
    throw new Error(`No package.json found in ${projectDir}. Run inside a Vite or Next.js project.`);
  }
  const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
  const deps = { ...pkg.dependencies, ...pkg.devDependencies };
  const framework = deps.next ? 'Next.js' : deps.vite ? 'Vite' : 'unsupported';
  if (framework === 'unsupported') {
    throw new Error('SlightNudge local bridge currently supports Next.js and Vite React projects.');
  }
  if (!pkg.scripts?.dev) {
    throw new Error('package.json is missing a "dev" script.');
  }
  const slug = path.basename(projectDir).toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '') || 'project';
  const id = `local-${slug}`;
  return { id, name: pkg.name || slug, framework, projectDir };
}

function readLocalSession() {
  const sessionFile = path.join(os.homedir(), '.slightnudge', 'session.json');
  try {
    if (!existsSync(sessionFile)) return null;
    const data = JSON.parse(readFileSync(sessionFile, 'utf8'));
    if (data && typeof data.token === 'string' && typeof data.email === 'string') {
      return { email: data.email, plan: data.plan || 'free', status: data.status || 'inactive' };
    }
  } catch {
    return null;
  }
  return null;
}

function registerProject(project) {
  const storeDir = path.join(companionRoot, '.slightnudge');
  const indexPath = path.join(storeDir, 'repositories.json');
  mkdirSync(storeDir, { recursive: true });
  let list = [];
  if (existsSync(indexPath)) {
    try {
      const parsed = JSON.parse(readFileSync(indexPath, 'utf8'));
      if (Array.isArray(parsed)) list = parsed;
    } catch {
      list = [];
    }
  }
  const existingIndex = list.findIndex((item) => item?.id === project.id || (item?.localPath && path.resolve(item.localPath) === path.resolve(project.projectDir)));
  const entry = {
    id: existingIndex >= 0 ? list[existingIndex].id : project.id,
    name: project.name,
    owner: 'local',
    url: `local://${project.id}`,
    defaultBranch: 'main',
    localPath: path.resolve(project.projectDir),
    importedAt: existingIndex >= 0 ? list[existingIndex].importedAt || new Date().toISOString() : new Date().toISOString(),
  };
  if (existingIndex >= 0) list[existingIndex] = entry;
  else list.push(entry);
  writeFileSync(indexPath, JSON.stringify(list, null, 2) + '\n', 'utf8');
  return entry;
}

async function isPortOpen(port) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host: '127.0.0.1', port });
    const done = (open) => {
      socket.destroy();
      resolve(open);
    };
    socket.setTimeout(600);
    socket.once('connect', () => done(true));
    socket.once('timeout', () => done(false));
    socket.once('error', () => done(false));
  });
}

function openUrlInBrowser(url) {
  if (process.platform === 'win32') {
    spawn('cmd.exe', ['/c', 'start', '', url], { detached: true, windowsHide: true, stdio: 'ignore' }).unref();
  } else if (process.platform === 'darwin') {
    spawn('open', [url], { detached: true, stdio: 'ignore' }).unref();
  } else {
    spawn('xdg-open', [url], { detached: true, stdio: 'ignore' }).unref();
  }
}

async function waitForHttp(url, timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(1500) });
      if (res.status < 500) return true;
    } catch {
      // keep polling until deadline
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  return false;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    printHelp();
    return;
  }

  const project = inspectProjectDir(options.projectDir);
  const session = readLocalSession();

  if (options.checkOnly) {
    try { accessSync(companionRoot); } catch {}
    console.log(JSON.stringify({
      ok: true,
      mode: 'thin-local-bridge',
      cloudOrigin: options.cloudOrigin,
      cloudMode: options.cloudMode,
      studioPort: options.studioPort,
      project,
      session: session ? { email: session.email, plan: session.plan, status: session.status } : null,
    }, null, 2));
    return;
  }

  const registered = registerProject(project);
  const studioUrl = `http://127.0.0.1:${options.studioPort}`;
  const targetStudioPage = `${studioUrl}/studio/${encodeURIComponent(registered.id)}`;

  if (session) {
    console.log(`Signed in as ${session.email} (${session.plan}/${session.status})`);
  } else {
    console.log(`Not signed in locally yet. Sign in at ${studioUrl}/local-account to activate Monthly/Lifetime saves.`);
  }

  let companionProcess = null;
  if (!(await isPortOpen(options.studioPort))) {
    console.log(`Starting SlightNudge local companion on ${studioUrl}...`);
    const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
    companionProcess = spawn(npmCmd, ['run', 'dev', '--', '--port', String(options.studioPort)], {
      cwd: companionRoot,
      env: {
        ...process.env,
        SLIGHTNUDGE_CLOUD_ORIGIN: options.cloudOrigin,
        SLIGHTNUDGE_CLOUD_TRANSFORM: options.cloudMode ? '1' : process.env.SLIGHTNUDGE_CLOUD_TRANSFORM || '0',
      },
      shell: process.platform === 'win32',
      stdio: 'inherit',
    });
    const ready = await waitForHttp(targetStudioPage, 45_000);
    if (!ready) {
      console.error(`Timed out waiting for SlightNudge companion on ${studioUrl}.`);
      process.exitCode = 1;
      return;
    }
  } else {
    console.log(`Using running SlightNudge companion on ${studioUrl}`);
  }

  console.log(`Project "${registered.name}" (${project.framework}) ready: ${targetStudioPage}`);
  if (options.openBrowser) {
    openUrlInBrowser(targetStudioPage);
  }

  if (companionProcess) {
    process.on('SIGINT', () => companionProcess.kill('SIGINT'));
    process.on('SIGTERM', () => companionProcess.kill('SIGTERM'));
    await new Promise((resolve) => companionProcess.once('exit', resolve));
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
