import { spawn, execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { createTempWorkspace, findFreePort } from './test-server';

export async function startFidelityServer() {
  const workspace = createTempWorkspace('sn-fidelity-fix');
  const port = await findFreePort(54000);
  const url = `http://127.0.0.1:${port}`;
  // Keep the browser test independent of remote font downloads.
  const layout = resolve(workspace.wsDir, 'app/layout.tsx');
  const originalLayout = readFileSync(layout, 'utf8');
  writeFileSync(layout, originalLayout
    .replace(/^import \{ Geist, Geist_Mono, Inter, Manrope \} from 'next\/font\/google';\r?\n/m, '')
    .replace(/^const (geist|geistMono|inter|manrope) = [^\r\n]+;/gm, "const $1 = { variable: '' };"));
  const server = spawn(process.execPath, [resolve('node_modules/next/dist/bin/next'), 'dev', '--webpack', '-H', '127.0.0.1', '-p', String(port)], {
    cwd: workspace.wsDir,
    env: { ...Object.fromEntries(['PATH', 'SystemRoot', 'TEMP', 'TMP', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'ComSpec'].map(key => [key, process.env[key]])), NEXT_TELEMETRY_DISABLED: '1', CI: '1' },
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });
  let output = '';
  server.stdout.on('data', data => { output += String(data); });
  server.stderr.on('data', data => { output += String(data); });
  console.log('Disposable server', workspace.wsDir, url, server.pid);
  async function close() {
    if (server.pid && server.exitCode === null && server.signalCode === null) {
      if (process.platform === 'win32') { try { execFileSync('taskkill.exe', ['/pid', String(server.pid), '/T', '/F'], { stdio: 'ignore' }); } catch { server.kill(); } }
      else server.kill();
    }
    await workspace.cleanup();
    console.log('Disposable workspace removed:', !existsSync(workspace.wsDir));
  }
  try {
    const deadline = Date.now() + 60_000;
    while (!output.includes('Ready in')) {
      if (server.exitCode !== null || Date.now() > deadline) throw new Error(output);
      await delay(100);
    }
    const warm = await fetch(url + '/editor?view=full');
    if (!warm.ok) throw new Error(`Editor warmup failed: ${warm.status}\n${output}`);
    await warm.arrayBuffer();
    return { url, root: workspace.wsDir, output: () => output, close };
  } catch (error) {
    await close();
    throw new Error(output, { cause: error });
  }
}



