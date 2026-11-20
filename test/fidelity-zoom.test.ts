import assert from 'node:assert/strict';
import { computeZoomAnchorScroll } from '../components/slightnudge/direct-manipulation-engine';

const current = {
  cursorScreenX: 120, cursorScreenY: 100,
  containerBoxLeft: 0, containerBoxTop: 0,
  containerClientWidth: 600, containerClientHeight: 400,
  scrollLeft: 0, scrollTop: 0, currentLeft: 0, currentTop: 0,
  currentScale: 3, scaleMultiplier: 2,
};
const zoom = computeZoomAnchorScroll(current);
assert.equal(zoom.nextScale, 4, 'wheel zoom should reach 400 percent but not exceed it');
assert.deepEqual(zoom.anchor, { x: 120, y: 100, worldX: 40, worldY: 33.33333333333333 });
console.log('PASS 400 percent zoom cap preserves the point under the pointer');

