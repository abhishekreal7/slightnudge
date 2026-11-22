import assert from 'node:assert/strict';
import { snapshot, assertUnchanged } from './helpers/real-state';
import {
  type DraftEntry,
  formatDraftDescription,
  groupDraftEntries,
  detectImplausibleValue,
} from '../lib/slightnudge/draft-view-model';

const protectedBefore = snapshot();

async function run() {
  try {
    console.log('Testing A4: Draft model & plain descriptions...');

    // 1. Plain language descriptions from one formatter
    assert.equal(
      formatDraftDescription({ propertyName: 'maxWidth', beforeValue: '48rem', afterValue: '34.25rem' }),
      'Max width: 48rem → 34.25rem'
    );
    assert.equal(
      formatDraftDescription({ propertyName: 'move', beforeValue: { x: 0, y: 0 }, afterValue: { x: -12, y: 0 } }),
      'Moved 12px left'
    );
    assert.equal(
      formatDraftDescription({ propertyName: 'move', beforeValue: { x: 0, y: 0 }, afterValue: { x: 24, y: 0 } }),
      'Moved 24px right'
    );
    assert.equal(
      formatDraftDescription({ propertyName: 'move', beforeValue: { x: 0, y: 0 }, afterValue: { x: 0, y: 16 } }),
      'Moved 16px down'
    );
    assert.equal(
      formatDraftDescription({ propertyName: 'move', beforeValue: { x: 0, y: 0 }, afterValue: { x: 0, y: -20 } }),
      'Moved 20px up'
    );
    assert.equal(
      formatDraftDescription({ propertyName: 'fontSize', beforeValue: 'text-4xl', afterValue: 'text-7xl' }),
      'Font size: 4xl → 7xl'
    );

    // 2. Element identity on every draft entry
    const entry1: DraftEntry = {
      id: 'd1',
      layerKey: 'hero-title',
      layerName: 'Hero heading',
      tagName: 'h1',
      filePath: 'app/page.tsx',
      line: 42,
      column: 7,
      propertyGroup: 'size',
      propertyName: 'maxWidth',
      beforeValue: '48rem',
      afterValue: '36rem',
    };
    assert.equal(entry1.layerName, 'Hero heading');
    assert.equal(entry1.tagName, 'h1');
    assert.equal(entry1.filePath, 'app/page.tsx');
    assert.equal(entry1.line, 42);

    // 3. Grouping into net changes (first before, last after)
    const entry2: DraftEntry = {
      id: 'd2',
      layerKey: 'hero-title',
      layerName: 'Hero heading',
      tagName: 'h1',
      filePath: 'app/page.tsx',
      line: 42,
      column: 7,
      propertyGroup: 'size',
      propertyName: 'maxWidth',
      beforeValue: '36rem',
      afterValue: '34.25rem',
    };

    const grouped = groupDraftEntries([entry1, entry2]);
    assert.equal(grouped.length, 1, 'Two consecutive edits on same property must collapse to 1 net change');
    assert.equal(grouped[0].beforeValue, '48rem', 'Net before must be the first beforeValue');
    assert.equal(grouped[0].afterValue, '34.25rem', 'Net after must be the last afterValue');
    assert.equal(grouped[0].description, 'Max width: 48rem → 34.25rem');

    // 4. Net-zero cancellation
    const entry3: DraftEntry = {
      id: 'd3',
      layerKey: 'hero-title',
      layerName: 'Hero heading',
      tagName: 'h1',
      filePath: 'app/page.tsx',
      line: 42,
      column: 7,
      propertyGroup: 'size',
      propertyName: 'maxWidth',
      beforeValue: '34.25rem',
      afterValue: '48rem', // Returned to original!
    };
    const cancelled = groupDraftEntries([entry1, entry2, entry3]);
    assert.equal(cancelled.length, 0, 'Net-zero edits that return to original must disappear from the count');

    // 5. Implausible value flagging
    const normalMove: DraftEntry = {
      id: 'd4',
      layerKey: 'card-1',
      layerName: 'Card',
      tagName: 'div',
      filePath: 'app/page.tsx',
      line: 60,
      propertyGroup: 'move',
      propertyName: 'move',
      beforeValue: { x: 0, y: 0 },
      afterValue: { x: 120, y: 40 },
    };
    assert.equal(detectImplausibleValue(normalMove), null);

    const hugeMove: DraftEntry = {
      id: 'd5',
      layerKey: 'card-1',
      layerName: 'Card',
      tagName: 'div',
      filePath: 'app/page.tsx',
      line: 60,
      propertyGroup: 'move',
      propertyName: 'move',
      beforeValue: { x: 0, y: 0 },
      afterValue: { x: 927, y: 0 }, // > 500px!
    };
    const flaggedMove = detectImplausibleValue(hugeMove);
    assert.ok(flaggedMove, 'Move over 500px must be flagged');
    assert.ok(flaggedMove.message.includes('500px'));

    const hugeWidth: DraftEntry = {
      id: 'd6',
      layerKey: 'card-1',
      layerName: 'Card',
      tagName: 'div',
      filePath: 'app/page.tsx',
      line: 60,
      propertyGroup: 'size',
      propertyName: 'width',
      beforeValue: '400px',
      afterValue: '4200px', // > 4000px!
    };
    const flaggedWidth = detectImplausibleValue(hugeWidth);
    assert.ok(flaggedWidth, 'Width over 4000px must be flagged');
    assert.ok(flaggedWidth.message.includes('4000px'));

    console.log('✅ ALL A4 DRAFT MODEL TESTS PASSED');
  } finally {
    assertUnchanged(protectedBefore, snapshot());
  }
}

run().catch((err) => {
  console.error('RAW FAILURE:', err);
  process.exit(1);
});
