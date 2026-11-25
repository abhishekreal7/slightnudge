import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { capabilitiesFor } from '../lib/editor/capabilities';
import { resolveRenderedScale } from '../components/slightnudge/direct-manipulation-engine';

const ROOT = path.resolve(process.cwd());
const GLOBALS_CSS = fs.readFileSync(path.join(ROOT, 'app/globals.css'), 'utf8');
const WORKSPACE_CSS = fs.readFileSync(path.join(ROOT, 'components/slightnudge/editor-workspace.module.css'), 'utf8');

function extractCssBlock(css: string, selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`${escaped}\\s*\\{([^}]*)\\}`, 'm');
  const m = css.match(re);
  assert.ok(m, `Expected CSS block for selector "${selector}"`);
  return m[1];
}

test('INV-22: guide and drop-line rules never use dark gray or black strokes/backgrounds', () => {
  for (const [label, css, selectors] of [
    ['app/globals.css', GLOBALS_CSS, ['.sn-drop-line', '.sn-drop-line::before', '.sn-drop-line.is-invalid', '.sn-drop-line.is-invalid::before']],
    ['editor-workspace.module.css', WORKSPACE_CSS, ['.smartGuideV,\r\n.smartGuideH', '.dropInsertionIndicator']],
  ] as const) {
    for (const sel of selectors) {
      const normalizedSel = css.includes(sel) ? sel : sel.replace(/\r\n/g, '\n');
      const body = extractCssBlock(css, normalizedSel);
      const decls = body.replace(/\/\*[\s\S]*?\*\//g, '');
      assert.equal(
        /#71717a|#000000\b|#000\b|rgb\(113,\s*113,\s*122\)|rgb\(0,\s*0,\s*0\)/i.test(
          decls.split(';').filter((d) => /^\s*(background|background-color|stroke|border-color)\s*:/.test(d)).join(';')
        ),
        false,
        `${label} ${normalizedSel} must not use dark gray/black guide colors`
      );
    }
  }
});

test('INV-15: all resize handles (.handleDot) share a single 8px idle size and zero idle box-shadow halo', () => {
  const handleDot = extractCssBlock(WORKSPACE_CSS, '.handleDot');
  assert.match(handleDot, /width:\s*8px;/);
  assert.match(handleDot, /height:\s*8px;/);
  assert.match(handleDot, /box-shadow:\s*none;/);
});

test('INV-17 & INV-24: moveAnchor sits outside the top outline and clear of the north handle', () => {
  const moveAnchor = extractCssBlock(WORKSPACE_CSS, '.moveAnchor');
  assert.equal(/top:\s*0\s*;/.test(moveAnchor), false, '.moveAnchor must not sit on top: 0 straddling the outline');
  assert.match(moveAnchor, /bottom:\s*calc\(100%\s*\+/);
  assert.match(WORKSPACE_CSS, /\.moveAnchor\[data-move-placement=['"]below['"]\]/);
});

test('INV-18: resolveRenderedScale prefers actual DOM iframe scale so short-edge handles suppress accurately', () => {
  // When view=full does not scale the iframe DOM (renderedWidth === layoutWidth), logical zoom=2 must not inflate screen height
  const actualScale = resolveRenderedScale({ renderedWidth: 1200, layoutWidth: 1200, logicalZoom: 2 });
  assert.equal(actualScale, 1);

  const caps = capabilitiesFor(
    {
      tag: 'a',
      classes: 'inline-flex items-center px-4 h-9 bg-emerald-600',
      computed: { display: 'inline-flex', backgroundColor: 'rgb(5, 150, 105)', parentDisplay: 'flex' },
      rect: { width: 116, height: 36 },
    },
    { zoom: actualScale }
  );
  assert.equal(caps.handles.visible.includes('w'), false, 'w handle must suppress when actual screen height 36 < 40');
  assert.equal(caps.handles.visible.includes('e'), false, 'e handle must suppress when actual screen height 36 < 40');
});
