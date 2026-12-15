import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { verifyTailwindClass } from '../lib/slightnudge/tailwind-verifier';

test('concurrent verifications share a cold compiler and reload after the stylesheet changes', async () => {
  const root = mkdtempSync(join(tmpdir(), 'sn-concurrent-css-'));
  try {
    const compiler = join(root, 'node_modules', '@tailwindcss', 'node');
    const tailwind = join(root, 'node_modules', 'tailwindcss');
    mkdirSync(compiler, { recursive: true });
    mkdirSync(tailwind, { recursive: true });
    writeFileSync(join(root, 'package.json'), JSON.stringify({ dependencies: { tailwindcss: '4.0.0' } }));
    writeFileSync(join(tailwind, 'package.json'), JSON.stringify({ version: '4.0.0' }));
    writeFileSync(join(compiler, 'package.json'), JSON.stringify({ main: 'index.cjs' }));
    const invocations = join(root, 'compiler.log');
    writeFileSync(join(compiler, 'index.cjs'), `exports.__unstable__loadDesignSystem = async css => {
      require('node:fs').appendFileSync(${JSON.stringify(invocations)}, 'load\\n');
      await new Promise(resolve => setTimeout(resolve, 30));
      return { candidatesToCss: candidates => candidates.map(value => css.includes('--' + value + ':') ? '.' + value + '{display:block}' : null) };
    };`);
    const stylesheet = join(root, 'globals.css');
    writeFileSync(stylesheet, '@import "tailwindcss"; @theme { --first: 1; }');
    const burst = (token: string) => Promise.all(Array.from({ length: 12 }, () => verifyTailwindClass(token, root)));
    assert.ok((await burst('first')).every(result => result.verified));
    assert.equal(readFileSync(invocations, 'utf8'), 'load\n');
    writeFileSync(stylesheet, '@import "tailwindcss"; @theme { --second: 2; }');
    assert.ok((await burst('second')).every(result => result.verified));
    assert.equal((await verifyTailwindClass('first', root)).verified, false);
    assert.equal(readFileSync(invocations, 'utf8'), 'load\nload\n');
  } finally { rmSync(root, { recursive: true, force: true }); }
});
