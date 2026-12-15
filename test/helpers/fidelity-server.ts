import { spawn, spawnSync, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { createTempWorkspace } from './test-server';

export async function startFidelityServer(production = false, prepare?: (workspace: string) => void, { warmup = true, environment }: { warmup?: boolean; environment?: Record<string, string> } = {}) {
  const workspace = createTempWorkspace('sn-fidelity-fix');
  try {
    prepare?.(workspace.wsDir);
  } catch (error) {
    await workspace.cleanup();
    throw error;
  }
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
    SLIGHTNUDGE_TEST: production ? undefined : '1',
    CI: '1',
    ...environment,
  };
  const next = resolve('node_modules/next/dist/bin/next');
  if (production) {
    console.log('Building disposable production workspace:', workspace.wsDir);
    try {
      const result = spawnSync(process.execPath, [next, 'build', '--webpack'], {
        cwd: workspace.wsDir, env, encoding: 'utf8', timeout: 480_000, stdio: ['ignore', 'pipe', 'pipe'],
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
  let server: ReturnType<typeof spawn> | undefined;
  let output = '';
  async function start(port: string) {
    const child = spawn(process.execPath, [next, ...args, '-H', '127.0.0.1', '-p', port], {
      cwd: workspace.wsDir, env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true,
    });
    server = child;
    let startup = '';
    let spawnError: Error | undefined;
    child.on('error', error => { spawnError = error; });
    for (const stream of [child.stdout, child.stderr]) {
      stream.on('data', data => { startup += String(data); output += String(data); });
    }
    const deadline = Date.now() + 60_000;
    while (!startup.includes('Ready in')) {
      if (spawnError) throw spawnError;
      if (child.exitCode !== null || child.signalCode !== null || Date.now() > deadline) throw new Error(startup);
      await delay(100);
    }
    const url = startup.match(/Local:\s+(http:\/\/127\.0\.0\.1:\d+)/)?.[1];
    if (!url) throw new Error('The disposable server did not report its listening URL.');
    console.log('Disposable server', workspace.wsDir, url, child.pid);
    return url;
  }
  async function stop() {
    const child = server;
    if (!child?.pid || child.exitCode !== null || child.signalCode !== null) return;
    const exited = once(child, 'exit', { signal: AbortSignal.timeout(15000) });
    if (process.platform === 'win32') {
      try { execFileSync('taskkill.exe', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' }); } catch { child.kill(); }
    } else child.kill();
    await exited;
  }
  async function close() {
    await stop();
    await workspace.cleanup();
    console.log('Disposable workspace removed:', !existsSync(workspace.wsDir));
  }
  try {
    const url = await start('0');
    if (warmup) {
      for (const route of ['/editor?view=full', '/studio/preview/fixture-1']) {
        const warm = await fetch(url + route, { signal: AbortSignal.timeout(150_000) });
        if (!warm.ok) throw new Error('Editor warmup failed: ' + warm.status + ' ' + route + '\n' + output);
        await warm.arrayBuffer();
      }
    }
    const restart = async () => {
      await stop();
      if (await start(new URL(url).port) !== url) throw new Error('The restarted staging server changed its URL.');
    };
    return { url, root: workspace.wsDir, output: () => output, close, restart };
  } catch (error) {
    await close();
    throw new Error(output, { cause: error });
  }
}
