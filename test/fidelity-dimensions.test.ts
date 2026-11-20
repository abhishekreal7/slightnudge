import assert from 'node:assert/strict';
import { Project, SyntaxKind, ts } from 'ts-morph';

const project = new Project({ skipAddingFilesFromTsConfig: true });
const source = project.addSourceFileAtPath('components/slightnudge/EditorWorkspace.tsx');
const effect = source.getDescendantsOfKind(SyntaxKind.CallExpression).find(call =>
  call.getExpression().getText() === 'useEffect' &&
  call.getText().includes('setElementDimensions(')
);
assert.ok(effect, 'actual measurement effect must be present');

type Dimensions = Record<string, { w: number; h: number }>;
const state = { heading: { w: 160, h: 48 }, paragraph: { w: 250, h: 24 } };
let current: Dimensions = state;
const measure = new Function('useEffect', 'elementRefs', 'setElementDimensions', 'selectedLayer', 'elements', 'childOrder', ts.transpileModule(effect.getText(), {}).outputText);
const refs = { current: { heading: { offsetWidth: 160.1, offsetHeight: 48 } } };
const run = () => measure((callback: () => void) => callback(), refs, (update: (previous: Dimensions) => Dimensions) => {
  current = update(current);
}, 'heading', {}, []);

run();
assert.strictEqual(current, state, 'same dimensions must not schedule another render on draft recovery');
refs.current.heading.offsetWidth = 180;
run();
assert.deepEqual(current, { heading: { w: 180, h: 48 }, paragraph: state.paragraph });
assert.strictEqual(current.paragraph, state.paragraph);
const changed = current;
run();
assert.strictEqual(current, changed);
console.log('PASS geometry measurement only updates state when the observed dimensions change');


