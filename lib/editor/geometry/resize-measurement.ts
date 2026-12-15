import type { HeightResizeProperty, MeasuredResize, ResizeProbe, WidthResizeProperty } from './resize-plan';

export interface HorizontalResizeLayout {
  availableWidth?: number;
  minContentWidth?: number;
  minContentHeight?: number;
  maxHeight?: number;
  textWidth?: { min: number; max: number };
  resize?: MeasuredResize;
  centered: boolean;
  needsAutoMargins: boolean;
  needsStartAlignment?: boolean;
  anchorRight: boolean;
  outOfFlow: boolean;
  marginLeft: number;
  left: number;
  widthInset: number;
  heightInset?: number;
  basisOffset?: number;
  rem: number;
}

export const sharedResizeNotice = 'That size would change nearby elements. Select the parent to adjust the shared layout.';

// Snapshot sibling boxes at each containing level. A nested grid can grow its
// outer row even when the neighboring card is not a direct sibling.
export function captureResizePeers(element: HTMLElement): () => boolean {
  const view = element.ownerDocument.defaultView!;
  const sizes: Array<{ box: Element; width: number; height: number }> = [];
  const size = (box: Element) => box instanceof view.HTMLElement ? { width: box.offsetWidth, height: box.offsetHeight } : box.getBoundingClientRect();
  const capture = (box: Element) => {
    const style = view.getComputedStyle(box);
    if (style.position === 'absolute' || style.position === 'fixed') return;
    if (style.display === 'contents') {
      for (const child of box.children) capture(child);
      return;
    }
    const { width, height } = size(box);
    sizes.push({ box, width, height });
  };
  for (let branch: Element = element; branch.parentElement && branch !== element.ownerDocument.body; branch = branch.parentElement) {
    const position = view.getComputedStyle(branch).position;
    if (position === 'absolute' || position === 'fixed') break;
    for (const sibling of branch.parentElement.children) if (sibling !== branch) capture(sibling);
  }
  return () => sizes.every(({ box, width, height }) => {
    if (!box.isConnected) return false;
    const current = size(box);
    return Math.abs(current.width - width) < .5 && Math.abs(current.height - height) < .5;
  });
}

type ResizeStyleRequest = {
  width?: { property: WidthResizeProperty; value: number };
  height?: { property: HeightResizeProperty; value: number };
  centerHorizontally?: boolean;
  alignStart?: boolean;
};

type ResizeStyleResult = { cssWidth?: number; cssHeight?: number; limited: boolean };

// Shared by the local canvas and the serialized iframe bridge. Try the pointer's
// size first, then find a safe size between it and the last rendered frame.
export function createResizePreview(element: HTMLElement, peersUnchanged: () => boolean) {
  const view = element.ownerDocument.defaultView!;
  const style = view.getComputedStyle(element);
  const startWidth = element.offsetWidth;
  const startHeight = element.offsetHeight;
  const baseWidth = parseFloat(style.width) || startWidth;
  const baseHeight = parseFloat(style.height) || startHeight;
  const baseBasis = style.flexBasis.endsWith('px') ? parseFloat(style.flexBasis) : baseWidth;
  let lastRequest: ResizeStyleRequest | undefined;
  let lastResult: ResizeStyleResult | undefined;

  return (request: ResizeStyleRequest): ResizeStyleResult => {
    const { width, height, centerHorizontally, alignStart } = request;
    const previousStyle = element.getAttribute('style');
    const apply = (cssWidth?: number, cssHeight?: number): ResizeStyleResult => {
      if (width && cssWidth !== undefined) element.style[width.property] = `${cssWidth}px`;
      if (height && cssHeight !== undefined) element.style[height.property] = `${cssHeight}px`;
      if (centerHorizontally) {
        element.style.marginLeft = 'auto';
        element.style.marginRight = 'auto';
      }
      if (alignStart && height?.property === 'minHeight') element.style.alignSelf = 'flex-start';
      if (height?.property === 'height' && cssHeight !== undefined && !/^(img|video|canvas|iframe|input|select|textarea)$/i.test(element.tagName)) {
        const current = view.getComputedStyle(element);
        if (current.overflowY === 'visible' && element.scrollHeight > element.clientHeight + 1) {
          const border = element.offsetHeight - element.clientHeight;
          const inset = current.boxSizing === 'content-box'
            ? (parseFloat(current.paddingTop) || 0) + (parseFloat(current.paddingBottom) || 0) + border
            : 0;
          cssHeight = Math.max(cssHeight, Math.min(4096, Math.ceil(element.scrollHeight + border - inset)));
          element.style.height = `${cssHeight}px`;
        }
      }
      return { cssWidth, cssHeight, limited: !peersUnchanged() };
    };
    let applied = apply(width?.value, height?.value);
    if (applied.limited) {
      const fromWidth = width?.property === lastRequest?.width?.property && lastResult?.cssWidth !== undefined
        ? lastResult.cssWidth : Math.max(1, Math.round(width?.property === 'flexBasis' ? baseBasis : baseWidth));
      const fromHeight = height?.property === lastRequest?.height?.property && lastResult?.cssHeight !== undefined
        ? lastResult.cssHeight : Math.max(1, Math.round(baseHeight));
      const dx = width ? width.value - fromWidth : 0;
      const dy = height ? height.value - fromHeight : 0;
      let low = 0;
      const distance = Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)));
      let high = distance;
      const attempt = (step: number) => apply(
        width && Math.round(fromWidth + dx * step / distance),
        height && Math.round(fromHeight + dy * step / distance),
      );
      let lastStep = high;
      while (high - low > 1) {
        lastStep = Math.floor((low + high) / 2);
        applied = attempt(lastStep);
        if (applied.limited) high = lastStep;
        else low = lastStep;
      }
      if (low > 0 && low !== lastStep) applied = attempt(low);
      if (!low || !lastResult && element.offsetWidth === startWidth && element.offsetHeight === startHeight) {
        element.setAttribute('style', previousStyle ?? '');
        if (previousStyle === null) element.removeAttribute('style');
        return { ...lastResult, limited: true };
      }
      applied.limited = true;
    }
    lastRequest = request;
    lastResult = applied;
    return applied;
  };
}

// Serialized into the preview bridge. Measure the actual DOM once at the
// start of a drag, using the project's fonts, markup and layout.
export function measureHorizontalResizeLayout(element: HTMLElement, probe?: ResizeProbe, capturePeers = captureResizePeers): HorizontalResizeLayout {
  const view = element.ownerDocument.defaultView!;
  const style = view.getComputedStyle(element);
  const parent = element.parentElement;
  const parentStyle = parent && view.getComputedStyle(parent);
  const pixels = (value?: string) => parseFloat(value || '') || 0;
  const outOfFlow = style.position === 'absolute' || style.position === 'fixed';
  const parentFlex = Boolean(parentStyle?.display.includes('flex'));
  const flexRow = parentFlex && Boolean(parentStyle?.flexDirection.startsWith('row'));
  const parentGrid = Boolean(parentStyle?.display.includes('grid'));
  const align = style.alignSelf === 'auto' ? parentStyle?.alignItems : style.alignSelf;
  const justify = style.justifySelf === 'auto' ? parentStyle?.justifyItems : style.justifySelf;
  const centeredByParent = !outOfFlow && Boolean(
    (style.display.startsWith('inline') && parentStyle?.textAlign === 'center') ||
    (parentFlex && (flexRow ? parentStyle?.justifyContent === 'center' : align === 'center')) ||
    (parentGrid && justify === 'center')
  );
  const classes = element.getAttribute('class') || '';
  const autoMargins = /\b(?:mx-auto|m-auto)\b/.test(classes) || (style.marginLeft === 'auto' && style.marginRight === 'auto');
  const marginLeft = pixels(style.marginLeft);
  const centeredBlock = !outOfFlow && style.display === 'block' && style.textAlign === 'center' &&
    parentStyle?.textAlign === 'center' && !/\b-?m[lr]-/.test(classes) &&
    Math.abs(marginLeft - pixels(style.marginRight)) <= .5;
  const centered = autoMargins || centeredByParent || centeredBlock;
  const anchorRight = !centered && (/\bml-auto\b/.test(classes) || style.marginLeft === 'auto' || outOfFlow && style.left === 'auto' && style.right !== 'auto' ||
    (!outOfFlow && (flexRow ? parentStyle?.justifyContent === 'flex-end' || parentStyle?.justifyContent === 'end' : align === 'flex-end' || justify === 'end')) || style.direction === 'rtl');

  let availableWidth: number | undefined;
  if (parent && parentStyle && parent.clientWidth > 0) {
    availableWidth = parent.clientWidth - pixels(parentStyle.paddingLeft) - pixels(parentStyle.paddingRight);
    if (flexRow && parentStyle.flexWrap === 'nowrap') {
      const gap = pixels(parentStyle.columnGap);
      for (const sibling of Array.from(parent.children)) {
        if (sibling === element) continue;
        const siblingStyle = view.getComputedStyle(sibling);
        if (['none', 'contents'].includes(siblingStyle.display) || ['absolute', 'fixed'].includes(siblingStyle.position)) continue;
        availableWidth -= sibling.getBoundingClientRect().width + pixels(siblingStyle.marginLeft) + pixels(siblingStyle.marginRight) + gap;
      }
    }
    availableWidth = Math.max(1, availableWidth);
  }

  const border = pixels(style.borderLeftWidth) + pixels(style.borderRightWidth);
  const widthInset = style.boxSizing === 'content-box' ? pixels(style.paddingLeft) + pixels(style.paddingRight) + border : 0;
  const heightInset = style.boxSizing === 'content-box' ? pixels(style.paddingTop) + pixels(style.paddingBottom) + pixels(style.borderTopWidth) + pixels(style.borderBottomWidth) : 0;
  const plainText = /^(div|h[1-6]|p|span|label|strong|em|b|i|small)$/i.test(element.tagName) &&
    (style.display === 'block' || style.display === 'inline-block') && style.overflowX === 'visible' &&
    style.backgroundColor === 'rgba(0, 0, 0, 0)' && style.backgroundImage === 'none' &&
    border === 0 && pixels(style.borderTopWidth) === 0 && pixels(style.borderBottomWidth) === 0 &&
    element.textContent?.trim() && !element.querySelector(':not(span, br, wbr, strong, em, b, i, small, a, mark, sup, sub, code)');
  const layout: HorizontalResizeLayout = {
    availableWidth, centered, needsAutoMargins: centeredBlock && !centeredByParent && !autoMargins,
    anchorRight, outOfFlow, marginLeft, left: pixels(style.left), widthInset, heightInset,
    maxHeight: style.maxHeight.endsWith('px') ? pixels(style.maxHeight) + heightInset : undefined,
    rem: pixels(view.getComputedStyle(element.ownerDocument.documentElement).fontSize) || 16,
  };
  const savedStyle = element.getAttribute('style');
  const restore = () => {
    // Flush CSSOM writes before removing an originally absent attribute.
    element.setAttribute('style', savedStyle ?? '');
    if (savedStyle === null) element.removeAttribute('style');
  };
  if (probe?.width && style.overflowX === 'visible' && element instanceof view.HTMLElement &&
    !/^(img|video|canvas|iframe|input|select|textarea)$/i.test(element.tagName)) {
    const measuredWidth = plainText && probe.width !== 'flexBasis' ? element.offsetWidth : 0;
    try {
      element.style.setProperty('transition', 'none', 'important');
      element.style.setProperty('min-width', '0px', 'important');
      element.style.setProperty('max-width', 'none', 'important');
      element.style.setProperty('flex', 'none', 'important');
      element.style.setProperty('width', 'min-content', 'important');
      const min = pixels(view.getComputedStyle(element).width) + widthInset;
      if (min > 0) layout.minContentWidth = Math.ceil(min);
      if (plainText && probe.width !== 'flexBasis') {
        element.style.setProperty('width', 'max-content', 'important');
        const max = pixels(view.getComputedStyle(element).width) + widthInset;
        // Keep the measured width reachable when a queued resize starts from a narrower preview.
        if (min > 0 && max >= min) layout.textWidth = { min: Math.ceil(min), max: Math.max(Math.ceil(max), measuredWidth) };
      }
    } finally { restore(); }
  }
  if (probe?.height === 'height' && style.overflowY === 'visible' && element instanceof view.HTMLElement &&
    !/^(img|video|canvas|iframe|input|select|textarea)$/i.test(element.tagName)) {
    try {
      element.style.setProperty('transition', 'none', 'important');
      element.style.setProperty('min-height', '0px', 'important');
      element.style.setProperty('max-height', 'none', 'important');
      element.style.setProperty('flex', 'none', 'important');
      element.style.setProperty('height', 'auto', 'important');
      const borderY = pixels(style.borderTopWidth) + pixels(style.borderBottomWidth);
      const minH = Math.ceil(Math.max(element.offsetHeight, element.scrollHeight + borderY));
      if (minH > 0) layout.minContentHeight = minH;
    } finally { restore(); }
  }
  if (!probe) return layout;

  // A hover transition may already be moving the box or siblings. Keep transitions
  // disabled across baseline capture, peer snapshotting, and all candidate probes.
  const transitionSheet = element.ownerDocument.createElement('style');
  transitionSheet.textContent = '* { transition: none !important; }';
  element.ownerDocument.head.appendChild(transitionSheet);
  let width = 0;
  let height = 0;
  try {
    const baseline = element.getBoundingClientRect();
    const baselineParentTop = !outOfFlow && parent ? parent.getBoundingClientRect().top : 0;
    width = element.offsetWidth || baseline.width;
    height = element.offsetHeight || baseline.height;
    const baseOffsetLeft = element instanceof view.HTMLElement ? element.offsetLeft : 0;
    const baseOffsetTop = element instanceof view.HTMLElement ? element.offsetTop : 0;
    let hasAncestorTransform = style.transform !== 'none' || style.rotate !== 'none' || style.scale !== 'none';
    if (!hasAncestorTransform) {
      for (let ancestor = element.parentElement; ancestor && ancestor !== element.ownerDocument.documentElement; ancestor = ancestor.parentElement) {
        const ancestorStyle = view.getComputedStyle(ancestor);
        if (ancestorStyle.transform !== 'none' || ancestorStyle.rotate !== 'none' || ancestorStyle.scale !== 'none') {
          hasAncestorTransform = true;
          break;
        }
      }
    }
    const measured: MeasuredResize = { centered, anchorRight, aspectFromWidth: false };
    layout.resize = measured;
    if (!(width > 0 && height > 0)) return layout;
    const peersUnchanged = capturePeers(element);

    const basis = view.getComputedStyle(element).flexBasis;
    if (probe.width === 'flexBasis' && basis.endsWith('px')) {
      layout.basisOffset = width - widthInset - pixels(basis);
    }
    // Test a single-class declaration in the utility cascade. Inline sizing
    // alone would give false positives when a project stylesheet wins over Tailwind.
    const layered = Array.from(element.ownerDocument.styleSheets).some(sheet => {
      try { return Array.from(sheet.cssRules).some(rule => 'name' in rule && rule.name === 'utilities'); }
      catch { return false; }
    });
    const sheet = element.ownerDocument.createElement('style');
    const marker = 'data-slightnudge-size-probe';
    const previousMarker = element.getAttribute(marker);
    const check = (property: 'width' | 'maxWidth' | 'flexBasis' | 'height' | 'minHeight', horizontal: boolean, alignAtStart = false) => {
      const name = property.replace(/[A-Z]/g, char => '-' + char.toLowerCase());
      // A utility cannot replace the element's authored inline size.
      if (element.style.getPropertyValue(name)) return false;
      const start = horizontal ? width : height;
      const inset = horizontal ? widthInset + (layout.basisOffset ?? 0) : heightInset;
      const step = Math.max(16, Math.min(start / 3, 128));
      const min = horizontal ? Math.min(start, layout.minContentWidth ?? 1) : Math.min(start, layout.minContentHeight ?? 1);
      const maxHeightLimit = property === 'height' ? layout.maxHeight ?? Infinity : Infinity;
      const max = horizontal
        ? Math.max(start, Math.min(availableWidth ?? Infinity, layout.textWidth?.max ?? Infinity, 2048))
        : Math.max(start, Math.min(maxHeightLimit, 4096));
      const near = Math.min(step, 24);
      // A large probe can wrap content or hit a shared track before a smaller
      // independent resize would. Probe both distances before withholding a handle.
      const deltas = alignAtStart ? [-step, -near, -4] : [-step, step, -near, near, -4, 4];
      const alignment = alignAtStart ? 'align-self:flex-start;' : horizontal && layout.needsAutoMargins ? 'margin-inline:auto;' : '';
      try {
        element.style.setProperty('transition', 'none', 'important');
        for (const requested of new Set(deltas.map(delta => Math.max(min, Math.min(max, start + delta))))) {
          if (Math.abs(requested - start) < 1) continue;
          const rule = `[${marker}]{${name}:${Math.max(1, requested - inset)}px;${alignment}}`;
          sheet.textContent = layered ? '@layer utilities{' + rule + '}' : rule;
          const rect = element.getBoundingClientRect();
          const actual = horizontal ? element.offsetWidth || rect.width : element.offsetHeight || rect.height;
          if ((actual - start) * Math.sign(requested - start) <= 0.5) continue;
          if (!peersUnchanged()) {
            measured.sharedLayout = true;
            continue;
          }
          const local = hasAncestorTransform && element instanceof view.HTMLElement;
          if (horizontal) {
            const leftDrift = local ? element.offsetLeft - baseOffsetLeft : rect.left - baseline.left;
            const rightDrift = local ? leftDrift + actual - width : rect.right - baseline.right;
            const centerDrift = (leftDrift + rightDrift) / 2;
            const drift = centered ? centerDrift : anchorRight ? rightDrift : leftDrift;
            if (Math.abs(drift) > 1.5) {
              // Positioned elements can report resolved pixel offsets for both
              // sides. Measure their anchor, as with distributed flex spacing.
              if (!(outOfFlow || flexRow && parentStyle?.flexWrap === 'nowrap') || layout.needsAutoMargins) continue;
              const tolerance = local ? 1 : .75;
              if (Math.abs(centerDrift) <= tolerance) {
                measured.centered = true;
                measured.anchorRight = false;
              } else if (Math.abs(rightDrift) <= tolerance || Math.abs(leftDrift) <= tolerance) {
                measured.centered = false;
                measured.anchorRight = Math.abs(rightDrift) <= tolerance;
              } else continue;
            }
            const actualHeight = element.offsetHeight || rect.height;
            measured.aspectFromWidth = Math.abs(actualHeight - height) > 0.5 &&
              Math.abs(actualHeight - height * actual / width) <= 1.5;
          } else {
            const drift = local ? element.offsetTop - baseOffsetTop
              : !outOfFlow && parent ? (rect.top - parent.getBoundingClientRect().top) - (baseline.top - baselineParentTop)
                : rect.top - baseline.top;
            if (Math.abs(drift) > 1.5) continue;
          }
          return true;
        }
        return false;
      } finally { sheet.textContent = ''; restore(); }
    };
    const hasExternalHeightLock = () => {
      if (element.style.getPropertyValue('height')) return true;
      if (parentFlex && !flexRow && basis !== 'auto') return false;
      const near = Math.min(Math.max(16, Math.min(height / 3, 128)), 24);
      try {
        element.style.setProperty('transition', 'none', 'important');
        for (const delta of [-near, near]) {
          const requested = Math.max(1, height + delta);
          if (Math.abs(requested - height) < 1) continue;
          const rule = `[${marker}]{height:${Math.max(1, requested - heightInset)}px;}`;
          sheet.textContent = layered ? '@layer utilities{' + rule + '}' : rule;
          const actual = element.offsetHeight || element.getBoundingClientRect().height;
          if (Math.abs(actual - height) > 0.5) return false;
        }
        return true;
      } finally { sheet.textContent = ''; restore(); }
    };
    try {
      element.setAttribute(marker, '');
      element.ownerDocument.head.appendChild(sheet);
      if (probe.width && check(probe.width, true)) {
        measured.width = probe.width;
        layout.centered = measured.centered;
        layout.anchorRight = measured.anchorRight;
      }
      const effectiveHeightProbe = probe.height === 'minHeight' && style.maxHeight && style.maxHeight !== 'none'
        ? 'height'
        : probe.height;
      const heightLockedExternally = effectiveHeightProbe === 'minHeight' && hasExternalHeightLock();
      if (effectiveHeightProbe && !heightLockedExternally && check(effectiveHeightProbe, false)) {
        measured.height = effectiveHeightProbe;
      }
      if (!measured.height && effectiveHeightProbe === 'minHeight' && !heightLockedExternally && !outOfFlow && (parentGrid || flexRow) &&
        style.alignSelf === 'auto' && (align === 'normal' || align === 'stretch') && check('minHeight', false, true)) {
        // A stretched card can shorten inside its existing track using only
        // local alignment and a min-height that still respects its content.
        measured.height = 'minHeight';
        layout.needsStartAlignment = true;
      }
    } finally {
      sheet.remove();
      if (previousMarker === null) element.removeAttribute(marker);
      else element.setAttribute(marker, previousMarker);
    }
    return layout;
  } finally {
    transitionSheet.remove();
  }
}
