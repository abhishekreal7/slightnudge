import type { GestureBox } from './desktop-gesture-contract';

const marker = 'data-sn-preview-backdrop-budget';
const blurPattern = /^blur\(([\d.]+)px\)$/;
const missedFrameWindowMs = 1200;
const largeDecorationArea = 100_000;
const moveStartupFrames = 3;
type Effect = 'backdrop' | 'decoration';
type PrimeEffect = 'backdrop' | 'move' | 'resize';

function hasLargeBlur(value: string) {
  const radius = blurPattern.exec(value)?.[1];
  return radius !== undefined && Number(radius) >= 8;
}

function paintEffect(element: Element): Effect | undefined {
  const css = getComputedStyle(element);
  if (hasLargeBlur(css.backdropFilter)) return 'backdrop';
  if (css.pointerEvents === 'none' && (css.position === 'absolute' || css.position === 'fixed') &&
    element.matches('div, span') && !element.childElementCount && !element.textContent?.trim() && hasLargeBlur(css.filter)) {
    return 'decoration';
  }
}

function needsBackdropContext(element: Element) {
  const position = getComputedStyle(element).position;
  // Fixed and sticky surfaces already stack independently and contain
  // absolute descendants. Check for the cases that still need a backdrop root.
  if (position !== 'fixed' && position !== 'sticky') return true;
  const hasPositionedEffect = (css: CSSStyleDeclaration) => css.position === 'fixed' || css.backdropFilter !== 'none';
  const hasPositionedPseudo = (node: Element) => ['::before', '::after'].some(pseudo => {
    const css = getComputedStyle(node, pseudo);
    return css.content !== 'none' && css.content !== 'normal' && hasPositionedEffect(css);
  });
  if (hasPositionedPseudo(element) || element.shadowRoot || element.localName.includes('-')) return true;
  return Array.from(element.querySelectorAll('*')).some(child => {
    return child.shadowRoot || child.localName.includes('-') ||
      hasPositionedEffect(getComputedStyle(child)) || hasPositionedPseudo(child);
  });
}

function hasAcceleratedRenderer() {
  // Keep the probe local to this preview. The renderer identity is never stored or sent.
  try {
    const gl = document.createElement('canvas').getContext('webgl', { failIfMajorPerformanceCaveat: true });
    if (!gl) return false;
    try {
      const info = gl.getExtension('WEBGL_debug_renderer_info');
      const renderer: unknown = info && gl.getParameter(info.UNMASKED_RENDERER_WEBGL);
      return typeof renderer === 'string' && renderer.length > 0 &&
        !/swiftshader|llvmpipe|softpipe|software|basic render driver/i.test(renderer);
    } finally {
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
  } catch {
    return false;
  }
}

// Software compositing can spend a complete frame blurring the pixels behind
// large translucent surfaces. Keep their backdrop root, stacking context and
// containing block while temporarily omitting the blur under frame pressure.
export function createPreviewBackdropBudget() {
  let target: HTMLElement | null = null;
  let walking: TreeWalker | null = null;
  let scanTask: number | undefined;
  let scanComplete = false;
  let accelerated: boolean | undefined;
  let candidates: { element: Element; effect: Effect }[] = [];
  let simplified: Element[] = [];
  let style: HTMLStyleElement | undefined;
  let clip: GestureBox | undefined;
  let previousFrame: number | undefined;
  let lastMissedFrame: number | undefined;
  let lastIdlePressure: number | undefined;
  let pressure = false;
  let pendingPrime: PrimeEffect | undefined;
  let primeDelayFrames = 0;
  let rescanned = false;
  let level = 0;
  const hasIdleCallback = typeof window.requestIdleCallback === 'function';

  function prepare() {
    if (!target || accelerated || scanComplete || scanTask !== undefined) return;
    walking ??= document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT);
    scanTask = hasIdleCallback ? window.requestIdleCallback(scan, { timeout: 250 }) : window.setTimeout(scan, 32);
  }

  function scan(idle?: IdleDeadline) {
    scanTask = undefined;
    if (!target || !walking) return;
    const deadline = performance.now() + 3;
    while (performance.now() < deadline && (!idle || idle.didTimeout || idle.timeRemaining() > 1)) {
      const element = walking.nextNode() as Element | null;
      if (!element) {
        walking = null;
        scanComplete = true;
        return;
      }
      if (element.contains(target) || target.contains(element) || element.hasAttribute(marker)) continue;
      const effect = paintEffect(element);
      if (!effect) continue;
      // Pages without eligible effects never initialize a graphics probe.
      accelerated ??= hasAcceleratedRenderer();
      if (accelerated) {
        walking = null;
        scanComplete = true;
        return;
      }
      installRules();
      candidates.push({ element, effect });
    }
    prepare();
  }

  function installRules() {
    if (!style) {
      style = document.createElement('style');
      style.dataset.snPreviewBackdropBudgetRules = '';
      style.textContent = `@layer slightnudge-preview-backdrop-budget {
        [${marker}^="backdrop"] { backdrop-filter: none !important; }
        [${marker}="backdrop-context"] { will-change: backdrop-filter !important; }
        [${marker}="decoration"] { will-change: filter !important; filter: none !important; }
      }`;
      document.head.prepend(style);
    }
  }

  function simplify(pass: Effect | PrimeEffect) {
    const selection = target;
    if (!clip || !selection) return;
    const left = Math.max(0, clip.left), top = Math.max(0, clip.top);
    const right = Math.min(innerWidth, clip.left + clip.width), bottom = Math.min(innerHeight, clip.top + clip.height);
    if (right <= left || bottom <= top) return;
    // Batch reads before changing how any layer paints.
    const visible: { element: Element; value: Effect | 'backdrop-context' }[] = [];
    let skippedContext = false;
    for (const { element, effect } of candidates) {
      if (pass !== 'resize' && effect !== (pass === 'move' ? 'backdrop' : pass)) continue;
      if (!element.isConnected || element.hasAttribute(marker) ||
        selection.contains(element) || element.contains(selection) || paintEffect(element) !== effect) continue;
      const rect = element.getBoundingClientRect();
      const minArea = pass === 'resize' && effect === 'decoration' ? largeDecorationArea : 10_000;
      if (rect.width * rect.height < minArea || rect.right <= left || rect.bottom <= top || rect.left >= right || rect.top >= bottom) continue;
      const value = effect === 'backdrop' && needsBackdropContext(element) ? 'backdrop-context' : effect;
      // Move can reuse the existing tiles. Leave surfaces that need their
      // backdrop context alone while still simplifying independent blurs.
      if (pass === 'move' && value === 'backdrop-context') {
        skippedContext = true;
        continue;
      }
      visible.push({ element, value });
    }
    if (!visible.length) return;
    for (const { element, value } of visible) {
      element.setAttribute(marker, value);
      simplified.push(element);
    }
    return { backdrop: visible.some(({ value }) => value !== 'decoration'), skippedContext };
  }

  function prime() {
    if (!pendingPrime || !scanComplete || primeDelayFrames > 0) return;
    const pass = pendingPrime;
    pendingPrime = undefined;
    // Resize invalidates tiles when content reflows, including large decorative
    // blurs. Reuse the pressure fallback for smaller effects.
    const reduced = simplify(pass);
    if (reduced) {
      if (reduced.backdrop && !reduced.skippedContext) level = 1;
      pressure = false;
      lastMissedFrame = undefined;
    }
  }

  function reduceEffects() {
    if (!scanComplete || level === 2 || !pressure) return;
    const effect = level === 0 ? 'backdrop' : 'decoration';
    if (!simplify(effect) && !rescanned && !simplified.length) {
      // Imported pages can mount new surfaces after the selection was prepared.
      rescanned = true;
      scanComplete = false;
      candidates = [];
      prepare();
      return;
    }
    level++;
    // Require fresh misses after a simplification before changing another effect.
    pressure = false;
    lastMissedFrame = undefined;
  }

  function finish() {
    clip = undefined;
    pendingPrime = undefined;
    primeDelayFrames = 0;
    rescanned = false;
    level = 0;
    previousFrame = undefined;
    lastMissedFrame = undefined;
    lastIdlePressure = undefined;
    pressure = false;
    for (const element of simplified) element.removeAttribute(marker);
    simplified = [];
  }

  return {
    shouldPromoteMoveLayer() {
      // A forced layer can make a software compositor redraw expensive quads on every Move frame.
      return accelerated !== false;
    },
    select(element: HTMLElement | null) {
      if (element === target) return;
      finish();
      if (scanTask !== undefined) {
        if (hasIdleCallback) window.cancelIdleCallback(scanTask);
        else clearTimeout(scanTask);
      }
      scanTask = undefined;
      walking = null;
      scanComplete = false;
      candidates = [];
      target = element;
      prepare();
    },
    begin(bounds: GestureBox, primeAtStart?: PrimeEffect) {
      if (accelerated) return;
      const idleWasSlow = lastIdlePressure !== undefined && previousFrame !== undefined &&
        previousFrame - lastIdlePressure <= missedFrameWindowMs;
      clip = bounds;
      pendingPrime = primeAtStart === 'move' && idleWasSlow ? 'backdrop' : primeAtStart;
      // Let Chromium paint the new translation before invalidating unrelated
      // backdrop tiles. The pointer still updates on the first frame.
      primeDelayFrames = pendingPrime === 'move' ? moveStartupFrames : 0;
      previousFrame = undefined;
      lastMissedFrame = undefined;
      prime();
    },
    finish,
    frame(time: number) {
      if (!target || accelerated || level === 2 || (!clip && accelerated !== false)) return;
      if (primeDelayFrames > 0) primeDelayFrames--;
      prime();
      const interval = previousFrame === undefined ? 0 : time - previousFrame;
      previousFrame = time;
      // A wrap can invalidate many raster tiles. Count repeated misses even
      // when the frames between wraps arrive on time.
      if (interval >= 500) {
        lastMissedFrame = undefined;
        lastIdlePressure = undefined;
      } else if (interval > 22) {
        if (lastMissedFrame !== undefined && time - lastMissedFrame <= missedFrameWindowMs) {
          if (clip) pressure = true;
          else lastIdlePressure = time;
        }
        lastMissedFrame = time;
      }
      if (!pressure) return;
      reduceEffects();
    },
  };
}
