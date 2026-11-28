/**
 * Interactive Text Size Scrubber
 *
 * Allows users to scrub text size up or down by holding cursor down in the middle
 * of a text selection or middle handle and dragging up (increases size) or down (lowers size).
 */

export interface FontSizeStep {
  token: string;
  px: number;
  rem: number;
  label: string;
}

export const FONT_SIZE_SCALE: readonly FontSizeStep[] = [
  { token: 'text-xs', px: 12, rem: 0.75, label: '12px (text-xs)' },
  { token: 'text-sm', px: 14, rem: 0.875, label: '14px (text-sm)' },
  { token: 'text-base', px: 16, rem: 1, label: '16px (text-base)' },
  { token: 'text-lg', px: 18, rem: 1.125, label: '18px (text-lg)' },
  { token: 'text-xl', px: 20, rem: 1.25, label: '20px (text-xl)' },
  { token: 'text-2xl', px: 24, rem: 1.5, label: '24px (text-2xl)' },
  { token: 'text-3xl', px: 30, rem: 1.875, label: '30px (text-3xl)' },
  { token: 'text-4xl', px: 36, rem: 2.25, label: '36px (text-4xl)' },
  { token: 'text-5xl', px: 48, rem: 3, label: '48px (text-5xl)' },
  { token: 'text-6xl', px: 60, rem: 3.75, label: '60px (text-6xl)' },
  { token: 'text-7xl', px: 72, rem: 4.5, label: '72px (text-7xl)' },
  { token: 'text-8xl', px: 96, rem: 6, label: '96px (text-8xl)' },
  { token: 'text-9xl', px: 128, rem: 8, label: '128px (text-9xl)' },
];

/**
 * Checks if the given HTML tag represents editable text.
 */
export function isTextTag(tag?: string, classes?: string): boolean {
  if (!tag) return false;
  if (/^(h[1-6]|p|span|a|button|label|strong|em|b|i|small)$/i.test(tag)) return true;
  if (/^div$/i.test(tag) && classes && /\btext-(?:xs|sm|base|lg|xl|[2-9]xl)\b/.test(classes)) return true;
  return false;
}

/**
 * Finds the nearest Tailwind font size step from a class token, pixel string, or numeric value.
 */
export function findNearestFontSizeStep(fontSizeValue: string | number): FontSizeStep {
  if (typeof fontSizeValue === 'string') {
    // 1. Direct token match
    const byToken = FONT_SIZE_SCALE.find(s => s.token === fontSizeValue);
    if (byToken) return byToken;

    // 2. Token match inside class string (e.g. "font-bold text-4xl")
    const match = fontSizeValue.match(/\btext-(xs|sm|base|lg|xl|[2-9]xl)\b/);
    if (match) {
      const found = FONT_SIZE_SCALE.find(s => s.token === match[0]);
      if (found) return found;
    }

    // 2.5 Arbitrary pixel/length token (e.g. "text-[53px]" or "text-[length:53px]")
    const arbitrary = fontSizeValue.match(/\btext-\[(?:length:)?(\d+(?:\.\d+)?)px\]/);
    if (arbitrary) {
      const px = parseFloat(arbitrary[1]);
      if (!Number.isNaN(px)) return findClosestStepByPx(px);
    }

    // 3. Pixel string match (e.g. "36px")
    const pxNum = parseFloat(fontSizeValue);
    if (!Number.isNaN(pxNum)) {
      return findClosestStepByPx(pxNum);
    }
  } else if (typeof fontSizeValue === 'number' && Number.isFinite(fontSizeValue)) {
    return findClosestStepByPx(fontSizeValue);
  }

  // Default to text-base (16px)
  return FONT_SIZE_SCALE[2];
}

function findClosestStepByPx(targetPx: number): FontSizeStep {
  let closest = FONT_SIZE_SCALE[0];
  let minDiff = Math.abs(closest.px - targetPx);

  for (let i = 1; i < FONT_SIZE_SCALE.length; i++) {
    const step = FONT_SIZE_SCALE[i];
    const diff = Math.abs(step.px - targetPx);
    if (diff < minDiff) {
      minDiff = diff;
      closest = step;
    }
  }

  return closest;
}

/**
 * Calculates the resulting font size step and raw pixel preview when scrubbing.
 * deltaY is (currentClientY - startClientY).
 * Moving UP (deltaY < 0): increases font size.
 * Moving DOWN (deltaY > 0): decreases font size.
 */
export function calculateScrubbedFontSize(
  startStep: FontSizeStep,
  deltaY: number,
  pxSensitivity = 14
): {
  step: FontSizeStep;
  rawPx: number;
  changed: boolean;
  stepOffset: number;
} {
  const startIndex = FONT_SIZE_SCALE.findIndex(s => s.token === startStep.token);
  const baseIndex = startIndex >= 0 ? startIndex : 2;

  // Moving up (negative deltaY) increases index
  const stepOffset = Math.trunc(-deltaY / pxSensitivity);
  const targetIndex = Math.max(0, Math.min(FONT_SIZE_SCALE.length - 1, baseIndex + stepOffset));
  const newStep = FONT_SIZE_SCALE[targetIndex];

  // Continuous raw pixel interpolation for ultra-smooth 60fps live canvas preview
  const rawPx = Math.max(10, Math.min(160, Math.round(startStep.px - deltaY * 0.4)));

  return {
    step: newStep,
    rawPx,
    changed: newStep.token !== startStep.token,
    stepOffset,
  };
}

/**
 * Returns the exact Tailwind font-size token for a pixel value:
 * named scale preset when exact, otherwise arbitrary `text-[<px>px]`.
 */
export function exactFontSizeStep(px: number): FontSizeStep {
  const rounded = Math.max(10, Math.min(160, Math.round(px)));
  const exact = FONT_SIZE_SCALE.find(s => s.px === rounded);
  if (exact) return exact;
  return {
    token: `text-[${rounded}px]`,
    px: rounded,
    rem: Number((rounded / 16).toFixed(4)),
    label: `${rounded}px`,
  };
}
