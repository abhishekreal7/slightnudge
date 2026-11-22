import assert from 'node:assert/strict';
import { snapshot, assertUnchanged } from './helpers/real-state';
import { updateStaticTailwindClass } from '../lib/slightnudge/ast-nudger';
import { calculateContrastRatio, checkWcagContrast } from '../lib/slightnudge/color-contrast';

const protectedBefore = snapshot();

async function run() {
  try {
    console.log('Testing C1 & C2: Missing controls and new capabilities in AST nudger...');

    // 1. Extended font sizes (xs through 9xl)
    const testFontSize = updateStaticTailwindClass({
      sourceText: '<h1 className="text-4xl font-bold">Hello</h1>\n',
      filePath: 'test-h1.tsx',
      line: 1,
      property: 'fontSize',
      value: 'text-8xl',
      dryRun: true,
    });
    assert.equal(testFontSize.success, true);
    assert.ok(testFontSize.updatedSource?.includes('text-8xl'));

    const testFont9xl = updateStaticTailwindClass({
      sourceText: '<h1 className="text-4xl font-bold">Hello</h1>\n',
      filePath: 'test-h1.tsx',
      line: 1,
      property: 'fontSize',
      value: 'text-9xl',
      dryRun: true,
    });
    assert.equal(testFont9xl.success, true);
    assert.ok(testFont9xl.updatedSource?.includes('text-9xl'));

    // 2. Full font weights (thin through black)
    for (const weight of ['font-thin', 'font-extralight', 'font-light', 'font-medium', 'font-semibold', 'font-extrabold', 'font-black']) {
      const res = updateStaticTailwindClass({
        sourceText: '<p className="font-normal text-base">Paragraph</p>\n',
        filePath: 'test-p.tsx',
        line: 1,
        property: 'fontWeight',
        value: weight,
        dryRun: true,
      });
      assert.equal(res.success, true, `Failed to update weight to ${weight}`);
      assert.ok(res.updatedSource?.includes(weight));
    }

    // 3. Height & Max Height
    const testHeight = updateStaticTailwindClass({
      sourceText: '<div className="w-full h-auto">Box</div>\n',
      filePath: 'test-div.tsx',
      line: 1,
      property: 'height',
      value: 'h-[250px]',
      dryRun: true,
    });
    assert.equal(testHeight.success, true);
    assert.ok(testHeight.updatedSource?.includes('h-[250px]'));

    const testMaxHeight = updateStaticTailwindClass({
      sourceText: '<div className="w-full max-h-none">Box</div>\n',
      filePath: 'test-div.tsx',
      line: 1,
      property: 'maxHeight',
      value: 'max-h-screen',
      dryRun: true,
    });
    assert.equal(testMaxHeight.success, true);
    assert.ok(testMaxHeight.updatedSource?.includes('max-h-screen'));

    // 4. Margins (all and per-side)
    const testMb = updateStaticTailwindClass({
      sourceText: '<h1 className="text-4xl mb-6">Heading</h1>\n',
      filePath: 'test-h1.tsx',
      line: 1,
      property: 'marginBottom',
      value: 'mb-8',
      dryRun: true,
    });
    assert.equal(testMb.success, true);
    assert.ok(testMb.updatedSource?.includes('mb-8'));

    const testMt = updateStaticTailwindClass({
      sourceText: '<h1 className="text-4xl mb-6">Heading</h1>\n',
      filePath: 'test-h1.tsx',
      line: 1,
      property: 'marginTop',
      value: 'mt-4',
      dryRun: true,
    });
    assert.equal(testMt.success, true);
    assert.ok(testMt.updatedSource?.includes('mt-4'));

    // 5. Padding per-side
    const testPt = updateStaticTailwindClass({
      sourceText: '<div className="p-4">Box</div>\n',
      filePath: 'test-div.tsx',
      line: 1,
      property: 'paddingTop',
      value: 'pt-8',
      dryRun: true,
    });
    assert.equal(testPt.success, true);
    assert.ok(testPt.updatedSource?.includes('pt-8'));

    // 6. Opacity & Blur
    const testOpacity = updateStaticTailwindClass({
      sourceText: '<div className="bg-slate-900 opacity-100">Box</div>\n',
      filePath: 'test-div.tsx',
      line: 1,
      property: 'opacity',
      value: 'opacity-50',
      dryRun: true,
    });
    assert.equal(testOpacity.success, true);
    assert.ok(testOpacity.updatedSource?.includes('opacity-50'));

    const testBlur = updateStaticTailwindClass({
      sourceText: '<div className="bg-slate-900 blur-none">Box</div>\n',
      filePath: 'test-div.tsx',
      line: 1,
      property: 'blur',
      value: 'blur-md',
      dryRun: true,
    });
    assert.equal(testBlur.success, true);
    assert.ok(testBlur.updatedSource?.includes('blur-md'));

    // 7. C3: Contrast warning calculation
    console.log('Testing C3: WCAG Contrast calculation...');
    // White on slate-900 (#0f172a): ratio ~16:1, passes normal & large
    const highContrast = checkWcagContrast('#ffffff', '#0f172a');
    assert.ok(highContrast.ratio > 15, `Ratio should be >15:1, got ${highContrast.ratio}`);
    assert.equal(highContrast.passesNormal, true);
    assert.equal(highContrast.passesLarge, true);
    assert.equal(highContrast.warning, false);

    // Light gray (#94a3b8) on white (#ffffff): ratio ~2.4:1, fails normal text (< 4.5:1)
    const lowContrast = checkWcagContrast('#94a3b8', '#ffffff');
    assert.ok(lowContrast.ratio < 3.0, `Ratio should be <3:1, got ${lowContrast.ratio}`);
    assert.equal(lowContrast.passesNormal, false);
    assert.equal(lowContrast.warning, true);

    console.log('✅ ALL C1-C3 CONTROLS & CONTRAST TESTS PASSED');
  } finally {
    assertUnchanged(protectedBefore, snapshot());
  }
}

run().catch((err) => {
  console.error('RAW FAILURE:', err);
  process.exit(1);
});
