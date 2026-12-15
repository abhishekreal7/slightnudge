import assert from 'node:assert/strict';
import { SyntaxKind, Project, Node } from 'ts-morph';
import { editableClassLiteral, isConcatenatedClassLiteral, updateStaticClassToken, updateStaticTailwindClass } from '../lib/slightnudge/ast-nudger';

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
const project = new Project({ useInMemoryFileSystem: true });
function concatenates(fragment: string) {
  const file = project.createSourceFile('helper.tsx', fragment, { overwrite: true });
  const attribute = file.getFirstDescendantByKindOrThrow(SyntaxKind.JsxOpeningElement).getAttribute('className');
  return isConcatenatedClassLiteral(editableClassLiteral(Node.isJsxAttribute(attribute) ? attribute.getInitializer() : undefined));
}
const clsx = "import clsx from 'clsx'; function cn(...values: any[]) { return clsx(values); } ";
const conditional = 'export function Card({on}: {on:boolean}) { return <p className={cn("p-4", on && "font-bold")}>Card</p>; }';
assert.equal(concatenates(clsx + conditional), true);
assert.equal(concatenates(clsx + 'cn = (...values) => "fixed"; ' + conditional), false);
assert.equal(concatenates("import { twMerge as cn } from 'tailwind-merge'; " + conditional), false);
console.log('PASS token replacement, append, effect removal, no-op and inverse preserve class spelling and whitespace');

const thumb = '[&::-webkit-slider-thumb]:';
const range = '\uFEFF' + [
  'export default function Range() {',
  '  return <input id="target" type="range" min={0} value={42} onChange={handle} className="appearance-none w-full',
  '    ' + thumb + 'appearance-none  ' + thumb + 'size-5' + '\t' + thumb + 'bg-amber-700" />;',
  '}',
].join('\r\n');
function editThumb(sourceText: string, values: { size?: string; color?: string }) {
  return updateStaticClassToken({ filePath: 'range.tsx', sourceText, dryRun: true, elementId: 'target', operation: 'slider-thumb', values });
}
const resizedThumb = editThumb(range, { color: '#2050df', size: '32' });
assert.ok(resizedThumb.success);
assert.equal(resizedThumb.updatedSource, range.replace(thumb + 'size-5', thumb + 'size-[32px]').replace(thumb + 'bg-amber-700', thumb + 'bg-[#2050df]'));
assert.equal(editThumb(range.replace('type="range"', 'type={inputType}'), { size: '32' }).success, false);
assert.equal(editThumb(range.replace('<input', '<div'), { size: '32' }).success, false);
assert.equal(editThumb(range.replace('w-full', 'w-full hover:' + thumb + 'size-7'), { size: '32' }).success, false);
assert.equal(editThumb(range.replace('w-full', 'w-full ' + thumb + 'hover:size-7'), { size: '32' }).success, false);
assert.equal(editThumb(range.replace('className="', 'className={dynamic || "').replace('" />', '"} />'), { color: '#2050df' }).success, false);
assert.equal(editThumb(range.replace('" />', '" {...props} />'), { color: '#2050df' }).success, false);
console.log('PASS slider thumb edits preserve the literal spelling and refuse unsupported or competing source targets');
