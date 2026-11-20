import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inspectProjectCompatibility } from '../lib/slightnudge/project-compatibility';

const temp = mkdtempSync(join(tmpdir(), 'sn-fidelity-metadata-'));
try {
  const fixtures = [
    [{ vite: '1' }, ['src/main.tsx'], 'Vite', true],
    [{ next: '1' }, ['pages/index.tsx'], 'Next.js', true],
    [{ next: '1' }, ['app/page.tsx'], 'Next.js', false],
    [{ '@remix-run/react': '1', vite: '1' }, ['app/root.tsx'], 'Remix', true],
    [{ astro: '1' }, ['src/pages/index.astro'], 'Astro', true],
  ] as const;
  for (const [dependencies, files, framework, beta] of fixtures) {
    writeFileSync(join(temp,'package.json'), JSON.stringify({ dependencies }));
    const result = await inspectProjectCompatibility(temp, [...files]);
    assert.equal(result.framework, framework);
    assert.equal(Reflect.get(result, 'editingBeta'), beta, framework + ' support disclosure');
  }
  assert.doesNotMatch(readFileSync('components/slightnudge/StudioLayout.tsx','utf8'), /Page management is not available in the playground/);
  const overlay = readFileSync('components/slightnudge/SlightNudgeOverlay.tsx','utf8');
  assert.match(overlay, /title="Selected element type"/);
  assert.doesNotMatch(overlay, /Media controls for/);
  console.log('PASS beta framework disclosure, removal of the inert add button and accurate legacy info label');
} finally { rmSync(temp, { recursive: true }); }

