import test from 'node:test';
import assert from 'node:assert/strict';

function isPointInPoly(pt: { x: number; y: number }, poly: Array<{ x: number; y: number }>) {
  if (poly.length < 3) return false;
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x, yi = poly[i].y;
    const xj = poly[j].x, yj = poly[j].y;
    const intersect = ((yi > pt.y) !== (yj > pt.y)) && (pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi) + xi);
    if (intersect) inside = !inside;
  }
  return inside;
}

function findEnclosedLayers(
  poly: Array<{ x: number; y: number }>,
  layers: Array<{ key: string; parentKey?: string; tagName: string; rect?: { left: number; top: number; width: number; height: number } }>
) {
  const enclosed = layers.filter(layer => {
    if (!layer.rect || layer.rect.width <= 0 || layer.rect.height <= 0) return false;
    if (['html', 'body'].includes(layer.tagName.toLowerCase())) return false;
    const r = layer.rect;
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    return isPointInPoly({ x: cx, y: cy }, poly) ||
      isPointInPoly({ x: r.left, y: r.top }, poly) ||
      isPointInPoly({ x: r.left + r.width, y: r.top + r.height }, poly);
  });

  // Top-most ancestor filtering: if an ancestor is enclosed, drop its descendants
  const enclosedKeys = new Set(enclosed.map(l => l.key));
  return enclosed.filter(layer => {
    let cur = layer.parentKey;
    while (cur) {
      if (enclosedKeys.has(cur)) return false;
      const parent = layers.find(l => l.key === cur);
      cur = parent?.parentKey;
    }
    return true;
  });
}

test('isPointInPoly accurately identifies inside and outside points', () => {
  // A circular polygon approximation centered at (100, 100) with radius 50
  const circlePoly: Array<{ x: number; y: number }> = [];
  const N = 24;
  for (let i = 0; i < N; i++) {
    const angle = (i / N) * 2 * Math.PI;
    circlePoly.push({
      x: 100 + Math.cos(angle) * 50,
      y: 100 + Math.sin(angle) * 50,
    });
  }

  // Inside
  assert.equal(isPointInPoly({ x: 100, y: 100 }, circlePoly), true);
  assert.equal(isPointInPoly({ x: 110, y: 110 }, circlePoly), true);
  assert.equal(isPointInPoly({ x: 80, y: 90 }, circlePoly), true);

  // Outside
  assert.equal(isPointInPoly({ x: 20, y: 20 }, circlePoly), false);
  assert.equal(isPointInPoly({ x: 160, y: 100 }, circlePoly), false);
  assert.equal(isPointInPoly({ x: 100, y: 160 }, circlePoly), false);
});

test('findEnclosedLayers identifies elements circled by lasso and filters descendants', () => {
  // Circling region around (200, 200) with size 150x150
  const poly = [
    { x: 100, y: 100 },
    { x: 300, y: 100 },
    { x: 300, y: 300 },
    { x: 100, y: 300 },
  ];

  const layers = [
    {
      key: 'card-1',
      tagName: 'div',
      rect: { left: 120, top: 120, width: 140, height: 140 },
    },
    {
      key: 'card-1-heading',
      parentKey: 'card-1',
      tagName: 'h3',
      rect: { left: 130, top: 130, width: 100, height: 24 },
    },
    {
      key: 'card-1-badge',
      parentKey: 'card-1',
      tagName: 'span',
      rect: { left: 130, top: 160, width: 60, height: 20 },
    },
    {
      key: 'card-outside',
      tagName: 'div',
      rect: { left: 400, top: 400, width: 120, height: 120 },
    },
  ];

  const results = findEnclosedLayers(poly, layers);
  // Only the top-level 'card-1' should be selected, NOT its children
  assert.equal(results.length, 1);
  assert.equal(results[0].key, 'card-1');
});
