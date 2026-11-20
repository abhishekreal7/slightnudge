import assert from 'node:assert/strict';
import { Project, SyntaxKind, ts } from 'ts-morph';

const project = new Project({ skipAddingFilesFromTsConfig: true });
const source = project.addSourceFileAtPath('components/slightnudge/EditorWorkspace.tsx');
assert.equal(source.getDescendantsOfKind(SyntaxKind.CallExpression).some(call =>
  call.getExpression().getText() === 'useEffect' && call.getText().includes('setElementDimensions(')
), false, 'recovery must not trigger a render-driven measurement effect');
const callback = source.getDescendantsOfKind(SyntaxKind.VariableDeclaration).find(declaration => declaration.getName() === 'recordSourceDimensions');
assert.ok(callback, 'source bridge must provide dimensions');
type Dimensions = Record<string, { w: number; h: number }>;
const state = { heading: { w: 160, h: 48 }, paragraph: { w: 250, h: 24 } };
let current: Dimensions = state;
const evaluate = new Function('setElementDimensions', ts.transpileModule('const ' + callback.getText() + '; return recordSourceDimensions;', {}).outputText);
const record: (key: string, rect: { width: number; height: number }) => void = evaluate((update: (previous: Dimensions) => Dimensions) => { current = update(current); });
record('heading', { width: 160.1, height: 48 });
assert.strictEqual(current, state);
record('heading', { width: 180, height: 48 });
assert.deepEqual(current, { heading: { w: 180, h: 48 }, paragraph: state.paragraph });
assert.strictEqual(current.paragraph, state.paragraph);
const changed = current;
record('heading', { width: 180, height: 48 });
assert.strictEqual(current, changed);
console.log('PASS dimensions come from source events and repeated values preserve the state reference');
