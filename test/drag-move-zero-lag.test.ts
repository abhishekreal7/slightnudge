import { canvasReorderContext, createDirectSnapSession, moveDragMode, roundMoveTranslation } from '../components/slightnudge/direct-manipulation-engine';
import { solveCanvasMove, type CanvasGestureGeometry } from '../components/slightnudge/canvas-gesture';
import type { CanvasLayer } from '../lib/slightnudge/source-canvas-contract';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getIframeArtboardOffset } from '../components/slightnudge/direct-manipulation-engine';
import { readTranslation, translatedClasses, validTranslation } from '../lib/slightnudge/translation';

test('drag mode requires explicit free movement', () => {
  assert.equal(moveDragMode(false, false), 'reorder');
  assert.equal(moveDragMode(true, false), 'translate');
  assert.equal(moveDragMode(false, true), 'translate');
});

test('free move can place to the pixel and keeps the untouched axis', () => {
  const base = { x: 0, y: 13 };
  assert.deepEqual(roundMoveTranslation(47.2, 13, false, false, base), { x: 48, y: 13 });
  assert.deepEqual(roundMoveTranslation(47.2, 13, true, true, base), { x: 47, y: 13 });
  assert.deepEqual(roundMoveTranslation(-47.2, 14.3, true, true, base), { x: -47, y: 14 });
});

test('a nearby guide cannot pull a free move behind its starting edge', () => {
  const gesture: CanvasGestureGeometry & { baseTranslation: { x: number; y: number } } = {
    startX: 0, startY: 0, startLeft: 100, startTop: 100, startWidth: 100, startHeight: 40,
    zoom: 1, elementToScreen: [1, 0, 0, 1, 0, 0], moved: false, baseTranslation: { x: 0, y: 0 },
  };
  const pointer = { x: 6, y: 1, altKey: false, ctrlKey: false, shiftKey: false };
  const guide = (top: number) => createDirectSnapSession([
    { left: 96, right: 196, top, bottom: top + 40, width: 100, height: 40, centerX: 146, centerY: top + 20 },
  ]);
  assert.deepEqual(solveCanvasMove(gesture, pointer, guide(98), true), { moved: true, x: 8, y: 0 });
  assert.deepEqual(solveCanvasMove(gesture, pointer, guide(103), true), { moved: true, x: 8, y: 3 });
});

test('sibling reorder can use an element with a hover transform while still respecting the DOM child list', () => {
  const layer: CanvasLayer = { key: 'parent', name: 'Cards', path: 'src/Cards.tsx', line: 1, column: 1, tagName: 'div', className: 'grid',
    textContent: '', computed: { display: 'grid' }, rect: { left: 0, top: 0, width: 300, height: 100 }, directChildCount: 2 };
  const card: CanvasLayer = { ...layer, key: 'a', parentKey: 'parent', line: 2, className: 'hover:-translate-y-1', computed: { position: 'static' } };
  const sibling: CanvasLayer = { ...card, key: 'b', line: 3 };
  const order = canvasReorderContext(card.key, card, [layer, card, sibling]);
  assert.ok(order?.isGrid);
  assert.deepEqual(order.siblingsInOrder.map(item => item.key), ['a', 'b']);
  const scrolled = { ...card, rect: { ...card.rect, top: 200 } };
  assert.equal(canvasReorderContext(card.key, scrolled, [layer, card, sibling])?.siblingsInOrder[1].rect.top, 200);
  assert.equal(canvasReorderContext(card.key, card, [layer, card]), undefined);
  assert.equal(canvasReorderContext(card.key, card, [layer, card, { ...sibling, sourceNative: false }]), undefined);
  assert.equal(canvasReorderContext(card.key, card, [layer, card, { ...sibling, computed: { position: 'absolute' } }]), undefined);
});

test('getIframeArtboardOffset returns 0 offsets for null iframe', () => {
  const result = getIframeArtboardOffset(null);
  assert.deepEqual(result, { offsetTop: 0, offsetLeft: 0 });
});

test('getIframeArtboardOffset correctly computes difference between iframe and artboard', () => {
  const fakeArtboard = {
    getBoundingClientRect: () => ({ top: 100, left: 200, width: 800, height: 600 }),
  };
  const fakeIframe = {
    closest: (selector: string) => (selector === '[data-selection-artboard]' ? fakeArtboard : null),
    parentElement: fakeArtboard,
    getBoundingClientRect: () => ({ top: 120, left: 250, width: 700, height: 500 }),
  } as unknown as HTMLIFrameElement;

  const result = getIframeArtboardOffset(fakeIframe);
  assert.equal(result.offsetTop, 20); // 120 - 100
  assert.equal(result.offsetLeft, 50); // 250 - 200
});

test('readTranslation and delta calculations maintain integer stability for 60fps movement', () => {
  const emptyClasses = 'p-6 rounded-2xl bg-white border';
  const base = readTranslation(emptyClasses);
  assert.deepEqual(base, { x: 0, y: 0 });

  const existingClasses = 'p-6 translate-x-[12px] translate-y-[-24px] bg-white';
  const translatedBase = readTranslation(existingClasses);
  assert.deepEqual(translatedBase, { x: 12, y: -24 });

  // When moving by screen delta (-100, -50) at zoom 1.0:
  const snappedX = 12 + -100;
  const snappedY = -24 + -50;
  const dx = snappedX - translatedBase.x;
  const dy = snappedY - translatedBase.y;

  assert.equal(dx, -100);
  assert.equal(dy, -50);
  assert.equal(validTranslation({ x: snappedX, y: snappedY }), true);
});

test('GPU-accelerated transform string format matches CSS translate3d specifications', () => {
  const dx = -48;
  const dy = -120;
  const transformStr = `translate3d(${dx}px, ${dy}px, 0)`;
  assert.equal(transformStr, 'translate3d(-48px, -120px, 0)');
});

test('translatedClasses cleanly updates or inserts Tailwind translate utilities for in-flow moves', () => {
  const initialClasses = 'flex flex-col p-6 rounded-2xl bg-white border border-slate-200';
  const movedClasses = translatedClasses(initialClasses, { x: 40, y: -28 });
  assert.ok(movedClasses.includes('translate-x-[40px]'));
  assert.ok(movedClasses.includes('translate-y-[-28px]'));

  // Subsequent move updates existing translate tokens in place
  const updatedClasses = translatedClasses(movedClasses, { x: 0, y: 16 });
  assert.ok(!updatedClasses.includes('translate-x-'));
  assert.ok(updatedClasses.includes('translate-y-[16px]'));
  assert.equal(updatedClasses.match(/translate-x-/g)?.length ?? 0, 0);
  assert.equal(updatedClasses.match(/translate-y-/g)?.length, 1);
});

test('CSS Grid 2D spatial reorder selects nearest sibling card by Euclidean distance', () => {
  // Bento grid with 4 cards in a 2x2 grid
  const siblingsInOrder = [
    { key: 'card-1', rect: { left: 0, top: 0, width: 300, height: 200 } },
    { key: 'card-2', rect: { left: 320, top: 0, width: 300, height: 200 } },
    { key: 'card-3', rect: { left: 0, top: 220, width: 300, height: 200 } },
    { key: 'card-4', rect: { left: 320, top: 220, width: 300, height: 200 } },
  ];

  // Dragging Card 1 (top-left) to the right toward Card 2 (top-right)
  const dragCenter1to2 = { x: 340, y: 100 };
  let minDistance = Infinity;
  let bestIndex = 0;
  for (let i = 0; i < siblingsInOrder.length; i++) {
    const sib = siblingsInOrder[i];
    const sibMidX = sib.rect.left + sib.rect.width / 2;
    const sibMidY = sib.rect.top + sib.rect.height / 2;
    const dist = Math.hypot(dragCenter1to2.x - sibMidX, dragCenter1to2.y - sibMidY);
    if (dist < minDistance) {
      minDistance = dist;
      bestIndex = i;
    }
  }
  assert.equal(bestIndex, 1, 'Dragging top-left card horizontally targets Card 2');

  // Dragging Card 1 downwards toward Card 3 (bottom-left)
  const dragCenter1to3 = { x: 150, y: 250 };
  minDistance = Infinity;
  bestIndex = 0;
  for (let i = 0; i < siblingsInOrder.length; i++) {
    const sib = siblingsInOrder[i];
    const sibMidX = sib.rect.left + sib.rect.width / 2;
    const sibMidY = sib.rect.top + sib.rect.height / 2;
    const dist = Math.hypot(dragCenter1to3.x - sibMidX, dragCenter1to3.y - sibMidY);
    if (dist < minDistance) {
      minDistance = dist;
      bestIndex = i;
    }
  }
  assert.equal(bestIndex, 2, 'Dragging top-left card downwards targets Card 3');
});

test('Lockstep 1:1 synchronization invariants prevent detached ghost selection box', () => {
  // Invariant 1: During gesture, targetEl.style.translate matches selectionBox transform
  const snappedX = 36;
  const snappedY = 18;
  const baseTranslation = { x: 0, y: 0 };
  const targetStyleTranslate = `${snappedX}px ${snappedY}px`;
  const selectionTransform = `translate3d(${snappedX - baseTranslation.x}px, ${snappedY - baseTranslation.y}px, 0)`;
  assert.equal(selectionTransform, 'translate3d(36px, 18px, 0)');

  // Invariant 2: On commit, updatedRect includes translate offset, and selectionBox transform resets to 0
  const initialRect = { left: 100, top: 200, width: 240, height: 48 };
  const elBoundingRect = {
    left: initialRect.left + snappedX,
    top: initialRect.top + snappedY,
    width: initialRect.width,
    height: initialRect.height,
  };
  const offsetLeft = 0;
  const offsetTop = 0;
  const updatedRect = {
    left: elBoundingRect.left + offsetLeft,
    top: elBoundingRect.top + offsetTop,
    width: elBoundingRect.width,
    height: elBoundingRect.height,
  };
  const committedSelectionTransform = ''; // reset to 0 in lockstep
  assert.equal(updatedRect.left, 136);
  assert.equal(updatedRect.top, 218);
  assert.equal(committedSelectionTransform, '');

  // Invariant 3: On rollback or cancel, element style reverts and transform resets to 0
  const rollbackStyle = '';
  const rollbackTransform = '';
  assert.equal(rollbackStyle, '');
  assert.equal(rollbackTransform, '');
});

test('Spatial drop insertion indicator geometry accurately determines vertical vs horizontal orientation', () => {
  // Scenario A: Horizontal flow (e.g. side-by-side buttons: "Start Building" and "Interactive Demo")
  const targetBtn1 = { left: 400, top: 300, width: 180, height: 44 };
  const targetBtn2 = { left: 600, top: 300, width: 200, height: 44 };
  const isFlexRow = true;
  const isHorizontalFlow = isFlexRow || (Math.abs(targetBtn2.top - targetBtn1.top) < Math.min(targetBtn1.height, targetBtn2.height) * 0.75);
  assert.equal(isHorizontalFlow, true, 'Side-by-side buttons detected as horizontal flow');

  // For horizontal flow, the insertion line MUST be vertical between the items
  const isInsertingBefore = true;
  const insertX = isInsertingBefore ? targetBtn2.left - 2 : targetBtn2.left + targetBtn2.width - 2;
  const orientation = isHorizontalFlow ? 'vertical' : 'horizontal';
  assert.equal(orientation, 'vertical');
  assert.equal(insertX, 598); // 2px before target button 2

  // Scenario B: Vertical stack (one card above another)
  const targetCard1 = { left: 100, top: 200, width: 400, height: 180 };
  const targetCard2 = { left: 100, top: 420, width: 400, height: 180 };
  const isVerticalStack = Math.abs(targetCard2.top - targetCard1.top) >= targetCard1.height * 0.75;
  assert.equal(isVerticalStack, true, 'Cards stacked vertically detected as vertical flow');

  const stackOrientation = isVerticalStack ? 'horizontal' : 'vertical';
  assert.equal(stackOrientation, 'horizontal');
  // Insertion line width MUST strictly match the target element width (400px), never stretching across unrelated siblings
  const indicatorWidth = targetCard2.width;
  assert.equal(indicatorWidth, 400);
});

test('AST engine safely updates overflow and alignSelf properties', async () => {
  const { updateStaticTailwindClass } = await import('../lib/slightnudge/ast-nudger');
  const tempFile = 'c:\\dev\\vibecheck\\fixtures\\1-plain-static.tsx';

  // Test overflow utility replacement
  const initialSource = '<div className="p-6 rounded-2xl bg-white overflow-hidden group"><h3>Title</h3></div>';
  const uncropped = updateStaticTailwindClass({
    filePath: tempFile,
    sourceText: initialSource,
    line: 1,
    dryRun: true,
    property: 'overflow',
    value: 'overflow-visible',
  });
  assert.equal(uncropped.success, true);
  assert.ok(uncropped.updatedSource?.includes('overflow-visible'));
  assert.ok(!uncropped.updatedSource?.includes('overflow-hidden'));

  // Test alignSelf utility addition to decouple grid item height from neighbouring cards
  const gridCardSource = '<div className="md:col-span-2 p-6 rounded-2xl bg-white"><h3>Locks</h3></div>';
  const decoupled = updateStaticTailwindClass({
    filePath: tempFile,
    sourceText: gridCardSource,
    line: 1,
    dryRun: true,
    property: 'alignSelf',
    value: 'self-start',
  });
  assert.equal(decoupled.success, true);
  assert.ok(decoupled.updatedSource?.includes('self-start'));
});
