import assert from 'node:assert/strict';
import { inspectListData, updateListData } from '../lib/slightnudge/list-data';

const list = 'const plans = [{ price: { monthly: 49, yearly: 39 } }, { price: { monthly: 49, yearly: 29 } }];';
const ui = 'const Pricing = () => plans.map((plan, index) => <div key={index}><span>${annual ? plan.price.yearly : plan.price.monthly}</span></div>);';
const source = `\uFEFF${list}\r\n${ui}\r\n`;
const target = { filePath: 'pricing.tsx', source, line: 2, column: ui.indexOf('<span>') + 1, tagName: 'span', itemIndex: 0, itemVariant: 0 };

assert.deepEqual(inspectListData(target), { prefix: '$', suffix: '', value: '49', numeric: true, field: 'monthly' });
assert.deepEqual(updateListData({ ...target, expectedText: '$49', value: '59' }), {
  before: source, after: source.replace('monthly: 49', 'monthly: 59'), oldValue: '49', newValue: '59',
});
assert.equal(updateListData({ ...target, itemVariant: 1, expectedText: '$39', value: '45' }).after, source.replace('yearly: 39', 'yearly: 45'));
assert.throws(() => updateListData({ ...target, itemIndex: 1, itemVariant: 1, expectedText: '$39', value: '45' }), /rendered item or its data changed/i);
assert.throws(() => updateListData({ ...target, expectedText: '$49', value: '$99' }), /nonnegative number/);
assert.equal(inspectListData({ ...target, source: source + '\nexport { plans };' }), undefined);
assert.equal(inspectListData({ ...target, source: source + '\nconst alias = plans;' }), undefined);
for (const modified of [
  ui.replace('key={index}', 'key={index++}'),
  ui.replace('key={index}', 'key={selectPrice(plan.price)}'),
  ui.replace('plans.map', 'plans.filter(visible).map'),
  ui.replace('(plan, index)', '(plan, index, entries)'),
]) assert.equal(inspectListData({ ...target, source: list + '\n' + modified, column: modified.indexOf('<span>') + 1 }), undefined);

const title = 'const cards = [{ title: "Focus on hot buyers", body: "Help" }, { title: "Another card", body: "Help" }];\n'
  + 'const Cards = () => cards.map((card, index) => <h3 key={index}>{card.title}</h3>);';
const heading = { filePath: 'cards.tsx', source: title, line: 2, column: title.split('\n')[1].indexOf('<h3') + 1, tagName: 'h3', itemIndex: 0, itemVariant: 0 };
assert.equal(updateListData({ ...heading, expectedText: 'Focus on hot buyers', value: 'Prioritize hot buyers' }).after,
  title.replace('Focus on hot buyers', 'Prioritize hot buyers'));
const keyTitle = title.replace('key={index}', 'key={card.title}');
const keyHeading = { ...heading, source: keyTitle };
assert.equal(inspectListData(keyHeading)?.value, 'Focus on hot buyers');
assert.equal(updateListData({ ...keyHeading, expectedText: 'Focus on hot buyers', value: 'Prioritize hot buyers' }).after,
  keyTitle.replace('Focus on hot buyers', 'Prioritize hot buyers'));
assert.throws(() => updateListData({ ...keyHeading, expectedText: 'Focus on hot buyers', value: 'Another card' }), /already uses this value as its key/);
assert.equal(inspectListData({ ...keyHeading, source: keyTitle.replace('Another card', 'Focus on hot buyers') }), undefined);
assert.equal(inspectListData({ ...keyHeading, source: keyTitle.replace('key={card.title}', 'key={card.title} onClick={() => select(card.title)}') }), undefined);
console.log('PASS editable list data targets one array entry and one price branch and rejects ambiguous source');

const tabs = '\uFEFFconst steps = [\r\n'
  + '  { id: "one", tab: (<span><svg />\r\n    Research &amp; qualify\r\n  </span>), title: "First" },\r\n'
  + '  { id: "two", tab: <span><svg />{"Write outreach"}</span>, title: "Second" },\r\n'
  + '];\r\n'
  + 'const Tabs = () => <div>{steps.map((step, index) => <button key={step.id} onClick={() => activate(index)}>{step.tab}</button>)}<h3>{steps[active].title}</h3></div>;';
const tabLine = tabs.split('\r\n').findIndex(line => line.includes('steps.map'));
const tab = { filePath: 'tabs.tsx', source: tabs, line: tabLine + 1, column: tabs.split('\r\n')[tabLine].indexOf('<button') + 1, tagName: 'button', itemIndex: 0, itemVariant: 0 };
assert.equal(inspectListData(tab)?.jsxLabel, true);
assert.equal(inspectListData(tab)?.value, 'Research & qualify');
const changed = updateListData({ ...tab, expectedText: 'Research & qualify', value: 'Qualify <buyers> {now}' });
assert.equal(changed.after, tabs.replace('Research &amp; qualify', '{"Qualify <buyers> {now}"}'));
assert.equal(inspectListData({ ...tab, source: changed.after })?.value, 'Qualify <buyers> {now}');
assert.equal(updateListData({ ...tab, itemIndex: 1, expectedText: 'Write outreach', value: 'Draft outreach' }).after, tabs.replace('"Write outreach"', '"Draft outreach"'));
assert.throws(() => updateListData({ ...tab, itemIndex: 1, expectedText: 'Research & qualify', value: 'Wrong row' }), /item or its data changed/i);
for (const unsafe of [
  tabs.replace('steps[active].title', 'steps[active].tab'),
  tabs + '\r\nsteps[0].title = "Mutated";',
  tabs + '\r\nconst alias = steps[0];',
  tabs.replace('Research &amp; qualify', '{getLabel()}'),
  tabs.replace('Research &amp; qualify', 'Research <svg /> qualify'),
  tabs.replace('activate(index)', 'activate(step.tab)'),
]) assert.equal(inspectListData({ ...tab, source: unsafe }), undefined);
console.log('PASS static JSX tab labels preserve decorative markup, handlers, BOM and CRLF, and refuse reused, generated, or ambiguous labels');

const cardRow = '<article key={index}><h3>{row.title}</h3><p><span className="material-symbols-outlined text-lg">group</span> {row.members}</p></article>';
const cardArray = '[{ title: "One", members: "12 Members" }, { title: "Two", members: "18 Members" }]';
const inlineCards = (row: string, data = cardArray) => `const Cards = () => <section>{${data}.map((row, index) => ${row})}</section>;`;
const cards = inlineCards(cardRow);
const cardTarget = (source: string, tag: 'h3' | 'p') => ({
  source, filePath: 'community.tsx', line: 1, column: source.indexOf('<' + tag) + 1,
  tagName: tag, itemIndex: 1, itemVariant: 0,
});
assert.equal(updateListData({ ...cardTarget(cards, 'h3'), expectedText: 'Two', value: 'Second' }).after, cards.replace('"Two"', '"Second"'));
assert.equal(updateListData({ ...cardTarget(cards, 'p'), expectedText: '18 Members', value: '19 Members' }).after, cards.replace('"18 Members"', '"19 Members"'));
const keyedCards = inlineCards(cardRow.replace('key={index}', 'key={row.title}'));
assert.equal(updateListData({ ...cardTarget(keyedCards, 'h3'), expectedText: 'Two', value: 'Second' }).after, keyedCards.replace('"Two"', '"Second"'));
for (const unsafe of [
  inlineCards(cardRow.replace(' key={index}', '')),
  inlineCards(cardRow.replace('key={index}', 'key={format(row.title)}')),
  inlineCards(cardRow, '[...elsewhere, { title: "Two", members: "18 Members" }]'),
  inlineCards(cardRow.replace('<article', '<article onClick={() => submit(row)}')),
]) assert.equal(inspectListData(cardTarget(unsafe, 'h3')), undefined);
assert.equal(inspectListData(cardTarget(inlineCards(cardRow.replace('material-symbols-outlined text-lg', 'font-bold')), 'p')), undefined);
console.log('PASS keyed inline cards edit one label or decorated count and refuse shared, unkeyed, and computed values');
