import assert from 'node:assert/strict';
import { fromPixels, planResize, resolveSize, resizeRangeScopes } from '../lib/editor/geometry/resize-plan';
import { updateStaticTailwindClass } from '../lib/slightnudge/ast-nudger';

const env = { rem: 20, percent: 600, vw: 1200, vh: 800 };
const text = planResize('mx-auto max-w-[64%] rounded-lg', 'p', 'block', '');
assert.deepEqual(Object.keys(text).sort(), ['e', 'w']);
assert.equal(text.e?.centered, true);
assert.deepEqual(resolveSize(text.e!, 300, env), { value: 'max-w-1/2', css: '50%' });
assert.equal(resolveSize(text.e!, 300, env, true)?.value, 'max-w-[50%]');
assert.equal(fromPixels(200, '%', { ...env, percent: undefined }), undefined);
assert.equal(fromPixels(200, 'vh', env), 25);
const flex = planResize('basis-[20rem]', 'div', 'block', 'md', 'flex', 'row');
assert.equal(flex.e?.property, 'flexBasis');
assert.equal(flex.s?.property, 'minHeight');
assert.equal(planResize('h-[40vh]', 'section', 'block', '').s?.property, 'height');
assert.equal(planResize('w-1/2', 'img', 'block', '').se?.ratioLocked, true);
assert.deepEqual(planResize('', 'span', 'inline', ''), {});

// Truthful handles and typed property dispatch
const block = planResize('rounded-lg p-4', 'div', 'block', '');
assert.equal(block.e?.property, 'width');
assert.equal(block.s?.property, 'minHeight');
assert.equal(block.se?.secondary?.property, 'minHeight');

const heading = planResize('text-xl font-bold', 'h1', 'block', '');
assert.deepEqual(Object.keys(heading).sort(), ['e']);
assert.equal(heading.e?.property, 'width');
assert.equal(heading.s, undefined);
assert.equal(heading.se, undefined);

const constrainedText = planResize('max-w-md text-slate-700', 'p', 'block', '');
assert.deepEqual(Object.keys(constrainedText).sort(), ['e']);
assert.equal(constrainedText.e?.property, 'maxWidth');
assert.equal(constrainedText.s, undefined);

const centeredBlock = planResize('mx-auto w-64', 'div', 'block', '');
assert.equal(centeredBlock.e?.centered, true);
assert.equal(centeredBlock.w?.centered, true);
assert.equal(centeredBlock.e?.property, 'width');
assert.equal(centeredBlock.w?.property, 'width');

const rightBlock = planResize('ml-auto w-64', 'div', 'block', '');
assert.equal(rightBlock.e, undefined);
assert.equal(rightBlock.w?.property, 'width');
assert.equal(rightBlock.sw?.property, 'width');
const scopes = resizeRangeScopes([{ name: 'md', minWidth: 768, media: '(width >= 48rem)' }, { name: 'lg', minWidth: 1024, media: '(width >= 64rem)' }]);
assert.equal(scopes[1].name, 'md:max-lg');
for (const [property, original, next] of [
  ['maxWidth', 'max-w-[64%]', 'max-w-1/2'],
  ['height', 'h-[40vh]', 'h-[45vh]'],
  ['minHeight', 'min-h-[10rem]', 'min-h-[12rem]'],
  ['flexBasis', 'basis-[20rem]', 'basis-[22rem]'],
  ['gridTemplateColumns', 'grid-cols-2', 'grid-cols-[0.75fr_1.25fr]'],
  ['gridRow', 'row-span-2', 'row-span-3'],
  ['paddingLeft', 'pl-2', 'pl-4'],
  ['marginRight', 'mr-4', 'mr-[1.375rem]'],
  ['aspectRatio', 'aspect-video', 'aspect-[320/200]'],
] as const) {
  const source = 'export default () => <div id="target" className="rounded-lg  ' + original + '  md:max-lg:' + original + ' shadow-sm"/>';
  const edit = updateStaticTailwindClass({ filePath: 'fixture.tsx', sourceText: source, elementId: 'target', property, value: next, breakpoint: 'md:max-lg', verifiedResponsiveScope: true, dryRun: true });
  assert.equal(edit.updatedSource, source.replace('md:max-lg:' + original, 'md:max-lg:' + next), property);
}
console.log('PASS resize plans, relative units, responsive scopes and scoped source span edits');
