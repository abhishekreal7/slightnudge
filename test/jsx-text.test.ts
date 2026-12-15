import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { inspectElement, updateStaticJsxText } from '../lib/slightnudge/ast-nudger';
import { renderJsxText } from '../lib/slightnudge/jsx-text';
import { inspectActionSource } from '../lib/slightnudge/link-source';

for (const [source, expected] of [
  ['Simple heading', 'Simple heading'],
  ['  Same-line spacing  ', '  Same-line spacing  '],
  ['\n    A clean, modular starter\n    built for real projects.\n  ', 'A clean, modular starter built for real projects.'],
  ['\r\n\tFirst line\r\n\tsecond line\r\n', 'First line second line'],
  ['Keep &amp; compare &lt;code&gt; &quot;exactly&quot;', 'Keep & compare <code> "exactly"'],
  ['A&nbsp;B &#169; &#x1F600;', 'A\u00a0B © 😀'],
  ['\n   \n   ', ''],
]) assert.equal(renderJsxText(source), expected);
console.log('PASS JSX rendered text: multiline indentation, CRLF/tabs, same-line whitespace, named/numeric entities, Unicode and empty text');

const filePath = resolve('label.tsx');
const start = '<span id="period" className={yearly ? "text-black" : "text-gray-400"}>';
const badge = '<span className="rounded-full">Save 20%</span>';
const sourceText = `const label = ${start}\r\n  Yearly\r\n  ${badge}\r\n</span>;`;
const target = { filePath, sourceText, elementId: 'period' };
const inspected = inspectElement(target);
assert.equal(inspected.textEditable, true);
assert.equal(inspected.safeToEdit, false);
const edited = updateStaticJsxText({ ...target, value: 'Annual', dryRun: true });
assert.equal(edited.success && edited.updatedSource, sourceText.replace('Yearly', '{"Annual"}'));

const inline = `const label = ${start}Yearly ${badge}</span>;`;
const spaced = updateStaticJsxText({ ...target, sourceText: inline, value: 'Annual', dryRun: true });
assert.equal(spaced.success && spaced.updatedSource, inline.replace('Yearly ', '{"Annual "}'));
const ambiguous = inline.replace(`${badge}</span>`, `${badge} billing</span>`);
assert.equal(updateStaticJsxText({ ...target, sourceText: ambiguous, value: 'Annual', dryRun: true }).success, false);
console.log('PASS a single direct label saves independently of its badge and dynamic classes');

const router = 'import { Link as RouterLink } from "react-router-dom";\n' +
  'const page = <RouterLink to="/auth" className="px-10">Enter the Haven<span>arrow_forward</span></RouterLink>;\n' +
  'const repeated = items.map(item => <RouterLink to={item.href} className="px-10">Item</RouterLink>);\n' +
  'const fake = (RouterLink) => <RouterLink to="/fake" className="px-10">Fake</RouterLink>;';
const routerTarget = { filePath, sourceText: router, line: 2, column: 14, tagName: 'a' };
const routerInspection = inspectElement(routerTarget);
assert.equal(routerInspection.safeToEdit, true);
assert.equal(routerInspection.textEditable, true);
assert.equal(updateStaticJsxText({ ...routerTarget, value: 'Open Haven', dryRun: true }).updatedSource,
  router.replace('Enter the Haven', '{"Open Haven"}'));
assert.equal(inspectActionSource(routerTarget).fields.href?.editable, false);
for (const line of [3, 4]) {
  assert.equal(inspectElement({ ...routerTarget, line, column: router.split('\n')[line - 1].indexOf('<RouterLink') + 1 }).safeToEdit, false);
}
assert.equal(inspectElement({ ...routerTarget, sourceText: router.replace('className="px-10"', 'className={themeClasses}') }).safeToEdit, false);
console.log('PASS React Router link identity, surgical label edit, and source guards');

const badgeSource = 'export default function Hero() {\n' +
  '  return <div className="inline-flex items-center px-4 py-1.5 rounded-full font-label-sm">\n' +
  '    <span className="material-symbols-outlined mr-2 text-sm">colors_spark</span>\n' +
  '    Restoring Academic Balance\n' +
  '  </div>;\n' +
  '}';
const badgeTarget = { filePath, sourceText: badgeSource, line: 2, column: 10, tagName: 'div' };
const badgeInspection = inspectElement(badgeTarget);
assert.equal(badgeInspection.safeToEdit, true);
assert.equal(badgeInspection.textEditable, true);
assert.equal(updateStaticJsxText({ ...badgeTarget, value: 'Quiet Focus', dryRun: true }).updatedSource,
  badgeSource.replace('Restoring Academic Balance', '{"Quiet Focus"}'));
console.log('PASS div with inline icon span and static label edits text while preserving the icon');

const mixedSource = 'const heading = <h1 id="mixed" className="text-5xl">A quiet place for the <span className="italic">modern student</span> to breathe.</h1>;';
const mixedTarget = { filePath, elementId: 'mixed', sourceText: mixedSource, dryRun: true };
const before = ['A quiet place for the ', 'modern student', ' to breathe.'];
const after = ['A welcoming space for ', 'every student', ' to find balance.'];
assert.deepEqual(inspectElement(mixedTarget).textSegments, before.map((text, index) => ({ text, className: index === 1 ? 'italic' : null })));
const mixedEdit = updateStaticJsxText({ ...mixedTarget, value: after.join(''), segments: { before, after } });
assert.equal(mixedEdit.success && mixedEdit.updatedSource, 'const heading = <h1 id="mixed" className="text-5xl">{"A welcoming space for "}<span className="italic">{"every student"}</span>{" to find balance."}</h1>;');
assert.equal(updateStaticJsxText({ ...mixedTarget, value: after.join(''), segments: { before: ['stale', ...before.slice(1)], after } }).success, false);
assert.equal(inspectElement({ ...mixedTarget, sourceText: mixedSource.replace('modern student', '{student}') }).textSegments, undefined);
console.log('PASS mixed text editing preserves styled spans and refuses stale or dynamic text');

const breakSource = 'const heading = <h2 id="split" className="text-5xl">\n  More showings,\n  <br className="hidden sm:block" />\n  less typing!\n</h2>;';
const breakTarget = { filePath, sourceText: breakSource, elementId: 'split', dryRun: true };
const breakSegments = [
  { text: 'More showings,', className: null },
  { text: '', className: null, lineBreak: true },
  { text: 'less typing!', className: null },
];
assert.deepEqual(inspectElement(breakTarget).textSegments, breakSegments);
const breakBefore = breakSegments.map(part => part.text);
const breakAfter = ['More tours,', '', 'fewer emails!'];
assert.equal(updateStaticJsxText({ ...breakTarget, value: breakAfter.join(''), segments: { before: breakBefore, after: breakAfter } }).updatedSource,
  breakSource.replace('More showings,', '{"More tours,"}').replace('less typing!', '{"fewer emails!"}'));
assert.equal(updateStaticJsxText({ ...breakTarget, value: 'Injected break', segments: { before: breakBefore, after: ['More showings,', 'Injected break', 'less typing!'] } }).success, false);
assert.equal(inspectElement({ ...breakTarget, sourceText: breakSource.replace('less typing!', '{description}') }).textSegments, undefined);
const blankLine = breakSource.replace('less typing!', '{""}');
assert.deepEqual(inspectElement({ ...breakTarget, sourceText: blankLine }).textSegments?.map(part => part.text), ['More showings,', '', '']);
console.log('PASS forced line breaks stay in source while both static text segments remain editable');
