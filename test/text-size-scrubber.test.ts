import assert from 'node:assert/strict';
import {
  FONT_SIZE_SCALE,
  findNearestFontSizeStep,
  calculateScrubbedFontSize,
  isTextTag,
} from '../components/slightnudge/text-size-scrubber';

console.log('Testing Text Size Scrubber logic...');

// 1. Text element detection
assert.equal(isTextTag('h1'), true);
assert.equal(isTextTag('h2'), true);
assert.equal(isTextTag('p'), true);
assert.equal(isTextTag('span'), true);
assert.equal(isTextTag('button'), true);
assert.equal(isTextTag('div'), false);
assert.equal(isTextTag('section'), false);
console.log('PASS: isTextElement detection');

// 2. Nearest font size step resolution
const step72 = findNearestFontSizeStep('text-7xl');
assert.equal(step72.token, 'text-7xl');
assert.equal(step72.px, 72);

const stepFromPx = findNearestFontSizeStep('36px');
assert.equal(stepFromPx.token, 'text-4xl');
assert.equal(stepFromPx.px, 36);

const stepFromNumber = findNearestFontSizeStep(48);
assert.equal(stepFromNumber.token, 'text-5xl');
assert.equal(stepFromNumber.px, 48);

const stepFromArbitrary = findNearestFontSizeStep('70px');
assert.equal(stepFromArbitrary.token, 'text-7xl'); // 70px is closest to 72px

console.log('PASS: findNearestFontSizeStep resolution');

// 3. Scrubbing UP increases text size
// Starting from 36px (text-4xl), moving up by 32px (2 steps of 16px) -> text-6xl (60px)
const startStep = findNearestFontSizeStep('text-4xl'); // index 7 (36px)
const scrubbedUp = calculateScrubbedFontSize(startStep, -32, 16);
assert.equal(scrubbedUp.changed, true);
assert.equal(scrubbedUp.step.token, 'text-6xl');
assert.equal(scrubbedUp.step.px, 60);

// 4. Scrubbing DOWN lowers text size
// Starting from 72px (text-7xl), moving down by 48px (3 steps of 16px) -> text-4xl (36px)
const start72 = findNearestFontSizeStep('text-7xl'); // index 10 (72px)
const scrubbedDown = calculateScrubbedFontSize(start72, 48, 16);
assert.equal(scrubbedDown.changed, true);
assert.equal(scrubbedDown.step.token, 'text-4xl');
assert.equal(scrubbedDown.step.px, 36);

// 5. Clamping at bounds
// Moving up by 1000px clamps at text-9xl (128px)
const clampMax = calculateScrubbedFontSize(start72, -1000, 16);
assert.equal(clampMax.step.token, 'text-9xl');
assert.equal(clampMax.step.px, 128);

// Moving down by 1000px clamps at text-xs (12px)
const clampMin = calculateScrubbedFontSize(start72, 1000, 16);
assert.equal(clampMin.step.token, 'text-xs');
assert.equal(clampMin.step.px, 12);

// Zero delta has no change
const noChange = calculateScrubbedFontSize(start72, 0, 16);
assert.equal(noChange.changed, false);
assert.equal(noChange.step.token, 'text-7xl');

console.log('PASS: calculateScrubbedFontSize up/down and clamping');

console.log('✅ ALL TEXT SIZE SCRUBBER TESTS PASSED');
