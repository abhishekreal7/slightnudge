import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { CssDisplay, CssPosition, FlexDirection, FlexWrap } from '../lib/editor/geometry/types';

const editor = readFileSync('components/slightnudge/EditorWorkspace.tsx', 'utf8');
assert.match(editor, /Copy prompt for your AI tool/, 'a refused gesture needs an explicit handoff');
const { admitGesture } = await import('../lib/editor/geometry/gesture-admission');
const rect = { left: 0, top: 0, width: 100, height: 40 };
const fixtures: { name: string; display: CssDisplay; child?: CssDisplay; position?: CssPosition; flexDirection?: FlexDirection; flexWrap?: FlexWrap; rtl?: boolean; transformed?: boolean }[] = [
  { name: 'block', display: 'block' }, { name: 'flex row', display: 'flex', flexDirection: 'row' },
  { name: 'flex column', display: 'flex', flexDirection: 'column' }, { name: 'wrap', display: 'flex', flexWrap: 'wrap' },
  { name: 'reverse', display: 'flex', flexDirection: 'row-reverse' }, { name: 'grid', display: 'grid' },
  { name: 'absolute', display: 'block', position: 'absolute' }, { name: 'fixed', display: 'block', position: 'fixed' },
  { name: 'sticky', display: 'block', position: 'sticky' }, { name: 'inline', display: 'block', child: 'inline' },
  { name: 'table', display: 'table' }, { name: 'RTL', display: 'block', rtl: true },
  { name: 'transformed', display: 'block', transformed: true },
];
for (const fixture of fixtures) {
  const layout = {
    parent: { display: fixture.display, position: 'static' as const, rect: { ...rect, width: 300 }, direction: fixture.rtl ? 'rtl' as const : 'ltr' as const, flexDirection: fixture.flexDirection, flexWrap: fixture.flexWrap },
    child: { display: fixture.child ?? 'block' as const, position: fixture.position ?? 'static' as const, rect, index: 0 },
    siblings: [{ display: 'block' as const, position: 'static' as const, rect, index: 0 }, { display: 'block' as const, position: 'static' as const, rect: { ...rect, top: 60 }, index: 1 }],
    transformed: fixture.transformed,
  };
  const results = [
    admitGesture(layout, { kind: 'move', x: 0, y: 50 }),
    admitGesture(layout, { kind: 'resize', width: 120 }),
    admitGesture(layout, { kind: 'reorder', index: 1 }),
    admitGesture(layout, { kind: 'reparent' }),
  ];
  for (const result of results) if (!result.ok) assert.ok(result.reason, fixture.name);
  assert.equal(results[0].ok, false, fixture.name + ': move must not silently write translation');
  assert.equal(results[1].ok, ['block', 'absolute', 'fixed', 'RTL'].includes(fixture.name), fixture.name + ': width');
  assert.equal(results[2].ok, ['block','flex row','flex column','wrap','reverse','RTL'].includes(fixture.name), fixture.name + ': reorder');
  assert.equal(results[3].ok, false, fixture.name + ': unauthored destination');
}
console.log('PASS explicit gesture admission for 13 layouts × 4 operations');

