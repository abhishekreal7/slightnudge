import assert from 'node:assert/strict';
import { updateStaticTailwindClass } from '../lib/slightnudge/ast-nudger';

const source = [
  'export default function Page() {',
  "  return <h1 id='heading' /* keep */ className='  font-bold  text-xl\t  underline\r\n    p-4  '>Title</h1>;",
  '}',
].join('\r\n');
function edit(sourceText: string, property: 'fontSize' | 'backgroundImage' | 'width', value: string) {
  const result = updateStaticTailwindClass({ filePath: 'spans.tsx', sourceText, dryRun: true, elementId: 'heading', property, value });
  assert.ok(result.success, JSON.stringify(result));
  return result.updatedSource;
}
const changed = edit(source, 'fontSize', 'text-4xl');
assert.equal(changed, source.replace('text-xl', 'text-4xl'), 'replacement must preserve bytes outside the utility span');
assert.equal(edit(changed!, 'fontSize', 'text-xl'), source);
assert.equal(edit(source, 'fontSize', 'text-xl'), source);
assert.equal(edit(source, 'width', 'w-full'), source.replace('p-4  ', 'p-4 w-full  '));
const gradient = source.replace('font-bold  ', 'bg-gradient-to-r  from-red-500\t to-blue-500   font-bold  ');
assert.equal(edit(gradient, 'backgroundImage', 'bg-none'), gradient.replace('bg-gradient-to-r  from-red-500\t to-blue-500', 'bg-none'));
console.log('PASS token replacement, append, effect removal, no-op and inverse preserve class spelling and whitespace');

