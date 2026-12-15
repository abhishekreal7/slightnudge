import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { updateStaticJsxText, updateStaticJsxTextSpan, updateStaticTailwindClass } from '../lib/slightnudge/ast-nudger';
import { prepareDraftTarget, readRenderableDraft } from '../lib/slightnudge/source-draft';
import { readDraftSource, discardPendingSourceEdit } from '../lib/slightnudge/edit-history';
import { trackFormattedText } from '../lib/slightnudge/formatted-text-edit';

test('formatted native edits preserve untouched runs through repeated words, cross-span changes and undo', () => {
  const original = [
    { text: 'repeat repeat ', className: null }, { text: 'repeat here', className: 'italic' }, { text: ' repeat', className: null },
  ];
  const editor = trackFormattedText(original);
  editor.update('repeat second repeat here repeat', 'insertText', { start: 7, end: 13 });
  assert.deepEqual(editor.segments.map(part => part.text), ['repeat second ', 'repeat here', ' repeat']);
  editor.update('repeat new here repeat', 'insertText', { start: 7, end: 20 });
  assert.deepEqual(editor.segments, [{ text: 'repeat new', className: null }, { text: ' here', className: 'italic' }, { text: ' repeat', className: null }]);
  editor.update('A new heading', 'insertText', { start: 0, end: editor.text.length });
  assert.deepEqual(editor.segments.map(part => part.text), ['A new heading', '', '']);
  editor.update('repeat new here repeat', 'historyUndo');
  assert.equal(editor.segments[1].text, ' here');
  editor.update('A new heading', 'historyRedo');
  assert.equal(editor.segments[1].text, '');
  editor.update(original.map(part => part.text).join(''), 'historyUndo');
  assert.deepEqual(editor.segments, original);
});

test('text insertions on either side of a forced break use the correct line', () => {
  const marker = { text: '', className: null, lineBreak: true } as const;
  const original = [{ text: 'First', className: null }, marker, { text: 'Second', className: null }];
  const editor = trackFormattedText(original);
  editor.update('First!Second', 'insertText', { start: 5, end: 5, beforeBreak: true });
  assert.deepEqual(editor.segments.map(part => part.text), ['First!', '', 'Second']);
  editor.update('First!new Second', 'insertText', { start: 6, end: 6 });
  assert.deepEqual(editor.segments.map(part => part.text), ['First!', '', 'new Second']);
  editor.update('FirstSecond', 'historyUndo');
  assert.deepEqual(editor.segments, original);
});

test('a browser space rewrite outside the selected phrase preserves the original styled runs', () => {
  const original = [{ text: 'Edit ', className: null }, { text: 'these words', className: 'italic' }, { text: ' in place.', className: null }];
  const editor = trackFormattedText(original);
  const browserText = 'Edit our wording\u00a0in place.';
  editor.update(browserText, 'insertText', { start: 5, end: 16 });
  editor.update(browserText, '');
  assert.equal(editor.text, 'Edit our wording in place.');
  assert.deepEqual(editor.segments.map(part => part.text), ['Edit ', 'our wording', ' in place.']);
  editor.update('Edit these words in place.', 'historyUndo');
  assert.deepEqual(editor.segments, original);
  editor.update(browserText, 'historyRedo');
  assert.equal(editor.segments[1].text, 'our wording');
  editor.update('Edit keep\u00a0together\u00a0in place.', 'insertText', { start: 5, end: 16 });
  assert.deepEqual(editor.segments.map(part => part.text), ['Edit ', 'keep\u00a0together', ' in place.']);
});

function withTempFixture(source: string, run: (dir: string, filePath: string) => Promise<void> | void) {
  const dir = mkdtempSync(join(process.cwd(), '.slightnudge-text-span-'));
  const filePath = join(dir, 'Sample.tsx');
  writeFileSync(
    join(dir, 'package.json'),
    JSON.stringify({ name: 'text-span-test', dependencies: { tailwindcss: '^4.0.0' } }),
  );
  mkdirSync(join(dir, 'src'), { recursive: true });
  writeFileSync(join(dir, 'src', 'index.css'), '@import "tailwindcss";\n');
  writeFileSync(filePath, source, 'utf8');
  return Promise.resolve(run(dir, filePath)).finally(() => {
    rmSync(dir, { recursive: true, force: true });
  });
}

test('updateStaticJsxTextSpan wraps substring cleanly and chains without nesting spans', () => {
  const source = [
    'export function Hero() {',
    '  return (',
    '    <div>',
    '      <p className="text-base text-slate-600">',
    '        Haven provides grace, empathy, and professional support.',
    '      </p>',
    '      <button className="px-4 py-2">Explore</button>',
    '    </div>',
    '  );',
    '}',
    '',
  ].join('\n');

  const fullText = 'Haven provides grace, empathy, and professional support.';
  const targetPhrase = 'professional support.';
  const start = fullText.indexOf(targetPhrase);
  const end = start + targetPhrase.length;

  const first = updateStaticJsxTextSpan({
    filePath: 'Hero.tsx',
    sourceText: source,
    line: 4,
    column: 7,
    start,
    end,
    selectedText: targetPhrase,
    property: 'fontWeight',
    value: 'font-bold',
    dryRun: true,
  });
  assert.equal(first.success, true);
  if (!first.success) return;
  assert.equal(first.newSpanClassName, 'font-bold');
  assert.ok(first.updatedSource!.includes('<span className="font-bold">professional support.</span>'));

  // Chain color onto the exact same range without nesting <span><span>
  const second = updateStaticJsxTextSpan({
    filePath: 'Hero.tsx',
    sourceText: first.updatedSource,
    line: 4,
    column: 7,
    start,
    end,
    selectedText: targetPhrase,
    property: 'textColor',
    value: 'text-emerald-600',
    dryRun: true,
  });
  assert.equal(second.success, true, !second.success ? second.reason : '');
  if (!second.success) return;
  assert.equal(second.newSpanClassName, 'font-bold text-emerald-600');
  assert.equal(second.updatedSource!.match(/<span/g)?.length, 1);
  assert.ok(second.updatedSource!.includes('<span className="font-bold text-emerald-600">professional support.</span>'));

  // Split a sub-range inside the existing span without nesting <span><span>
  const wordStart = fullText.indexOf('support.');
  const wordEnd = fullText.length;
  const unchanged = updateStaticJsxTextSpan({
    filePath: 'Hero.tsx', sourceText: second.updatedSource, line: 4, column: 7,
    start: wordStart, end: wordEnd, selectedText: 'support.', property: 'fontWeight', value: 'font-bold', dryRun: true,
  });
  assert.equal(unchanged.success, true);
  assert.equal(unchanged.updatedSource, second.updatedSource, 'A repeated style leaves the existing span intact');
  const third = updateStaticJsxTextSpan({
    filePath: 'Hero.tsx',
    sourceText: second.updatedSource,
    line: 4,
    column: 7,
    start: wordStart,
    end: wordEnd,
    selectedText: 'support.',
    property: 'fontStyle',
    value: 'italic',
    dryRun: true,
  });
  assert.equal(third.success, true, !third.success ? third.reason : '');
  if (!third.success) return;
  assert.ok(!/<span[^>]*><span/.test(third.updatedSource!));
  assert.ok(third.updatedSource!.includes('<span className="font-bold text-emerald-600 italic">support.</span>'));
});

test('prepareDraftTarget tracks sourceOrder across synthetic inline spans for sibling edits and undo', async () => {
  const source = [
    'export function Card() {',
    '  return (',
    '    <section className="p-6">',
    '      <p className="text-base">Hello calm world.</p>',
    '      <button className="bg-slate-900 text-white">Action</button>',
    '    </section>',
    '  );',
    '}',
    '',
  ].join('\n');

  await withTempFixture(source, async (_dir, filePath) => {
    const start = 'Hello '.length;
    const end = 'Hello calm'.length;
    const draft1 = prepareDraftTarget({ filePath, line: 4, column: 7, tagName: 'p' }, undefined, { textSpan: true });
    const res1 = updateStaticJsxTextSpan({
      ...draft1.target,
      start,
      end,
      selectedText: 'calm',
      property: 'fontWeight',
      value: 'font-bold',
    });
    assert.equal(res1.success, true);
    if (!res1.success || !res1.updatedSource || !res1.originalSource) return;

    const saved1 = await draft1.create({
      filePath,
      before: res1.originalSource,
      after: res1.updatedSource,
      oldValue: '',
      newValue: 'font-bold',
      summary: 'Style "calm" (font-bold)',
      previewType: 'textContent',
    }, false, undefined, { spanInsertions: res1.spanInsertions });
    assert.equal(saved1.changed, true);
    if (!('id' in saved1) || !saved1.id) return;

    const wordDraft = prepareDraftTarget({ filePath, line: 4, column: 7, tagName: 'p' }, saved1.id, { text: true, textSpan: true });
    const wording = updateStaticJsxText({
      ...wordDraft.target, value: 'Hello quiet world.',
      segments: { before: ['Hello ', 'calm', ' world.'], after: ['Hello ', 'quiet', ' world.'] },
    });
    assert.ok(wording.success && wording.originalSource && wording.updatedSource);
    const stagedWord = await wordDraft.create({
      filePath, before: wording.originalSource, after: wording.updatedSource,
      oldValue: 'Hello calm world.', newValue: 'Hello quiet world.', summary: 'Replace styled word', previewType: 'textContent',
    });
    assert.ok(stagedWord.changed && 'id' in stagedWord && stagedWord.id);
    try {
      assert.ok(stagedWord.renderPatches?.some(patch => patch.textSegments?.some(styled =>
        styled.text === 'quiet' && styled.className === 'font-bold')));
      assert.equal(readFileSync(filePath, 'utf8'), source);
    } finally { discardPendingSourceEdit(stagedWord.id); }

    // Sibling <button> after the inserted <span> must still resolve accurately in draft2
    const draft2 = prepareDraftTarget({ filePath, line: 5, column: 7, tagName: 'button' }, saved1.id);
    const res2 = updateStaticTailwindClass({
      ...draft2.target,
      property: 'backgroundColor',
      value: 'bg-emerald-600',
    });
    assert.equal(res2.success, true);
    if (!res2.success || !res2.updatedSource || !res2.originalSource) return;

    const saved2 = await draft2.create({
      filePath,
      before: res2.originalSource,
      after: res2.updatedSource,
      oldValue: 'bg-slate-900',
      newValue: 'bg-emerald-600',
      summary: 'bg-slate-900 -> bg-emerald-600',
      previewType: 'className',
    });
    assert.equal(saved2.changed, true);
    assert.equal(readFileSync(filePath, 'utf8'), source);

    if ('id' in saved2 && saved2.id) {
      const pending = readDraftSource(saved2.id, filePath);
      assert.equal(pending?.before, source);
      discardPendingSourceEdit(saved2.id);
    }
    discardPendingSourceEdit(saved1.id);
  });
});

test('a draft exposes all parts of a formatted label after editing its trailing span', async () => {
  const source = 'export function Label() {\n  return <p>Read <span className="italic">more today</span></p>;\n}\n';
  await withTempFixture(source, async (_dir, filePath) => {
    const draft = prepareDraftTarget({ filePath, line: 2, column: 10, tagName: 'p' }, undefined, { text: true, textSpan: true });
    const result = updateStaticJsxText({
      ...draft.target, value: 'Read more here',
      segments: { before: ['Read ', 'more today'], after: ['Read ', 'more here'] },
    });
    assert.ok(result.success && result.originalSource && result.updatedSource);
    const staged = await draft.create({
      filePath, before: result.originalSource, after: result.updatedSource,
      oldValue: 'Read more today', newValue: 'Read more here', summary: 'Edit formatted label', previewType: 'textContent',
    });
    assert.ok(staged.changed && 'id' in staged && staged.id);
    try {
      assert.deepEqual(staged.renderPatches?.find(patch => patch.before.line === 2 && patch.before.column === 10)?.textSegments,
        [{ text: 'Read ', className: null }, { text: 'more here', className: 'italic' }]);
      assert.equal(readFileSync(filePath, 'utf8'), source);
    } finally { discardPendingSourceEdit(staged.id); }
  });
});

test('updateStaticJsxTextSpan rejects layout properties and stale text selections', () => {
  const source = '<p className="text-base">Simple text here</p>\n';
  const badProp = updateStaticJsxTextSpan({
    filePath: 'Card.tsx',
    sourceText: source,
    line: 1,
    column: 1,
    start: 0,
    end: 6,
    property: 'width',
    value: 'w-64',
    dryRun: true,
  });
  assert.equal(badProp.success, false);

  const staleRange = updateStaticJsxTextSpan({
    filePath: 'Card.tsx',
    sourceText: source,
    line: 1,
    column: 1,
    start: 0,
    end: 6,
    selectedText: 'Different',
    property: 'fontWeight',
    value: 'font-bold',
    dryRun: true,
  });
  assert.equal(staleRange.success, false);
});

test('a draft styles one selection across JSX segments and reconnects with the same source identities', async () => {
  const source = [
    'export function Hero() {',
    '  return <section>',
    '    <h1>A quiet place{" "}for the <span className="italic">modern student</span> to breathe.</h1>',
    '    <button className="bg-slate-900">Action</button>',
    '  </section>;',
    '}',
  ].join('\n');
  await withTempFixture(source, async (_dir, filePath) => {
    const target = { filePath, line: 3, column: 5, tagName: 'h1' };
    const draft = prepareDraftTarget(target, undefined, { textSpan: true });
    const phrase = 'place for the modern';
    const start = 'A quiet '.length;
    const result = updateStaticJsxTextSpan({
      ...draft.target, start, end: start + phrase.length, selectedText: phrase,
      property: 'fontWeight', value: 'font-bold',
    });
    assert.ok(result.success && result.updatedSource && result.originalSource, !result.success ? result.reason : 'The selection should accept styling');
    assert.match(result.updatedSource, /<span className="italic font-bold">modern<\/span><span className="italic"> student<\/span>/);
    assert.equal(result.selectedText, phrase);
    const render = {
      filePath, before: result.originalSource, after: result.updatedSource,
      oldValue: '', newValue: 'font-bold', summary: 'Style phrase', previewType: 'textContent' as const,
    };
    const staged = await draft.create(render, false, undefined, { spanInsertions: result.spanInsertions });
    assert.ok(staged.changed && 'id' in staged && staged.id);
    try {
      const reconnected = await readRenderableDraft(staged.id, filePath);
      assert.deepEqual(reconnected.renderPatches, staged.renderPatches);
      assert.equal(reconnected.renderPatches.length, 1);
      assert.deepEqual(reconnected.renderPatches[0].textSegments?.filter(part => part.className?.includes('font-bold')).map(part => part.text), [
        'place', ' ', 'for the ', 'modern',
      ]);
      const sibling = prepareDraftTarget({ filePath, line: 4, column: 5, tagName: 'button' }, staged.id);
      assert.equal(sibling.target.line, 4);
      assert.equal(readFileSync(filePath, 'utf8'), source);
    } finally { discardPendingSourceEdit(staged.id); }
  });
});
