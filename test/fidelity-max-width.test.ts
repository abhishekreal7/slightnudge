import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { updateStaticTailwindClass } from '../lib/slightnudge/ast-nudger';

const editor = readFileSync('components/slightnudge/EditorWorkspace.tsx', 'utf8');
const constraints = readFileSync('components/slightnudge/ConstraintControls.tsx', 'utf8');
assert.doesNotMatch(editor, /aria-label="Maximum width"/, 'Size must not render a redundant base-only control');
assert.match(editor, /<ConstraintControls[^\n]*scope=\{activeBreakpoint \|\| activeVariant\}[^\n]*onChange=\{updateStyle\}/);
assert.match(constraints, /'maxWidth','Maximum width'/);
const sourceText = 'export default function Page() { return <h1 id="heading" className="max-w-sm tablet:max-w-md text-xl">Title</h1>; }';
for (const [breakpoint, value, expected] of [
  ['', 'max-w-lg', 'max-w-lg tablet:max-w-md text-xl'],
  ['tablet', 'max-w-xl', 'max-w-sm tablet:max-w-xl text-xl'],
]) {
  const change = updateStaticTailwindClass({
    filePath: 'fixture.tsx', sourceText, dryRun: true, elementId: 'heading',
    property: 'maxWidth', value, breakpoint, verifiedResponsiveScope: true,
  });
  assert.ok(change.success);
  assert.equal(change.updatedSource, sourceText.replace('max-w-sm tablet:max-w-md text-xl', expected));
}
console.log('PASS the Constraints control is the sole maximum-width entry and base/custom-breakpoint edits target exact tokens');

