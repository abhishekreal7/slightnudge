import assert from 'node:assert/strict';
import { test } from 'node:test';
import { allowedHostedPreview, hostedImportPatches, hostedImportRevisions, prepareHostedImport, readHostedImportMetadata, readHostedImportSnapshot, stageHostedImportLayout, stageHostedImportText } from '../lib/slightnudge/hosted-project-import';

test('hosted draft edits preserve source anchors across multiple files', () => {
  const prior = process.env.SLIGHTNUDGE_STAGING_PREVIEW_ORIGINS;
  process.env.SLIGHTNUDGE_STAGING_PREVIEW_ORIGINS = 'https://preview.example.test';
  try {
    const app = 'https://editor.example.test';
    const owner = '4a67d4d1-40be-4e61-9b97-5b5c538a4581';
    const first = { path: 'src/Hero.tsx', source: 'export const Hero = () => <><p>First</p><p>Second</p></>;' };
    const second = { path: 'src/Details.tsx', source: '\uFEFFexport const Details = () => (\r\n  <h2>Details</h2>\r\n);\r\n' };
    const input = {
      importId: '9a432d33-c8b3-4a36-a450-d9dcd859d306', name: 'Example',
      previewUrl: 'https://preview.example.test', files: [first, second],
    };
    const imported = prepareHostedImport(input, owner, app);
    assert.equal(prepareHostedImport({ ...input, files: [second, first] }, owner, app).id, imported.id);
    assert.notEqual(prepareHostedImport(input, input.importId, app).id, imported.id);
    assert.throws(() => prepareHostedImport({ ...input, files: [first, first] }, owner, app), /unique/);
    assert.throws(() => allowedHostedPreview(app, app), /separate origin/);
    const original = readHostedImportMetadata(imported.target);
    const revisions = hostedImportRevisions(original);
    let snapshot = readHostedImportSnapshot(imported.source);

    const edit = (file: typeof first, offset: number, before: string, value: string) => {
      const line = file.source.slice(0, offset).split('\n').length;
      const column = offset - file.source.lastIndexOf('\n', offset);
      const result = stageHostedImportText(original, snapshot, { path: file.path, line, column }, before, value);
      if (!('source' in result) || !result.source) throw new Error(result.error ?? 'The draft did not return source');
      snapshot = readHostedImportSnapshot(result.source);
    };

    edit(first, first.source.indexOf('<p>'), 'First', 'A considerably longer first phrase');
    edit(first, first.source.lastIndexOf('<p>'), 'Second', 'Updated second');
    edit(second, second.source.indexOf('<h2>'), 'Details', 'Updated details');
    assert.deepEqual(snapshot.files, [
      { ...second, source: second.source.replace('>Details<', '>{"Updated details"}<') },
      { ...first, source: first.source.replace('First', '{"A considerably longer first phrase"}').replace('Second', '{"Updated second"}') },
    ]);
    assert.deepEqual(hostedImportPatches(snapshot, revisions).map(patch => patch.text), ['A considerably longer first phrase', 'Updated second', 'Updated details']);

    const anchor = { path: first.path, line: 1, column: first.source.indexOf('<p>') + 1 };
    const stale = stageHostedImportText(original, snapshot, anchor, 'First', 'Stale wording');
    assert.ok('error' in stale);
    assert.equal(stale.status, 409);
    edit(first, anchor.column - 1, 'A considerably longer first phrase', 'First');
    assert.equal(hostedImportPatches(snapshot, revisions).length, 2);
    assert.equal(snapshot.files[1].source, first.source.replace('Second', '{"Updated second"}'));
  } finally {
    if (prior === undefined) delete process.env.SLIGHTNUDGE_STAGING_PREVIEW_ORIGINS;
    else process.env.SLIGHTNUDGE_STAGING_PREVIEW_ORIGINS = prior;
  }
});

test('hosted layout and text edits share the original anchor and preserve adjacent elements', () => {
  const source = 'export const Page = () => <><p style={{ color: "red", maxWidth: 450 }}>First</p><p>Second</p><p style={dynamic}>Third</p></>;';
  const path = 'src/Page.tsx';
  const original = readHostedImportMetadata({ kind: 'source-import', owner: '4a67d4d1-40be-4e61-9b97-5b5c538a4581', fingerprint: 'a'.repeat(64), files: [{ path, source }] });
  const revisions = hostedImportRevisions(original);
  const revision = revisions[path];
  const first = { path, line: 1, column: source.indexOf('<p ') + 1 };
  const second = { path, line: 1, column: source.indexOf('<p>Second') + 1 };
  const third = { path, line: 1, column: source.indexOf('<p style={dynamic}') + 1, revision };
  let current = readHostedImportSnapshot(JSON.stringify({ files: original.files, edits: [] }));
  const stage = (result: ReturnType<typeof stageHostedImportLayout> | ReturnType<typeof stageHostedImportText>) => {
    if (!('source' in result) || !result.source) throw new Error(result.error ?? 'The draft did not return source');
    current = readHostedImportSnapshot(result.source);
  };
  stage(stageHostedImportLayout(original, current, { ...first, revision }, { kind: 'move', x: 20, y: -12 }));
  stage(stageHostedImportText(original, current, second, 'Second', 'Adjacent text edited'));
  stage(stageHostedImportLayout(original, current, { ...first, revision }, { kind: 'resize', property: 'maxWidth', width: 310 }));
  stage(stageHostedImportText(original, current, first, 'First', 'Text edited after resizing'));
  const [adjacent, combined] = hostedImportPatches(current, revisions);
  assert.equal(adjacent.text, 'Adjacent text edited');
  assert.equal(combined.text, 'Text edited after resizing');
  assert.equal(combined.before.revision, revision);
  assert.deepEqual(combined.inlineLayout, {
    translate: { before: '', after: '20px -12px' },
    'max-width': { before: '450px', after: '310px' },
  });
  assert.match(current.files[0].source, /color: "red", maxWidth: "310px",\s*translate: "20px -12px"/);
  assert.match(current.files[0].source, /<p>\{"Adjacent text edited"\}<\/p><p style=\{dynamic\}>Third<\/p>/);
  assert.ok('error' in stageHostedImportLayout(original, current, third, { kind: 'move', x: 5, y: 0 }));
  assert.ok('error' in stageHostedImportLayout(original, current, { ...first, revision: '0'.repeat(64) }, { kind: 'resize', property: 'width', width: 240 }));
  stage(stageHostedImportLayout(original, current, { ...first, revision }, { kind: 'move', x: 0, y: 0 }));
  assert.doesNotMatch(current.files[0].source, /translate:/);
  assert.equal(hostedImportPatches(current, revisions).find(patch => patch.before.column === first.column)?.text, 'Text edited after resizing');
});
