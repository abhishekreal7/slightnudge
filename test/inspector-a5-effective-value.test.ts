import assert from 'node:assert/strict';
import { snapshot, assertUnchanged } from './helpers/real-state';
import {
  resolveEffectiveValue,
  type ResolutionContext,
} from '../lib/slightnudge/effective-value';

const protectedBefore = snapshot();

async function run() {
  try {
    console.log('Testing A5: Effective value and provenance resolution...');

    const h1Classes =
      'text-4xl sm:text-6xl lg:text-7xl font-extrabold tracking-tight text-slate-950 dark:text-white max-w-4xl mx-auto leading-[1.08] mb-6 text-center translate-x-[0px] translate-y-[16px]';

    // 1. At 1536 px (Desktop / 2xl): size shows 7xl from lg
    const at1536 = resolveEffectiveValue(h1Classes, 'fontSize', { width: 1536, theme: 'light' });
    assert.ok(at1536, 'Should resolve effective font size at 1536px');
    assert.equal(at1536.utility, 'text-7xl');
    assert.equal(at1536.value, '7xl');
    assert.equal(at1536.provenance, 'lg');
    assert.equal(at1536.token, 'lg:text-7xl');

    // 2. At 375 px (Mobile): size shows 4xl from base
    const at375 = resolveEffectiveValue(h1Classes, 'fontSize', { width: 375, theme: 'light' });
    assert.ok(at375, 'Should resolve effective font size at 375px');
    assert.equal(at375.utility, 'text-4xl');
    assert.equal(at375.value, '4xl');
    assert.equal(at375.provenance, 'base');
    assert.equal(at375.token, 'text-4xl');

    // 3. At 768 px (Tablet / md): size shows 6xl from sm
    const at768 = resolveEffectiveValue(h1Classes, 'fontSize', { width: 768, theme: 'light' });
    assert.ok(at768);
    assert.equal(at768.utility, 'text-6xl');
    assert.equal(at768.provenance, 'sm');

    // 4. font-extrabold shows as selected or Custom
    const weightRes = resolveEffectiveValue(h1Classes, 'fontWeight', { width: 1536, theme: 'light' });
    assert.ok(weightRes);
    assert.equal(weightRes.utility, 'font-extrabold');
    assert.equal(weightRes.value, 'extrabold');
    assert.equal(weightRes.provenance, 'base');

    // 5. Theme resolution: dark vs light
    const darkColor = resolveEffectiveValue(h1Classes, 'textColor', { width: 1536, theme: 'dark' });
    assert.ok(darkColor);
    assert.equal(darkColor.utility, 'text-white');
    assert.equal(darkColor.provenance, 'dark');

    const lightColor = resolveEffectiveValue(h1Classes, 'textColor', { width: 1536, theme: 'light' });
    assert.ok(lightColor);
    assert.equal(lightColor.utility, 'text-slate-950');
    assert.equal(lightColor.provenance, 'base');

    // 6. State resolution: hover vs default
    const buttonClasses = 'bg-slate-900 hover:bg-emerald-600 text-white';
    const hoverBg = resolveEffectiveValue(buttonClasses, 'backgroundColor', { width: 1200, state: 'hover' });
    assert.ok(hoverBg);
    assert.equal(hoverBg.utility, 'bg-emerald-600');
    assert.equal(hoverBg.provenance, 'hover');

    const defaultBg = resolveEffectiveValue(buttonClasses, 'backgroundColor', { width: 1200, state: 'default' });
    assert.ok(defaultBg);
    assert.equal(defaultBg.utility, 'bg-slate-900');
    assert.equal(defaultBg.provenance, 'base');

    // 7. Custom pill indicator
    // arbitrary or unusual value like leading-[1.08] is flagged as custom when checked against standard presets
    const leadingRes = resolveEffectiveValue(h1Classes, 'lineHeight', { width: 1536 });
    assert.ok(leadingRes);
    assert.equal(leadingRes.value, '1.08');
    assert.equal(leadingRes.isCustom, true);

    console.log('✅ ALL A5 EFFECTIVE VALUE TESTS PASSED');
  } finally {
    assertUnchanged(protectedBefore, snapshot());
  }
}

run().catch((err) => {
  console.error('RAW FAILURE:', err);
  process.exit(1);
});
