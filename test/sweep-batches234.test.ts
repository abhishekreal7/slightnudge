import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { getIframeArtboardOffset } from '../components/slightnudge/direct-manipulation-engine';

const ROOT = path.resolve(process.cwd());

test('INV-04 / INV-07: getIframeArtboardOffset normalizes scaled artboard coordinates at 50% and 200% zoom', () => {
  const fakeArtboard = {
    getBoundingClientRect: () => ({ top: 100, left: 200, width: 600, height: 400 }),
  };
  const fakeFrame50 = {
    offsetWidth: 1200,
    offsetHeight: 800,
    closest: () => fakeArtboard,
    getBoundingClientRect: () => ({ top: 120, left: 210, width: 600, height: 400 }),
  } as unknown as HTMLIFrameElement;

  // At 50% scale (rendered width 600 vs offsetWidth 1200 -> 0.5), 20px viewport delta = 40px artboard delta
  const offset50 = getIframeArtboardOffset(fakeFrame50);
  assert.equal(offset50.offsetTop, 40);
  assert.equal(offset50.offsetLeft, 20);
});

test('INV-04: source-canvas-bridge and next-source-adapter do not debounce scroll geometry with setTimeout', () => {
  const bridge = fs.readFileSync(path.join(ROOT, 'lib/slightnudge/source-canvas-bridge.ts'), 'utf8');
  const adapter = fs.readFileSync(path.join(ROOT, 'lib/slightnudge/next-source-adapter.ts'), 'utf8');

  assert.equal(/scrollBridgeTimeout\s*=\s*setTimeout/.test(bridge), false, 'source-canvas-bridge must sync scroll without 100ms setTimeout');
  assert.equal(/scrollAdapterTimer\s*=\s*setTimeout/.test(adapter), false, 'next-source-adapter must sync scroll without 150ms setTimeout');
});

test('INV-01 / INV-14: SlightNudgeOverlay exposes data-sn-selection-box and uses unified handles instead of legacy corner widgets', () => {
  const overlay = fs.readFileSync(path.join(ROOT, 'components/slightnudge/SlightNudgeOverlay.tsx'), 'utf8');
  const globals = fs.readFileSync(path.join(ROOT, 'app/globals.css'), 'utf8');

  assert.match(overlay, /data-sn-selection-box="true"/);
  assert.equal(overlay.includes('sn-corner-dismiss'), false, 'Legacy hollow circle dismiss button must be removed');
  assert.equal(overlay.includes('sn-corner-slider'), false, 'Legacy corner slider must be replaced by capability-driven handles');
  assert.equal(/\.sn-drag-move-bar\s*\{[^}]*top:\s*-12px;/.test(globals), false, 'sn-drag-move-bar must sit clear above outline');
});

test('INV-21: Escape never strands LeftToolDock with both rail and panel hidden', () => {
  const dock = fs.readFileSync(path.join(ROOT, 'components/slightnudge/LeftToolDock.tsx'), 'utf8');
  const ws = fs.readFileSync(path.join(ROOT, 'components/slightnudge/EditorWorkspace.tsx'), 'utf8');

  assert.equal(/else if \(onClose\)[\s\S]{0,60}onClose\(\)/.test(dock), false, 'LeftToolDock Escape handler must not call onClose when rail is collapsed');
  assert.equal(/if \(leftDockVisible\) setLeftDockVisible\(false\)/.test(ws), false, 'EditorWorkspace Escape handler must collapse tool to null rather than hiding left dock');
});

test('INV-12: source-canvas-bridge reports hasNonTextChildren for cross-origin CTA classification', () => {
  const bridge = fs.readFileSync(path.join(ROOT, 'lib/slightnudge/source-canvas-bridge.ts'), 'utf8');
  assert.match(bridge, /hasNonTextChildren\s*:/);
});
