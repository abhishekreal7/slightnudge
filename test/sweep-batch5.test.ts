import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

const ROOT = path.resolve(process.cwd());

test('INV-28 & INV-47: FramerControls and RightToolDock give every select an accessible name and plain disabled reason', () => {
  const dock = fs.readFileSync(path.join(ROOT, 'components/slightnudge/RightToolDock.tsx'), 'utf8');
  const framer = fs.readFileSync(path.join(ROOT, 'components/slightnudge/FramerControls.tsx'), 'utf8');
  const appearance = fs.readFileSync(path.join(ROOT, 'components/slightnudge/AppearanceControls.tsx'), 'utf8');

  // Every <select> in FramerControls must declare an aria-label
  const selects = [...framer.matchAll(/<select\b([^>]*)>/g)];
  assert.ok(selects.length >= 4, 'Expected at least 4 selects in FramerControls');
  for (const m of selects) {
    assert.match(m[1], /aria-label=/, `Every <select> in FramerControls must have aria-label: ${m[0]}`);
  }

  // RightToolDock Width <select> must expose title when disabled and respect capability lock
  assert.match(dock, /aria-label="Width"[\s\S]{0,200}title=/, 'RightToolDock Width select must carry disabled title/reason');
  assert.match(dock, /!caps\.inspector\.tools\.effects\.enabled/, 'Effects controls must disable when capability is locked (e.g., shared-instance)');
  assert.match(appearance, /title=\{locked\s*\?/, 'AppearanceControls fields/selects must expose plain disabled reason');
});
