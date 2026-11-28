import assert from 'node:assert/strict';
import { test } from 'node:test';
import { updateStaticTailwindClass } from '../lib/slightnudge/ast-nudger';
import { customFontFamilyUtility, isValidFontFamilyUtility, googleFontsStylesheetUrlForUtility } from '../lib/slightnudge/typography-presets';
import { matchPropertyToken, SURFACE_STYLE_PRESETS, HOVER_MOTION_PRESETS } from '../lib/slightnudge/surface-presets';
import { appearanceValue } from '../lib/slightnudge/appearance-values';
import { capabilitiesFor } from '../lib/editor/capabilities';
import { parseBorderRadius, replaceScopedUtilityToken } from '../components/slightnudge/selection-style';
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

  const exactMaxW = resolveHorizontalResizeMutation('max-w-4xl text-slate-900', 612, 16);
  assert.equal(exactMaxW.property, 'maxWidth');
  assert.equal(exactMaxW.value, 'max-w-[612px]');
  assert.equal(exactMaxW.cssPx, 612);
});

test('Exact arbitrary fontSize, maxWidth, and borderRadius tokens update cleanly in AST source', () => {
  const source =
    'export default function Hero() {\n  return <h1 id="target" className="text-7xl max-w-4xl rounded-xl">Hi</h1>;\n}\n';
  const maxWRes = updateStaticTailwindClass({
    filePath: 'Hero.tsx',
    sourceText: source,
    elementId: 'target',
    property: 'maxWidth',
    value: 'max-w-[612px]',
    dryRun: true,
  });
  assert.equal(maxWRes.success, true, `${maxWRes.reason ?? ''}`);
  assert.equal(maxWRes.newToken, 'max-w-[612px]');

  const fontRes = updateStaticTailwindClass({
    filePath: 'Hero.tsx',
    sourceText: maxWRes.updatedSource,
    elementId: 'target',
    property: 'fontSize',
    value: 'text-[53px]',
    dryRun: true,
  });
  assert.equal(fontRes.success, true, `${fontRes.reason ?? ''}`);
  assert.equal(fontRes.newToken, 'text-[53px]');

  const radiusRes = updateStaticTailwindClass({
    filePath: 'Hero.tsx',
    sourceText: fontRes.updatedSource,
    elementId: 'target',
    property: 'borderRadius',
    value: 'rounded-[19px]',
    dryRun: true,
  });
  assert.equal(radiusRes.success, true, `${radiusRes.reason ?? ''}`);
  assert.equal(radiusRes.newToken, 'rounded-[19px]');
});

test('Regression: scoped replacement, arbitrary appearance values, shorthand padding, dock swatches, and shared-instance editText', () => {
  const updatedScoped = replaceScopedUtilityToken(
    'text-sm md:text-lg md:border-2 border-slate-200',
    'md',
    tok => /^text-(?:xs|sm|base|lg|xl|[2-9]xl|\[.+\])$/.test(tok),
    'text-[53px]'
  );
  assert.equal(updatedScoped, 'text-sm md:border-2 border-slate-200 md:text-[53px]');

  assert.equal(parseBorderRadius('rounded-[19px]', 200, 100).tl, 19);
  assert.equal(appearanceValue('fontSize', 'text-[53px]'), true);
  assert.equal(appearanceValue('borderRadius', 'rounded-[19px]'), true);
  assert.equal(appearanceValue('lineHeight', 'leading-[1.15]'), true);

  const padSource =
    'export default function Box() {\n  return <div id="box" className="p-4 px-6 bg-white text-slate-900">Hi</div>;\n}\n';
  const padRes = updateStaticTailwindClass({
    filePath: 'Box.tsx',
    sourceText: padSource,
    elementId: 'box',
    property: 'padding',
    value: 'p-8',
    dryRun: true,
  });
  assert.equal(padRes.success, true, `${padRes.reason ?? ''}`);
  assert.match(padRes.updatedSource || '', /px-6/);
  assert.match(padRes.updatedSource || '', /p-8/);

  const swatchRes = updateStaticTailwindClass({
    filePath: 'Box.tsx',
    sourceText: padRes.updatedSource,
    elementId: 'box',
    property: 'backgroundColor',
    value: 'bg-purple-600',
    dryRun: true,
  });
  assert.equal(swatchRes.success, true, `${swatchRes.reason ?? ''}`);

  const sharedCaps = capabilitiesFor(
    { tag: 'h2', instance: 'Card@1', classes: 'text-xl', computed: { fontSize: '20px' }, rect: { width: 200, height: 40 } },
    { usesDrafts: true }
  );
  assert.equal(sharedCaps.ownership, 'shared-instance');
  assert.equal(sharedCaps.toolbar.controls.editText.enabled, true);
});

test('Arbitrary Apple/Google font families and tight tracking update cleanly in AST source', () => {
  const sfDisplay = "font-['SF_Pro_Display',-apple-system,BlinkMacSystemFont,sans-serif]";
  assert.equal(isValidFontFamilyUtility(sfDisplay), true);
  assert.equal(isValidFontFamilyUtility('font-[700]'), false);
  assert.equal(customFontFamilyUtility('Instrument Serif', 'serif'), "font-['Instrument_Serif',serif]");
  assert.match(googleFontsStylesheetUrlForUtility("font-['Instrument_Serif',serif]") || '', /Instrument\+Serif/);
  assert.equal(googleFontsStylesheetUrlForUtility(sfDisplay), null);

  const source = 'export default function Hero() {\n  return <h1 id="t" className="font-sans font-bold tracking-tight">Hi</h1>;\n}\n';
  const fontRes = updateStaticTailwindClass({
    filePath: 'Hero.tsx',
    sourceText: source,
    elementId: 't',
    property: 'fontFamily',
    value: "font-['Instrument_Serif',Georgia,serif]",
    dryRun: true,
  });
  assert.equal(fontRes.success, true, `${fontRes.reason ?? ''}`);
  assert.match(fontRes.updatedSource || '', /font-\['Instrument_Serif',Georgia,serif\]/);
  assert.match(fontRes.updatedSource || '', /font-bold/);

  const trackRes = updateStaticTailwindClass({
    filePath: 'Hero.tsx',
    sourceText: fontRes.updatedSource,
    elementId: 't',
    property: 'letterSpacing',
    value: 'tracking-[-0.03em]',
    dryRun: true,
  });
  assert.equal(trackRes.success, true, `${trackRes.reason ?? ''}`);
  assert.match(trackRes.updatedSource || '', /tracking-\[-0\.03em\]/);
});

test('Full Color Picker hex/opacity, BoxModel per-side/negative margin, Opacity/Blur/Glass, Borders & Positioning in AST', () => {
  let src = 'export default function Card() {\n  return <div id="c" className="bg-white text-slate-900 p-4 rounded-xl">Card</div>;\n}\n';
  const edits: Array<[string, string, string | undefined]> = [
    ['backgroundColor', 'bg-[#16845b]/80', undefined],
    ['textColor', 'text-[#f8fafc]', undefined],
    ['paddingTop', 'pt-[18px]', undefined],
    ['marginTop', '-mt-[2px]', undefined],
    ['marginLeft', 'ml-auto', undefined],
    ['columnGap', 'gap-x-[14px]', undefined],
    ['opacity', 'opacity-85', undefined],
    ['backdropBlur', 'backdrop-blur-xl', undefined],
    ['blur', 'blur-sm', undefined],
    ['roundedTl', 'rounded-tl-[16px]', undefined],
    ['borderTopWidth', 'border-t-2', undefined],
    ['borderStyle', 'border-dashed', undefined],
    ['borderColor', 'border-[#0f172a]/20', undefined],
    ['ringWidth', 'ring-2', undefined],
    ['ringColor', 'ring-[#16845b]/60', undefined],
    ['position', 'sticky', undefined],
    ['zIndex', 'z-30', undefined],
    ['cursor', 'cursor-pointer', undefined],
    ['minWidth', 'min-w-[280px]', undefined],
    ['maxHeight', 'max-h-[420px]', undefined],
    ['scale', 'scale-[1.03]', 'hover'],
  ];

  for (const [property, value, breakpoint] of edits) {
    const res = updateStaticTailwindClass({
      filePath: 'Card.tsx',
      sourceText: src,
      elementId: 'c',
      property: property as never,
      value,
      breakpoint,
      dryRun: true,
    });
    assert.equal(res.success, true, `${property}=${value} failed: ${res.reason}`);
    src = res.updatedSource!;
  }

  assert.match(src, /bg-\[#16845b\]\/80/);
  assert.match(src, /text-\[#f8fafc\]/);
  assert.match(src, /pt-\[18px\]/);
  assert.match(src, /-mt-\[2px\]/);
  assert.match(src, /ml-auto/);
  assert.match(src, /backdrop-blur-xl/);
  assert.match(src, /border-dashed/);
  assert.match(src, /ring-\[#16845b\]\/60/);
  assert.match(src, /sticky/);
  assert.match(src, /z-30/);
  assert.match(src, /hover:scale-\[1\.03\]/);

  // matchPropertyToken never conflates solid bg fills with gradient bg images
  assert.equal(matchPropertyToken('backgroundColor', 'bg-[#16845b]/80'), true);
  assert.equal(matchPropertyToken('backgroundColor', 'bg-[linear-gradient(135deg,#176b55_0%,#5ba5c8_100%)]'), false);
  assert.equal(matchPropertyToken('backgroundImage', 'bg-[linear-gradient(135deg,#176b55_0%,#5ba5c8_100%)]'), true);
  assert.equal(matchPropertyToken('backgroundImage', 'bg-[#16845b]'), false);

  // Verify every Surface & Hover preset applies cleanly to AST
  for (const preset of SURFACE_STYLE_PRESETS) {
    let pSrc = 'export default function P() {\n  return <div id="p" className="p-4">P</div>;\n}\n';
    for (const ch of preset.changes) {
      const r = updateStaticTailwindClass({
        filePath: 'P.tsx',
        sourceText: pSrc,
        elementId: 'p',
        property: ch.property as never,
        value: ch.value,
        dryRun: true,
      });
      assert.equal(r.success, true, `Surface preset ${preset.id} ${ch.property}=${ch.value}: ${r.reason}`);
      pSrc = r.updatedSource!;
    }
  }
  for (const preset of HOVER_MOTION_PRESETS) {
    let hSrc = 'export default function H() {\n  return <button id="h" className="p-2">H</button>;\n}\n';
    for (const ch of preset.changes) {
      const r = updateStaticTailwindClass({
        filePath: 'H.tsx',
        sourceText: hSrc,
        elementId: 'h',
        property: ch.property as never,
        value: ch.value,
        breakpoint: 'hover',
        dryRun: true,
      });
      assert.equal(r.success, true, `Hover preset ${preset.id} ${ch.property}=${ch.value}: ${r.reason}`);
      hSrc = r.updatedSource!;
    }
  }
});
