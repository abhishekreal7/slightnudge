import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyMarginInline } from '../components/slightnudge/SlightNudgeOverlay';

function makeMockElement(initialStyle: { marginTop?: string; marginLeft?: string } = {}) {
  const style: Record<string, string> = {
    marginTop: initialStyle.marginTop ?? '',
    marginLeft: initialStyle.marginLeft ?? '',
  };
  return { style } as unknown as HTMLElement;
}

test('INV-01: applyMarginInline does not override responsive margin utilities with base inline margins', () => {
  const el = makeMockElement({ marginTop: '12px', marginLeft: '8px' });
  applyMarginInline(el, 'ml-2 md:ml-4 lg:ml-8 p-4 bg-purple-600');
  assert.equal(el.style.marginLeft, '', 'Responsive md:/lg: margin-left must govern desktop layout rather than inline ml-2');
  assert.equal(el.style.marginTop, '', 'Stale inline marginTop must clear when absent');

  const mtEl = makeMockElement({ marginTop: '4px' });
  applyMarginInline(mtEl, 'mt-2 lg:mt-8 ml-4');
  assert.equal(mtEl.style.marginTop, '', 'Responsive lg:mt-* must not be clobbered by inline mt-2');
  assert.equal(mtEl.style.marginLeft, '16px', 'Non-responsive ml-4 still syncs inline when needed');
});

test('applyMarginInline still applies plain base margin tokens when no responsive override exists', () => {
  const el = makeMockElement();
  applyMarginInline(el, 'mt-3 -ml-2 px-4');
  assert.equal(el.style.marginTop, '12px');
  assert.equal(el.style.marginLeft, '-8px');

  applyMarginInline(el, 'px-4');
  assert.equal(el.style.marginTop, '');
  assert.equal(el.style.marginLeft, '');
});

test('INV-08: EditorWorkspace selection box forwards data-sn-id so shared call-site instances match exact host node', () => {
  const editor = fs.readFileSync(path.join(process.cwd(), 'components/slightnudge/EditorWorkspace.tsx'), 'utf8');
  assert.match(editor, /data-sn-selection-box="true"[\s\S]{0,260}data-sn-id=\{/);

  const canvas = fs.readFileSync(path.join(process.cwd(), 'components/slightnudge/SourceProjectCanvas.tsx'), 'utf8');
  assert.match(canvas, /<div key=\{geometry\.key\} ref=\{selectionBoxRef\}/);
});
