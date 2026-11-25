import { spawn, spawnSync, execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { createTempWorkspace, findFreePort } from './test-server';

export async function startFidelityServer(production = false, prepare?: (workspace: string) => void) {
  const workspace = createTempWorkspace('sn-fidelity-fix');
  prepare?.(workspace.wsDir);
  const port = await findFreePort(production ? 54100 : 54000);
  const url = 'http://127.0.0.1:' + port;
  const config = resolve(workspace.wsDir, 'next.config.mjs');
  writeFileSync(config, readFileSync(config, 'utf8').replace("agentUpgrade: 'security'", 'agentUpgrade: false'));
  if (!production) {
    const layout = resolve(workspace.wsDir, 'app/layout.tsx');
    writeFileSync(layout, readFileSync(layout, 'utf8')
      .replace(/^import \{ Geist, Geist_Mono, Inter, Manrope \} from 'next\/font\/google';\r?\n/m, '')
      .replace(/^const (geist|geistMono|inter|manrope) = [^\r\n]+;/gm, "const $1 = { variable: '' };"));
  }
  const fonts = resolve(workspace.wsDir, 'test-fidelity-fonts.cjs');
  writeFileSync(fonts, 'module.exports = new Proxy({}, { get(_target, input) { const family = new URL(input).searchParams.get("family").split(":")[0]; return "@font-face{font-family:\\"" + family + "\\";font-style:normal;font-weight:100 900;src:url(https://example.invalid/test.woff2) format(\\"woff2\\");}"; } });');
  const env: NodeJS.ProcessEnv = {
    ...Object.fromEntries(['PATH', 'SystemRoot', 'TEMP', 'TMP', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'ComSpec'].map(key => [key, process.env[key]])),
    NODE_ENV: production ? 'production' : 'development',
    NEXT_FONT_GOOGLE_MOCKED_RESPONSES: fonts,
    NEXT_TELEMETRY_DISABLED: '1',
    CI: '1',
  };
  const next = resolve('node_modules/next/dist/bin/next');
  if (production) {
    console.log('Building disposable production workspace:', workspace.wsDir);
    try {
      const result = spawnSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build'], {
        cwd: workspace.wsDir, env, encoding: 'utf8', timeout: 240_000, shell: process.platform === 'win32', stdio: ['ignore', 'pipe', 'pipe'],
      });
      const log = (result.stdout || '') + (result.stderr || '');
      console.log(log);
      if (result.status !== 0) throw new Error('Production build failed.', { cause: result.error });
      if (/module\.createRequire failed parsing argument/.test(log)) throw new Error('The production verifier still emits a webpack warning.');
    } catch (error) {
      await workspace.cleanup();
      console.log('Disposable workspace removed:', !existsSync(workspace.wsDir));
      throw error;
    }
  }
  const args = production ? ['start'] : ['dev', '--webpack'];
  const server = spawn(process.execPath, [next, ...args, '-H', '127.0.0.1', '-p', String(port)], {
    cwd: workspace.wsDir, env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true,
  });
  let output = '';
  server.stdout.on('data', data => { output += String(data); });
  server.stderr.on('data', data => { output += String(data); });
  console.log('Disposable server', workspace.wsDir, url, server.pid);
  async function close() {
    if (server.pid && server.exitCode === null && server.signalCode === null) {
      if (process.platform === 'win32') {
        try { execFileSync('taskkill.exe', ['/pid', String(server.pid), '/T', '/F'], { stdio: 'ignore' }); } catch { server.kill(); }
      } else server.kill();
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
    for (const route of ['/editor?view=full', '/studio/preview/fixture-1']) {
      const warm = await fetch(url + route, { signal: AbortSignal.timeout(150_000) });
      if (!warm.ok) throw new Error('Editor warmup failed: ' + warm.status + ' ' + route + '\n' + output);
      await warm.arrayBuffer();
    }
    return { url, root: workspace.wsDir, output: () => output, close };
  } catch (error) {
    await close();
    throw new Error(output, { cause: error });
  }
}
