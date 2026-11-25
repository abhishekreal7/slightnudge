import assert from 'node:assert/strict';
import { test } from 'node:test';
import { updateStaticTailwindClass } from '../lib/slightnudge/ast-nudger';
import { resolveHorizontalResizeMutation } from '../components/slightnudge/direct-manipulation-engine';

test('INV-36 & INV-38: width mutation replaces explicit w-* tokens (e.g. w-48 -> w-[240px])', () => {
  const source =
    'export default function Card() {\n  return <div id="card" className="w-48 h-24 rounded-xl bg-white">Card</div>;\n}\n';
  const res = updateStaticTailwindClass({
    filePath: 'Card.tsx',
    sourceText: source,
    elementId: 'card',
    property: 'width',
    value: 'w-[240px]',
    dryRun: true,
  });
  assert.equal(res.success, true, `Expected width update to succeed: ${res.reason}`);
  assert.equal(res.oldToken, 'w-48');
  assert.equal(res.newToken, 'w-[240px]');
  assert.match(res.updatedSource || '', /className="w-\[240px\] h-24 rounded-xl bg-white"/);
});

test('INV-36: resolveHorizontalResizeMutation chooses width for explicit fixed/fraction w-* classes and maxWidth otherwise', () => {
  const fixedW = resolveHorizontalResizeMutation('w-48 h-24 rounded-xl bg-white p-4', 240, 16);
  assert.equal(fixedW.property, 'width');
  assert.equal(fixedW.value, 'w-[240px]');
  assert.equal(fixedW.cssPx, 240);

  const arbitraryW = resolveHorizontalResizeMutation('w-[200px] h-24', 260, 16);
  assert.equal(arbitraryW.property, 'width');
  assert.equal(arbitraryW.value, 'w-[260px]');

  const constrained = resolveHorizontalResizeMutation('w-full max-w-md rounded-xl', 448, 16);
  assert.equal(constrained.property, 'maxWidth');
  assert.equal(constrained.value, 'max-w-md');

  const flowHeading = resolveHorizontalResizeMutation('text-3xl font-semibold', 448, 16);
  assert.equal(flowHeading.property, 'maxWidth');
  assert.equal(flowHeading.value, 'max-w-md');
});
