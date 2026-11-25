import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

const ROOT = path.resolve(process.cwd());
const GLOBALS_CSS = fs.readFileSync(path.join(ROOT, 'app/globals.css'), 'utf8');
const WORKSPACE_CSS = fs.readFileSync(
  path.join(ROOT, 'components/slightnudge/editor-workspace.module.css'),
  'utf8'
);
const PACKAGE_JSON = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')) as {
  scripts?: Record<string, string>;
};

const REQUIRED_SN_TOKENS = [
  '--sn-overlay-accent',
  '--sn-overlay-accent-bright',
  '--sn-overlay-accent-hover',
  '--sn-overlay-accent-tint',
  '--sn-overlay-handle-fill',
  '--sn-overlay-handle-size',
  '--sn-overlay-handle-stroke',
  '--sn-overlay-handle-hit',
  '--sn-overlay-guide',
  '--sn-overlay-guide-drop',
  '--sn-overlay-guide-invalid',
  '--sn-overlay-move-radius',
  '--sn-overlay-move-size',
  '--sn-dock-surface',
  '--sn-dock-border',
  '--sn-dock-field-bg',
  '--sn-dock-radius-panel',
  '--sn-dock-radius-control',
  '--sn-dock-control-height',
  '--sn-dock-text',
  '--sn-dock-muted',
  '--sn-dock-font',
  '--sn-dock-mono',
];

test('INV-41/42: globals.css declares all required --sn-* editor and overlay design tokens', () => {
  const rootMatch = GLOBALS_CSS.match(/:root\s*,\s*body\s*\{([^}]*)\}/);
  assert.ok(rootMatch, 'Expected :root, body declaration block in app/globals.css');
  const rootBlock = rootMatch[1];
  for (const token of REQUIRED_SN_TOKENS) {
    assert.ok(rootBlock.includes(`${token}:`), `Missing token declaration ${token} in :root, body`);
  }
});

test('INV-41: overlay CSS rules consume --sn-overlay-* design tokens', () => {
  for (const token of [
    'var(--sn-overlay-handle-fill',
    'var(--sn-overlay-accent',
    'var(--sn-overlay-guide',
    'var(--sn-overlay-move-radius',
    'var(--sn-overlay-move-size',
  ]) {
    assert.ok(
      WORKSPACE_CSS.includes(token),
      `Expected editor-workspace.module.css to reference ${token}`
    );
  }
  assert.ok(
    GLOBALS_CSS.includes('var(--sn-overlay-handle-size') &&
      GLOBALS_CSS.includes('var(--sn-overlay-handle-fill') &&
      GLOBALS_CSS.includes('var(--sn-overlay-guide-invalid'),
    'Expected app/globals.css overlay rules to reference --sn-overlay-* tokens'
  );
});

test('Part 5 gate script and documented PNG baseline tolerance contract exist', () => {
  assert.equal(
    typeof PACKAGE_JSON.scripts?.['sweep:visual'],
    'string',
    'package.json must expose sweep:visual npm script'
  );
  const gatePath = path.join(ROOT, 'tools/sweep/visual-consistency-gate.ts');
  assert.ok(fs.existsSync(gatePath), 'tools/sweep/visual-consistency-gate.ts must exist');
  const gateSource = fs.readFileSync(gatePath, 'utf8');
  assert.match(gateSource, /BASELINE_PIXEL_TOLERANCE_RATIO/);
  assert.match(gateSource, /test[\\/', ]+baselines[\\/', ]+editor/);
  assert.match(gateSource, /docs[\\/', ]+editor[\\/', ]+evidence[\\/', ]+screens/);
  assert.match(WORKSPACE_CSS, /\.aspectLockBadge\s*\{[^}]*top:\s*calc\(100%\s*\+/);
});
