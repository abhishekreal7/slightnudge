import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { reorderElement, updateStaticTailwindClass } from '../lib/slightnudge/ast-nudger';
import { admitGesture, describeGesture, type CommitGesture } from '../lib/editor/geometry/gesture-admission';
import type { CssDisplay, CssPosition, FlexDirection, FlexWrap } from '../lib/editor/geometry/types';

const editor = readFileSync('components/slightnudge/EditorWorkspace.tsx', 'utf8');
assert.match(editor, /Copy prompt for your AI tool/, 'a refused gesture needs an explicit handoff');
const rect = { left: 0, top: 0, width: 384, height: 40 };
const filePath = resolve('fixtures/1-plain-static.tsx');
const untouched = readFileSync(filePath);
const element = { filePath, line: 1, name: 'Selected card', tag: 'div' };
const target = '<div id="target" className="max-w-sm  p-2 text-left">First</div>';
const sibling = '<div id="sibling">Second</div>';
const destination = 'fixture.tsx:7';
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
    parent: { display: fixture.display, position: 'static' as const, rect: { ...rect, width: 640 }, direction: fixture.rtl ? 'rtl' as const : 'ltr' as const, flexDirection: fixture.flexDirection, flexWrap: fixture.flexWrap },
    child: { display: fixture.child ?? 'block' as const, position: fixture.position ?? 'static' as const, rect, index: 0 },
    siblings: [{ display: 'block' as const, position: 'static' as const, rect, index: 0 }, { display: 'block' as const, position: 'static' as const, rect: { ...rect, top: 60 }, index: 1 }],
    transformed: fixture.transformed,
  };
  const sourceText = `export default function Page() { return <main data-layout="${fixture.name}">${target}${sibling}</main>; }`;
  const cases: { operation: CommitGesture; accepts: boolean; intent: string }[] = [
    { operation: { kind: 'move', x: 0, y: 50 }, accepts: false, intent: 'move by 0 pixels horizontally and 50 pixels vertically' },
    { operation: { kind: 'resize', width: 448 }, accepts: ['block', 'absolute', 'fixed', 'RTL'].includes(fixture.name), intent: 'resize to 448 pixels wide' },
    { operation: { kind: 'reorder', index: 1 }, accepts: ['block', 'flex row', 'flex column', 'wrap', 'reverse', 'RTL'].includes(fixture.name), intent: 'reorder to sibling position 2' },
    { operation: { kind: 'reparent' }, accepts: false, intent: 'move into the container at ' + destination },
  ];
  for (const { operation, accepts, intent } of cases) {
    const decision = admitGesture(layout, operation);
    const label = `${fixture.name}: ${operation.kind}`;
    assert.equal(decision.ok, accepts, label);
    if (!decision.ok) {
      assert.ok(decision.reason, label);
      const prompt = describeGesture(operation, element, layout.parent, undefined, destination);
      assert.ok(prompt.includes(intent), label);
      assert.ok(prompt.includes('Selected card (div)'), label);
      assert.ok(prompt.includes('in the ' + fixture.display), label);
      if (fixture.flexDirection) assert.ok(prompt.includes(fixture.flexDirection), label);
      if (fixture.flexWrap) assert.ok(prompt.includes(fixture.flexWrap), label);
      if (fixture.rtl) assert.ok(prompt.includes('RTL'), label);
    } else if (operation.kind === 'resize') {
      const edit = updateStaticTailwindClass({ filePath, sourceText, elementId: 'target', property: 'maxWidth', value: 'max-w-md', dryRun: true });
      assert.equal(edit.updatedSource, sourceText.replace('max-w-sm', 'max-w-md'), label);
    } else if (operation.kind === 'reorder') {
      const edit = reorderElement({ filePath, sourceText, elementId: 'target', targetIndex: operation.index, dryRun: true });
      assert.equal(edit.updatedSource, sourceText.replace(target + sibling, sibling + target), label);
    } else {
      assert.fail('No exact source expectation for ' + label);
    }
    assert.deepEqual(readFileSync(filePath), untouched, label);
  }
}
console.log('PASS exact source proposals or copyable refusals for 13 layouts × 4 operations');
