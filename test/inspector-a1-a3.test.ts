import assert from 'node:assert/strict';
import { snapshot, assertUnchanged } from './helpers/real-state';
import { resolveProjectDimension } from '../lib/slightnudge/tailwind-verifier';
import { quantizeLength, isDimensionLength } from '../lib/slightnudge/appearance-values';
import { updateStaticTailwindClass } from '../lib/slightnudge/ast-nudger';
import { translatedClasses, readTranslation } from '../lib/slightnudge/translation';

const protectedBefore = snapshot();

async function run() {
  try {
    // A2: Quantization grammar tests
    console.log('Testing A2: Quantization grammar...');
    assert.equal(quantizeLength(193.3, 'px'), '193px');
    assert.equal(quantizeLength(34.2, 'rem'), '34.25rem');
    assert.equal(quantizeLength(34.12, 'rem'), '34rem');
    assert.equal(quantizeLength(34.13, 'rem'), '34.25rem');
    assert.equal(quantizeLength(33.333, '%'), '33.3%');
    assert.throws(() => quantizeLength(Infinity, 'px'));
    assert.throws(() => quantizeLength(-Infinity, 'px'));

    assert.equal(isDimensionLength('w-[193px]', 'w'), true);
    assert.equal(isDimensionLength('w-[193.3px]', 'w'), false); // Must be integer px
    assert.equal(isDimensionLength('max-w-[34.25rem]', 'max-w'), true);
    assert.equal(isDimensionLength('max-w-[34.2rem]', 'max-w'), false); // Must be 0.25rem step
    assert.equal(isDimensionLength('w-[50%]', 'w'), true);
    assert.equal(isDimensionLength('w-[50.5%]', 'w'), true);
    assert.equal(isDimensionLength('w-[50.55%]', 'w'), false); // Must be 1 decimal place

    // A1: Pixel to token resolution
    console.log('Testing A1: Pixel to token resolution (scale vs arbitrary)...');
    // Never emit w-N with N equal to pixel count!
    // 192px is scale token (48 * 4px = 192px)
    const scale192 = await resolveProjectDimension('w', 192, 16, process.cwd());
    assert.equal(scale192.token, 'w-48');
    assert.equal(scale192.pixels, 192);

    // 192.4px is within 0.5px of 192px -> scale token w-48
    const scaleNear = await resolveProjectDimension('w', 192.4, 16, process.cwd());
    assert.equal(scaleNear.token, 'w-48');
    assert.equal(scaleNear.pixels, 192);

    // 193px is NOT on scale -> arbitrary w-[193px], NEVER w-193!
    const arb193 = await resolveProjectDimension('w', 193, 16, process.cwd());
    assert.equal(arb193.token, 'w-[193px]');
    assert.notEqual(arb193.token, 'w-193', 'CRITICAL: Must NEVER emit w-N with N equal to pixel count!');
    assert.equal(arb193.pixels, 193);

    // Parametrized widths & heights
    for (const [pixels, expectedSuffix] of [
      [0, '0'],
      [4, '1'],
      [8, '2'],
      [12, '3'],
      [16, '4'],
      [20, '5'],
      [24, '6'],
      [32, '8'],
      [48, '12'],
      [64, '16'],
      [96, '24'],
      [128, '32'],
      [160, '40'],
      [192, '48'],
      [193, '[193px]'],
      [200, '50'], // in v4 default scale 50 = 200px (50*4)
      [201, '[201px]'],
      [512, '128'],
    ] as const) {
      for (const prefix of ['w', 'h'] as const) {
        const resolved = await resolveProjectDimension(prefix, pixels, 16, process.cwd());
        const expectedToken = `${prefix}-${expectedSuffix}`;
        assert.equal(resolved.token, expectedToken, `Expected ${expectedToken} for ${pixels}px on ${prefix}`);
      }
    }

    // AST updates for arbitrary and scale widths
    console.log('Testing AST updates for arbitrary and scale widths...');
    for (const [before, after] of [['w-48', 'w-[193px]'], ['w-[193px]', 'w-48']] as const) {
      const original = '<h1 className="text-4xl ' + before + ' lg:w-96">Title</h1>\r\n';
      const result = updateStaticTailwindClass({
        sourceText: original,
        filePath: 'fixture.tsx',
        line: 1,
        column: 1,
        property: 'width',
        value: after,
        dryRun: true,
      });
      assert.equal(result.success, true);
      assert.equal(result.updatedSource, original.replace(before, after));
    }

    // A3: No-op and identity token prevention
    console.log('Testing A3: No-op translation / identity tokens...');
    // Initial move to (24, 16)
    const moved = translatedClasses('text-xl font-bold', { x: 24, y: 16 });
    assert.ok(moved.includes('translate-x-[24px]'));
    assert.ok(moved.includes('translate-y-[16px]'));

    // Move back to (0, 0): Must NOT leave translate-x-[0px] or translate-y-[0px]
    const backToZero = translatedClasses(moved, { x: 0, y: 0 });
    assert.equal(backToZero.includes('translate-x-[0px]'), false, 'Must not leave translate-x-[0px] identity token');
    assert.equal(backToZero.includes('translate-y-[0px]'), false, 'Must not leave translate-y-[0px] identity token');
    assert.equal(backToZero, 'text-xl font-bold', 'Moving back to (0,0) must restore original classes');

    // Authored translation (e.g. translate-x-[0px] originally in source) must be preserved if authored
    const authoredZero = 'text-xl translate-x-[0px] font-bold';
    const keptAuthored = translatedClasses(authoredZero, { x: 0, y: 0 }, true);
    // If not authored, zero translation removes the tokens
    const removedUnauthored = translatedClasses('text-xl translate-x-[24px]', { x: 0, y: 0 });
    assert.equal(removedUnauthored, 'text-xl');

    console.log('✅ ALL A1-A3 TESTS PASSED');
  } finally {
    assertUnchanged(protectedBefore, snapshot());
  }
}

run().catch((err) => {
  console.error('RAW FAILURE:', err);
  process.exit(1);
});
