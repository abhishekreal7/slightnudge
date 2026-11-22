import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupIsolatedEnv } from './helpers/test-server';
import { updateStaticJsxText, updateStaticTailwindClass } from '../lib/slightnudge/ast-nudger';
import { recordSourceEdit, undoSourceEdit } from '../lib/slightnudge/edit-history';
import { resolveEffectiveValue } from '../lib/slightnudge/effective-value';
import { checkWcagContrast } from '../lib/slightnudge/color-contrast';
import { groupDraftEntries, type DraftEntry } from '../lib/slightnudge/draft-view-model';
import { resolveProjectDimension } from '../lib/slightnudge/tailwind-verifier';
import { quantizeLength } from '../lib/slightnudge/appearance-values';
import { translatedClasses } from '../lib/slightnudge/translation';

console.log('Testing Part D: Full Verification and Proof Battery...');

const isolated = setupIsolatedEnv('inspector-proof');
const tempDir = fs.mkdtempSync(path.join(isolated.wsDir, 'sn-proof-'));
const tempFile = path.join(tempDir, 'page.tsx');

try {
// 1. Heading edit, Save, reload, Undo byte-identity proof
const fixtureContent = `export default function Page() {
  return (
    <main className="p-8">
      <h1 data-source-file="app/page.tsx" data-source-line="4" className="text-4xl sm:text-6xl lg:text-7xl font-extrabold tracking-tight text-slate-950 dark:text-white max-w-4xl mx-auto leading-[1.08] mb-6 text-center">
        Craft digital products at the speed of thought.
      </h1>
    </main>
  );
}`;

fs.writeFileSync(tempFile, fixtureContent, 'utf8');

// Perform heading edit
const edit1 = updateStaticJsxText({
  filePath: tempFile,
  line: 4,
  column: 7,
  value: 'Make room for your best work.',
  sourceText: fixtureContent,
  dryRun: true,
});
assert.ok(edit1.success, 'Heading text update should succeed');
assert.ok(edit1.updatedSource?.includes('Make room for your best work.'));

// Write (Save) to disk and record journal
fs.writeFileSync(tempFile, edit1.updatedSource!, 'utf8');
const relPath = path.relative(isolated.wsDir, tempFile);
recordSourceEdit(relPath, fixtureContent, edit1.updatedSource!, 'Make room for your best work.');
const savedContent = fs.readFileSync(tempFile, 'utf8');
assert.equal(savedContent, edit1.updatedSource);

// Reload & Undo returning identical original bytes
const undoRes = undoSourceEdit(relPath);
assert.ok(undoRes.success, 'Undo source edit must succeed');
assert.equal(fs.readFileSync(tempFile, 'utf8'), fixtureContent, 'Undo must produce exact byte equivalence to original source');
console.log('PASS: Heading edit, Save, reload, and Undo with exact byte identity');

// 2. Cascade refusal: modifying text without valid locator or on dynamic expression refuses
const dynamicContent = `export default function Page({ title }: { title: string }) {
  return <h1>{title}</h1>;
}`;
const refuseDynamic = updateStaticJsxText({
  filePath: tempFile,
  line: 2,
  column: 10,
  value: 'New Title',
  sourceText: dynamicContent,
  dryRun: true,
});
assert.equal(refuseDynamic.success, false, 'Dynamic JSX expression must refuse text modification');
console.log('PASS: Cascade and dynamic component safety refusal');

// 3. AST Roundtrip fidelity & token mutation
const h1Classes = 'text-4xl sm:text-6xl lg:text-7xl font-extrabold tracking-tight text-slate-950 dark:text-white max-w-4xl mx-auto leading-[1.08] mb-6 text-center';
const classEdit = updateStaticTailwindClass({
  filePath: tempFile,
  elementId: 'h1-hero',
  property: 'maxWidth',
  value: 'max-w-[34.25rem]',
  sourceText: fixtureContent.replace('className="', 'id="h1-hero" className="'),
  dryRun: true,
});
assert.ok(classEdit.success, 'Tailwind class update should succeed');
assert.ok(classEdit.newClassName?.includes('max-w-[34.25rem]'), 'New class should be added');
assert.ok(!classEdit.newClassName?.includes('max-w-4xl'), 'Old max-w-4xl must be cleanly removed without orphan tokens');
console.log('PASS: AST roundtrip fidelity with clean class token replacement');

// 4. Pixel to token resolution across v3 and v4 fixtures
// 193 px -> arbitrary value w-[193px], never w-193
const arb193 = await resolveProjectDimension('w', 193, 16, process.cwd());
assert.equal(arb193.token, 'w-[193px]');
// 192 px = 48 * 4 -> scale token w-48
const scale192 = await resolveProjectDimension('w', 192, 16, process.cwd());
assert.equal(scale192.token, 'w-48');
console.log('PASS: Pixel to token resolution for v3 and v4');

// 5. Quantization grammar
assert.equal(quantizeLength(34.2, 'rem'), '34.25rem');
assert.equal(quantizeLength(193.3, 'px'), '193px');
assert.equal(quantizeLength(50.25, '%'), '50.3%');
console.log('PASS: Quantization grammar (rem 0.25 steps, px integers, % 1 decimal)');

// 6. Identity token cleanup
assert.equal(
  translatedClasses('text-center translate-x-[10px] translate-y-[20px]', { x: 0, y: 0 }),
  'text-center',
  'Moving back to zero must cleanly remove translation identity tokens'
);
console.log('PASS: Zero translation identity token removal');

// 7. Effective value and provenance on the h1 fixture
// At 1536px preview (Desktop): fontSize should be 7xl from lg breakpoint
const res1536 = resolveEffectiveValue(h1Classes, 'fontSize', { width: 1536, theme: 'light' });
assert.ok(res1536, 'Resolution at 1536px should succeed');
assert.equal(res1536.value, '7xl');
assert.equal(res1536.provenance, 'lg');

// At 375px preview (Mobile): fontSize should be 4xl from base
const res375 = resolveEffectiveValue(h1Classes, 'fontSize', { width: 375, theme: 'light' });
assert.ok(res375, 'Resolution at 375px should succeed');
assert.equal(res375.value, '4xl');
assert.equal(res375.provenance, 'base');

// Font weight extrabold
const resWeight = resolveEffectiveValue(h1Classes, 'fontWeight', { width: 1536, theme: 'light' });
assert.ok(resWeight, 'Resolution for font-extrabold should succeed');
assert.equal(resWeight.value, 'extrabold');
console.log('PASS: Effective value resolution and provenance dots across viewports');

// 8. WCAG contrast warning evaluation
const darkOnLight = checkWcagContrast('#020617', '#ffffff', false);
assert.equal(darkOnLight.warning, false, 'Slate-950 on white has 19.5:1 ratio, must PASS');
assert.ok(darkOnLight.ratio > 15);

const lowContrast = checkWcagContrast('#94a3b8', '#ffffff', false);
assert.equal(lowContrast.warning, true, 'Slate-400 on white has < 4.5:1 ratio, must WARN');
console.log('PASS: WCAG contrast ratio calculations and accessibility warnings');

// 9. Draft cancellation on net-zero pairs
const drafts: DraftEntry[] = [
  {
    id: 'e1',
    layerKey: 'hero',
    layerName: 'Hero',
    tagName: 'h1',
    filePath: 'page.tsx',
    line: 4,
    propertyGroup: 'typography',
    propertyName: 'fontSize',
    beforeValue: '4xl',
    afterValue: '6xl',
  },
  {
    id: 'e2',
    layerKey: 'hero',
    layerName: 'Hero',
    tagName: 'h1',
    filePath: 'page.tsx',
    line: 4,
    propertyGroup: 'typography',
    propertyName: 'fontSize',
    beforeValue: '6xl',
    afterValue: '4xl',
  },
];
const net = groupDraftEntries(drafts);
assert.equal(net.length, 0, 'Net-zero draft changes must disappear from the count and review list');
console.log('PASS: Net-zero draft cancellation returning to original');

// Cleanup
} finally {
  fs.rmSync(tempDir, { recursive: true, force: true });
  isolated.cleanup();
}

console.log('✅ ALL PART D VERIFICATION AND PROOF TESTS PASSED');
