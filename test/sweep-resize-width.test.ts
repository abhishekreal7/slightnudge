import assert from 'node:assert/strict';
import { test } from 'node:test';
import { updateStaticTailwindClass, updateStaticClassToken, insertElement } from '../lib/slightnudge/ast-nudger';
import { customFontFamilyUtility, isValidFontFamilyUtility, googleFontsStylesheetUrlForUtility } from '../lib/slightnudge/typography-presets';
import { matchPropertyToken, SURFACE_STYLE_PRESETS, HOVER_MOTION_PRESETS } from '../lib/slightnudge/surface-presets';
import { extractStyleChangesFromClasses } from '../lib/slightnudge/style-clipboard';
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

test('Precision resize mutation: inline-flex/w-fit use explicit width while flow text preserves maxWidth', () => {
  const inlineButton = resolveHorizontalResizeMutation(
    'inline-flex items-center gap-2 px-6 py-3.5 rounded-xl bg-emerald-600 text-white',
    320,
    16,
    undefined,
    { display: 'inline-flex', tag: 'a', isText: false }
  );
  assert.equal(inlineButton.property, 'width');
  assert.equal(inlineButton.value, 'w-[320px]');

  const fitBlock = resolveHorizontalResizeMutation('w-fit px-4 py-2 rounded-lg', 260, 16, undefined, {
    display: 'block',
    tag: 'div',
    isText: false,
  });
  assert.equal(fitBlock.property, 'width');
  assert.equal(fitBlock.value, 'w-[260px]');

  const inlinePillWithMaxW = resolveHorizontalResizeMutation(
    'inline-flex items-center max-w-sm rounded-full px-3',
    220,
    16,
    undefined,
    { display: 'inline-flex', tag: 'div', isText: false }
  );
  assert.equal(inlinePillWithMaxW.property, 'maxWidth');
  assert.equal(inlinePillWithMaxW.value, 'max-w-[220px]');

  // CSS Flexbox blockifies inline-flex children to display: flex
  const flexBlockifiedCta = resolveHorizontalResizeMutation(
    'inline-flex items-center gap-2 px-6 py-3.5 rounded-xl bg-emerald-600',
    340,
    16,
    undefined,
    { display: 'flex', parentDisplay: 'flex', tag: 'a', isText: false }
  );
  assert.equal(flexBlockifiedCta.property, 'width');
  assert.equal(flexBlockifiedCta.value, 'w-[340px]');
});

test('Paste Styles helper extracts visual tokens cleanly and respects typography toggle', () => {
  const classes = 'inline-flex items-center px-6 py-3.5 rounded-xl bg-emerald-600 text-white shadow-lg border border-emerald-700 font-[\'Poppins\'] text-lg font-semibold';
  const withType = extractStyleChangesFromClasses(classes, { includeTypography: true });
  const props = Object.fromEntries(withType.changes.map(c => [c.property, c.value]));
  assert.equal(props.backgroundColor, 'bg-emerald-600');
  assert.equal(props.textColor, 'text-white');
  assert.equal(props.borderRadius, 'rounded-xl');
  assert.equal(props.boxShadow, 'shadow-lg');
  assert.equal(props.fontFamily, "font-['Poppins']");
  assert.equal(props.fontSize, 'text-lg');
  assert.equal(props.fontWeight, 'font-semibold');
  assert.ok(withType.fontUrl?.includes('Poppins'));

  const boxOnly = extractStyleChangesFromClasses(classes, { includeTypography: false });
  assert.equal(boxOnly.changes.some(c => c.property === 'fontSize' || c.property === 'fontFamily'), false);
  assert.equal(boxOnly.fontUrl, undefined);
});

test('AST updateStaticClassToken adds and removes raw utilities and refuses dynamic className', () => {
  const source =
    'export default function Card() {\n  return <div id="box" className="p-4 bg-white rounded-lg">Hi</div>;\n}\n';
  const added = updateStaticClassToken({
    filePath: 'Card.tsx',
    sourceText: source,
    elementId: 'box',
    operation: 'add',
    token: 'tracking-wide',
    dryRun: true,
  });
  assert.equal(added.success, true, `${added.reason ?? ''}`);
  assert.equal(added.newToken, 'tracking-wide');
  assert.equal(added.newClassName, 'p-4 bg-white rounded-lg tracking-wide');

  const duplicate = updateStaticClassToken({
    filePath: 'Card.tsx',
    sourceText: added.updatedSource,
    elementId: 'box',
    operation: 'add',
    token: 'tracking-wide',
    dryRun: true,
  });
  assert.equal(duplicate.success, true);
  assert.equal(duplicate.oldToken, 'tracking-wide');
  assert.equal(duplicate.oldClassName, duplicate.newClassName);

  const removed = updateStaticClassToken({
    filePath: 'Card.tsx',
    sourceText: added.updatedSource,
    elementId: 'box',
    operation: 'remove',
    token: 'tracking-wide',
    dryRun: true,
  });
  assert.equal(removed.success, true, `${removed.reason ?? ''}`);
  assert.equal(removed.newClassName, 'p-4 bg-white rounded-lg');

  const dynSource =
    'export default function Card({ cls }: { cls: string }) {\n  return <div id="box" className={cls}>Hi</div>;\n}\n';
  const dynRefused = updateStaticClassToken({
    filePath: 'Card.tsx',
    sourceText: dynSource,
    elementId: 'box',
    operation: 'add',
    token: 'tracking-wide',
    dryRun: true,
  });
  assert.equal(dynRefused.success, false);
});

test('AST insertElement inserts inside containers or after leaf siblings and refuses unsafe parents', () => {
  const containerSource =
    'export default function Page() {\n  return <section id="sec" className="p-8">\n    <h1 id="title" className="text-3xl">Hello</h1>\n  </section>;\n}\n';
  const insideContainer = insertElement({
    filePath: 'Page.tsx',
    sourceText: containerSource,
    elementId: 'sec',
    presetId: 'paragraph',
    dryRun: true,
  });
  assert.equal(insideContainer.success, true, `${insideContainer.reason ?? ''}`);
  assert.equal(insideContainer.insertedTag, 'p');
  assert.match(insideContainer.updatedSource || '', /Write supporting copy clearly here\./);

  const afterSibling = insertElement({
    filePath: 'Page.tsx',
    sourceText: containerSource,
    elementId: 'title',
    presetId: 'button',
    dryRun: true,
  });
  assert.equal(afterSibling.success, true, `${afterSibling.reason ?? ''}`);
  assert.equal(afterSibling.insertedTag, 'button');
  assert.match(afterSibling.updatedSource || '', /<h1 id="title"[\s\S]*<\/h1>\s*<button/);

  const loopSource =
    'export default function List() {\n  return <div id="wrap">{["a", "b"].map((item) => <p key={item} id="row">{item}</p>)}</div>;\n}\n';
  const refused = insertElement({
    filePath: 'List.tsx',
    sourceText: loopSource,
    elementId: 'row',
    presetId: 'paragraph',
    dryRun: true,
  });
  assert.equal(refused.success, false);
});

test('Multi-selection capabilities keep handles suppressed while enabling batch style tools', () => {
  const caps = capabilitiesFor(
    { tag: 'div', rect: { width: 240, height: 120 }, computed: { display: 'flex' } },
    { multiSelectedCount: 2, usesDrafts: true }
  );
  assert.equal(caps.archetype, 'multi-selection');
  assert.deepEqual(caps.handles.visible, []);
  assert.equal(caps.handles.radiusGrip.visible, false);
  assert.equal(caps.move.anchorVisible, false);
  assert.equal(caps.inspector.tools.colors.enabled, true);
  assert.equal(caps.inspector.tools.borders.enabled, true);
  assert.equal(caps.inspector.tools.effects.enabled, true);
  assert.equal(caps.inspector.tools.spacing.enabled, true);
  assert.equal(caps.inspector.controls.backgroundColor.enabled, true);
  assert.equal(caps.inspector.controls.borderRadius.enabled, true);
});
