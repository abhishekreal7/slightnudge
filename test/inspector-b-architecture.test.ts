import assert from 'node:assert/strict';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { DockedInspector } from '../components/slightnudge/DockedInspector';
import { groupDraftEntries, type DraftEntry } from '../lib/slightnudge/draft-view-model';

console.log('Testing Part B: Information Architecture & Docked Inspector...');

// 1. Verify Draft Model & Review Panel grouping
const testDrafts: DraftEntry[] = [
  {
    id: 'd1',
    layerKey: 'hero-title',
    layerName: 'Hero Title',
    tagName: 'h1',
    filePath: 'app/page.tsx',
    line: 12,
    propertyGroup: 'typography',
    propertyName: 'fontSize',
    beforeValue: 'text-4xl',
    afterValue: 'text-7xl',
    beforeClasses: 'text-4xl font-bold',
    afterClasses: 'text-7xl font-bold',
  },
  {
    id: 'd2',
    layerKey: 'hero-title',
    layerName: 'Hero Title',
    tagName: 'h1',
    filePath: 'app/page.tsx',
    line: 12,
    propertyGroup: 'size',
    propertyName: 'maxWidth',
    beforeValue: 'max-w-3xl',
    afterValue: 'max-w-[34.25rem]',
    beforeClasses: 'max-w-3xl',
    afterClasses: 'max-w-[34.25rem]',
  },
  {
    id: 'd3',
    layerKey: 'cta-btn',
    layerName: 'CTA Button',
    tagName: 'button',
    filePath: 'app/page.tsx',
    line: 35,
    propertyGroup: 'fill',
    propertyName: 'backgroundColor',
    beforeValue: 'bg-emerald-600',
    afterValue: 'bg-emerald-500',
    beforeClasses: 'bg-emerald-600 text-white',
    afterClasses: 'bg-emerald-500 text-white',
  },
];

const netGroups = groupDraftEntries(testDrafts);
assert.equal(netGroups.length, 3, 'Should group into 3 net groups');
assert.equal(netGroups[0].layerName, 'Hero Title');
assert.equal(netGroups[0].description, 'Font size: 4xl → 7xl');
assert.equal(netGroups[1].description, 'Max width: 3xl → 34.25rem');
assert.equal(netGroups[2].layerName, 'CTA Button');
console.log('PASS: Draft model grouping and plain descriptions');

// 2. Render DockedInspector with SSR to test HTML structure
const baseProps = {
  activeElement: {
    layerKey: 'hero-title',
    name: 'Hero Title',
    tag: 'h1',
    filePath: 'app/page.tsx',
    line: 12,
    classes: 'text-7xl font-extrabold tracking-tight text-slate-950 dark:text-white max-w-4xl mx-auto leading-[1.08] mb-6 text-center',
    text: 'Craft digital products at the speed of thought.',
    parentDisplay: 'flex',
  },
  selectedLayer: 'hero-title',
  setSelectedLayer: () => {},
  ancestors: [
    { key: 'page-main', name: 'Main', tag: 'main' },
    { key: 'hero-section', name: 'Hero Section', tag: 'section' },
  ],
  updateStyle: () => {},
  updateText: () => {},
  draftEntries: testDrafts,
  onSave: () => {},
  onDiscardGroup: () => {},
  isSaving: false,
  saveFeedback: null as null | 'saved' | 'error',
  activeBreakpoint: 'lg',
  setActiveBreakpoint: () => {},
  activeVariant: 'hover',
  setActiveVariant: () => {},
  previewTheme: 'light' as const,
  setPreviewTheme: () => {},
  viewportWidth: 1536,
  setViewportWidth: () => {},
  breakpoint: 'desktop' as const,
  setBreakpoint: () => {},
  disabled: false,
  inspectorWidth: 320,
  setInspectorWidth: () => {},
  collapsed: false,
  setCollapsed: () => {},
};

const html = renderToString(React.createElement(DockedInspector, baseProps));

// B1: Verify docked inspector aside and resize divider
assert.ok(html.includes('data-editor-panel="inspector"'), 'Inspector element should have data-editor-panel attribute');
assert.ok(html.includes('aria-label="Resize inspector"'), 'Resize divider must exist with accessible label');
assert.ok(html.includes('aria-valuemin="280"'), 'Divider min width must be 280');
assert.ok(html.includes('aria-valuemax="480"'), 'Divider max width must be 480');
assert.ok(html.includes('aria-valuenow="320"'), 'Divider current width must be 320');
console.log('PASS: B1 Docked inspector aside and resizable divider (280-480px, default 320px)');

// B3: Verify Context bar elements
assert.ok(html.includes('Preview width'), 'Context bar has preview width');
assert.ok(html.includes('Edit scope'), 'Context bar uses Edit scope (not Apply to)');
assert.ok(html.includes('All sizes') && html.includes('This breakpoint and up') && html.includes('Only this breakpoint'), 'Edit scope has correct options');
assert.ok(html.includes('Active'), 'Interaction states includes Active (replaces Pressed)');
assert.ok(html.includes('Theme'), 'Theme control (Light/Dark) is in Context bar');
assert.ok(html.includes('Editing:'), 'Context bar displays single summary line');
console.log('PASS: B3 Context bar with Edit scope, Active state, Theme, and editing summary');

// B2 & B4: Verify section order and de-duplication
const sectionOrder = [
  'Selection header',
  'Size section',
  'Layout section',
  'Spacing section',
  'Typography section',
  'Fill section',
  'Border section',
  'Effects section',
  'States and transitions section',
  'Source section',
];

let lastIdx = -1;
for (const section of sectionOrder) {
  const idx = html.indexOf(`aria-label="${section}"`);
  assert.ok(idx > -1, `Section "${section}" must be present in inspector`);
  assert.ok(idx > lastIdx, `Section "${section}" must appear in correct B2 sequence (after previous section)`);
  lastIdx = idx;
}
console.log('PASS: B2 & B4 Strict 10-section sequence in correct order');

// Verify Typography is hidden for non-text element (e.g. div)
const divProps = {
  ...baseProps,
  activeElement: {
    ...baseProps.activeElement,
    tag: 'div',
    name: 'Card Container',
  },
};
const divHtml = renderToString(React.createElement(DockedInspector, divProps));
assert.ok(!divHtml.includes('aria-label="Typography section"'), 'Typography section must NOT be rendered for non-text <div>');
console.log('PASS: B2 Typography conditionally shown only for text elements');

// Verify Align Self is only rendered when parent is flex or grid
assert.ok(html.includes('Align self'), 'Align self is visible when parentDisplay is flex');
const blockProps = {
  ...baseProps,
  activeElement: {
    ...baseProps.activeElement,
    parentDisplay: 'block',
  },
};
const blockHtml = renderToString(React.createElement(DockedInspector, blockProps));
assert.ok(!blockHtml.includes('Align self'), 'Align self must NOT be shown when parent is block');
console.log('PASS: B2 Align-self conditionally shown only when parent is flex or grid');

// B5: Verify names and labels
assert.ok(!html.includes('Studio'), 'Must NOT contain "Studio" branding');
assert.ok(!html.includes('Royal Blue'), 'Must NOT contain invented color names like "Royal Blue"');
assert.ok(html.includes('slate-900'), 'Must use real project token names like slate-900');
assert.ok(html.includes('Overflow'), 'Uses "Overflow" instead of "Crop / Overflow"');
console.log('PASS: B5 Clean naming, project color tokens, no invented names');

// B6: Verify Review & Save panel
assert.ok(html.includes('aria-label="Review and save panel"'), 'Review and save panel must exist');
assert.ok(/3.*unsaved.*changes/.test(html), 'Review panel shows unsaved changes count');
assert.ok(/Save.*3.*changes/.test(html), 'Primary save button displays correct count');
assert.ok(html.includes('Discard changes on Hero Title'), 'Per-group discard buttons exist with aria-labels');
console.log('PASS: B6 Review and Save panel with net grouped changes and per-group discard');

console.log('✅ ALL PART B ARCHITECTURE TESTS PASSED');
