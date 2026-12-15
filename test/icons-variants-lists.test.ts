import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { inspectIconSource, updateIconSource, updateMaterialSymbolSource } from '../lib/slightnudge/icon-source';
import { inspectVariantProps, updateVariantProp } from '../lib/slightnudge/component-props';
import { inspectListData, updateListData } from '../lib/slightnudge/list-data';

const root = process.cwd();
const require = createRequire(import.meta.url);
const nextLoader = require(path.join(root, 'lib/slightnudge/next-source-loader.cjs'));

// 1. Heroicons, Radix UI Icons, and Material Symbols inspection and updates.
const heroOutlineSource = [
  `import { AcademicCapIcon } from '@heroicons/react/24/outline';`,
  `export function HeroBadge() { return <AcademicCapIcon width={20} height={20} stroke="#0f172a" />; }`,
].join('\n');
const heroInfo = inspectIconSource({ sourceText: heroOutlineSource, line: 2, column: 38 });
assert.equal(heroInfo.provider, 'heroicons');
assert.equal(heroInfo.fields.size.editable, true);
assert.equal(heroInfo.fields.strokeWidth.editable, true);
assert.equal(heroInfo.fields.color.editable, true);
const resizedHero = updateIconSource({ sourceText: heroOutlineSource, line: 2, column: 38, property: 'size', value: '28' });
assert.match(resizedHero.after, /width=\{28\} height=\{28\}/);

const radixSource = [
  `import { CheckIcon } from '@radix-ui/react-icons';`,
  `export function RadixCheck() { return <CheckIcon width={16} height={16} color="#16a34a" />; }`,
].join('\n');
const radixInfo = inspectIconSource({ sourceText: radixSource, line: 2, column: 39 });
assert.equal(radixInfo.provider, 'radix');
assert.equal(radixInfo.fields.size.editable, true);
assert.equal(radixInfo.fields.strokeWidth.editable, false);

const materialSource = [
  `export function NavHome() { return <span className="material-symbols-outlined text-lg">home</span>; }`,
].join('\n');
const materialInfo = inspectIconSource({ sourceText: materialSource, line: 1, column: 36 });
assert.equal(materialInfo.provider, 'material-symbols');
assert.equal(materialInfo.replacement.editable, true);
assert.equal(materialInfo.replacement.name, 'home');
const updatedMaterial = updateMaterialSymbolSource({ sourceText: materialSource, line: 1, column: 36, name: 'search_insights' });
assert.match(updatedMaterial.after, />search_insights<\/span>/);

// 2. Source loader instrumentation marks Heroicons & Radix icons with data-source-file.
const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'sn-icons-loader-'));
try {
  const iconFile = path.join(temp, 'app/Icons.tsx');
  await fs.mkdir(path.dirname(iconFile), { recursive: true });
  await fs.writeFile(iconFile, radixSource);
  const marked = nextLoader.call({
    getOptions: () => ({ development: true, root: temp }),
    resourcePath: iconFile,
    addDependency() {},
  }, radixSource);
  assert.match(marked, /<CheckIcon data-source-file="app\/Icons\.tsx"/);
} finally {
  await fs.rm(temp, { recursive: true, force: true });
}

// 3. Component variant union prop inspection & safe switching.
const variantSource = [
  `interface PillProps { variant?: 'primary' | 'outline' | 'ghost'; size?: 'sm' | 'md'; label: string }`,
  `function Pill({ variant = 'primary', size = 'sm', label }: PillProps) { return <span data-v={variant} data-s={size}>{label}</span>; }`,
  `export function Row() { return <Pill variant="outline" label="New" />; }`,
].join('\n');
const variantInfo = inspectVariantProps({ sourceText: variantSource, line: 3, column: 32 });
assert.equal(variantInfo.component, 'Pill');
const vField = variantInfo.variants.find(item => item.name === 'variant');
const sField = variantInfo.variants.find(item => item.name === 'size');
assert.deepEqual(vField?.options, ['primary', 'outline', 'ghost']);
assert.equal(vField?.value, 'outline');
assert.deepEqual(sField?.options, ['sm', 'md']);
const swappedVariant = updateVariantProp({ sourceText: variantSource, line: 3, column: 32, property: 'variant', value: 'ghost' });
assert.match(swappedVariant.after, /variant="ghost"/);
const addedSize = updateVariantProp({ sourceText: swappedVariant.after, line: 3, column: 32, property: 'size', value: 'md' });
assert.match(addedSize.after, /size="md"/);
assert.throws(() => updateVariantProp({ sourceText: variantSource, line: 3, column: 32, property: 'variant', value: 'invalid' }), /allowed variant values/);

// 4. Typed / satisfies / as-const array list-data editing.
const typedListSource = [
  `type Feature = { id: string; title: string };`,
  `const FEATURES = [`,
  `  { id: 'f1', title: 'Instant source map' },`,
  `  { id: 'f2', title: 'Zero CSS bloat' },`,
  `] satisfies Feature[];`,
  `export function FeatureList() {`,
  `  return <ul>{FEATURES.map((item, idx) => <li key={item.id}><h3>{item.title}</h3></li>)}</ul>;`,
  `}`,
].join('\n');
const listInfo = inspectListData({ filePath: 'FeatureList.tsx', source: typedListSource, line: 7, column: 61, tagName: 'h3', itemIndex: 1, itemVariant: 0 });
assert.equal(listInfo?.value, 'Zero CSS bloat');
const listUpdated = updateListData({
  filePath: 'FeatureList.tsx',
  source: typedListSource,
  line: 7,
  column: 61,
  tagName: 'h3',
  itemIndex: 1,
  itemVariant: 0,
  expectedText: 'Zero CSS bloat',
  value: 'Exact AST diffing',
});
assert.match(listUpdated.after, /'Exact AST diffing'|"Exact AST diffing"/);

console.log('PASS icons (Heroicons, Radix, Material Symbols), component variant props, and typed/satisfies list data');
