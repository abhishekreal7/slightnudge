import assert from 'node:assert/strict';
import { inspectActionSource, updateActionSource } from '../lib/slightnudge/link-source';

const edit = (sourceText: string, property: 'href' | 'target', value: string) =>
  updateActionSource({ sourceText, line: 1, column: 1, property, value }).after;
for (const initializer of ['"/start"', "'/start'", "{ /* keep */ '/start' }", '{"/start"}', '{`/start`}']) {
  const source = `<a id="heading"  href=${initializer}  className='link' data-test="keep">Title</a>`;
  const edited = edit(source, 'href', '/next');
  assert.equal(edited, source.replace('/start', '/next'), `preserve ${initializer}`);
  assert.equal(edit(edited, 'href', '/start'), source);
  const destination = '/next?q="x"&v=\'y\'&template=${name}`';
  assert.equal(inspectActionSource({ sourceText: edit(source, 'href', destination), line: 1, column: 1 }).fields.href?.value, destination);
}
const native = '<a href="/start"  rel="nofollow" className="link">Title</a>';
assert.match(edit(native, 'target', '_blank'), /rel="nofollow"/);
assert.equal(edit(edit(native, 'target', '_blank'), 'target', '_self'), native);
const noRel = '<a href="/start" className="link">Title</a>';
const newTab = edit(noRel, 'target', '_blank');
assert.match(newTab, /noopener noreferrer/);
assert.equal(edit(newTab, 'target', '_self'), noRel);
assert.equal(edit('<a href="/start" target="_blank" rel="noopener noreferrer">Title</a>', 'target', '_self'), '<a href="/start" rel="noopener noreferrer">Title</a>');
assert.throws(() => edit('<a href="/start" rel="opener">Title</a>', 'target', '_blank'), /opener/);
console.log('PASS href form, escaping, exact destination inverse and rel ownership');

