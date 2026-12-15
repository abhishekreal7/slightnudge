'use client';

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import styles from './canvas-stage.module.css';
import { computeZoomAnchorScroll, resolveScrollForZoomAnchor } from './direct-manipulation-engine';

export type CanvasZoom = 'fit' | 'fit-page' | number;
const fitPadding = 48;

export function CanvasStage({ width, zoom, reset, pan, disabled, onZoom, onRenderedScale, onViewportHeight, children }: { width: number; zoom: CanvasZoom; reset: number; pan: boolean; disabled: boolean; onZoom(value: CanvasZoom): void; onRenderedScale?(scale: number): void; onViewportHeight?(height: number): void; children: ReactNode }) {
  const viewport = useRef<HTMLDivElement>(null), page = useRef<HTMLDivElement>(null);
  const [bounds, setBounds] = useState({ width: 800, height: 700, pageHeight: 720 });
  const gesture = useRef<{ pointer: number; x: number; y: number; left: number; top: number } | null>(null);
  const dragged = useRef(false);
  const [space, setSpace] = useState(false);
  const anchor = useRef<{ x: number; y: number; worldX: number; worldY: number } | null>(null);
  const previousLayout = useRef<{ left: number; top: number; scale: number; zoom: CanvasZoom; width: number; reset: number; viewWidth: number; viewHeight: number } | null>(null);
  const horizontalGutter = bounds.width < 760 ? 24 : 96;
  const widthScale = (bounds.width - horizontalGutter) / width;
  const scale = typeof zoom === 'number' ? zoom : Math.max(.02, Math.min(1, widthScale,
    zoom === 'fit-page' ? (bounds.height - 2 * fitPadding) / bounds.pageHeight : 1));
  const sceneWidth = Math.max(bounds.width * 3, width * scale + bounds.width * 2), sceneHeight = Math.max(bounds.height * 3, bounds.pageHeight * scale + bounds.height * 2);
  const left = (sceneWidth - width * scale) / 2, top = (sceneHeight - bounds.pageHeight * scale) / 2;
  const latest = useRef({ scale, left, top, disabled, onZoom }); latest.current = { scale, left, top, disabled, onZoom };
  useLayoutEffect(() => { onRenderedScale?.(scale); }, [scale, onRenderedScale]);
  useLayoutEffect(() => { onViewportHeight?.(bounds.height); }, [bounds.height, onViewportHeight]);
  useLayoutEffect(() => {
    const host = viewport.current, content = page.current; if (!host || !content) return;
    const measure = () => setBounds(previous => {
      const next = { width: host.clientWidth, height: host.clientHeight, pageHeight: Math.max(240, content.offsetHeight) };
      return previous.width === next.width && previous.height === next.height && previous.pageHeight === next.pageHeight ? previous : next;
    });
    measure(); const observer = new ResizeObserver(measure); observer.observe(host); observer.observe(content); return () => observer.disconnect();
  }, [width]);
  useLayoutEffect(() => {
    const host = viewport.current; if (!host) return;
    const viewWidth = host.clientWidth, viewHeight = host.clientHeight;
    const previous = previousLayout.current;
    if (zoom === 'fit-page' || !previous || previous.width !== width || previous.reset !== reset || zoom === 'fit' && previous.zoom !== zoom) {
      host.scrollLeft = (sceneWidth - viewWidth) / 2;
      host.scrollTop = zoom === 'fit' ? top - fitPadding : (sceneHeight - viewHeight) / 2;
    } else {
      const pinnedPoint = anchor.current ?? {
        x: viewWidth / 2,
        y: viewHeight / 2,
        worldX: (host.scrollLeft + previous.viewWidth / 2 - previous.left) / previous.scale,
        worldY: (host.scrollTop + previous.viewHeight / 2 - previous.top) / previous.scale,
      };
      const scroll = resolveScrollForZoomAnchor(pinnedPoint, left, top, scale);
      host.scrollLeft = scroll.scrollLeft;
      host.scrollTop = scroll.scrollTop;
    }
    previousLayout.current = { left, top, scale, zoom, width, reset, viewWidth, viewHeight };
    anchor.current = null;
    window.dispatchEvent(new Event('resize'));
  }, [scale, left, top, sceneWidth, sceneHeight, zoom, reset, width]);
  useEffect(() => {
    const host = viewport.current; if (!host) return;
    const wheel = (event: WheelEvent | CustomEvent) => {
      const forwarded = event.type === 'slightnudge:canvas-wheel';
      const data = forwarded ? (event as CustomEvent).detail : event as WheelEvent;
      const dx = Number(data.deltaX), dy = Number(data.deltaY); if (!Number.isFinite(dx) || !Number.isFinite(dy)) return;
      if (data.ctrlKey || data.metaKey) {
        event.preventDefault(); if (latest.current.disabled) return;
        const box = host.getBoundingClientRect();
        const current = latest.current;
        const zoomStep = computeZoomAnchorScroll({
          cursorScreenX: Number(data.clientX) || box.left + host.clientWidth / 2,
          cursorScreenY: Number(data.clientY) || box.top + host.clientHeight / 2,
          containerBoxLeft: box.left,
          containerBoxTop: box.top,
          containerClientWidth: host.clientWidth,
          containerClientHeight: host.clientHeight,
          scrollLeft: host.scrollLeft,
          scrollTop: host.scrollTop,
          currentLeft: current.left,
          currentTop: current.top,
          currentScale: current.scale,
          scaleMultiplier: Math.exp(-dy * .003),
          minScale: .1,
          maxScale: 4,
        });
        anchor.current = zoomStep.anchor;
        current.onZoom(zoomStep.nextScale);
      } else if (forwarded) {
        const unit = data.deltaMode === 1 ? 16 : data.deltaMode === 2 ? host.clientHeight : 1;
        host.scrollBy(dx * unit, dy * unit);
      }
    };
    const blur = () => { setSpace(false); gesture.current = null; };
    host.addEventListener('wheel', wheel, { passive: false }); host.addEventListener('slightnudge:canvas-wheel', wheel as EventListener); window.addEventListener('blur', blur);
    return () => { host.removeEventListener('wheel', wheel); host.removeEventListener('slightnudge:canvas-wheel', wheel as EventListener); window.removeEventListener('blur', blur); };
  }, []);
  const hand = (pan || space) && !disabled;
  return <div ref={viewport} className={styles.viewport} data-canvas-stage data-hand={hand || undefined} data-zoom={scale} tabIndex={0} aria-label="Page canvas"
    onClick={event => { if (hand || dragged.current) { event.stopPropagation(); dragged.current = false; } }}
    onKeyDown={event => { if (event.target !== event.currentTarget) return; if (event.code === 'Space') { event.preventDefault(); event.stopPropagation(); setSpace(true); } if (['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key)) { event.preventDefault(); event.stopPropagation(); event.currentTarget.scrollBy(event.key === 'ArrowLeft' ? -40 : event.key === 'ArrowRight' ? 40 : 0, event.key === 'ArrowUp' ? -40 : event.key === 'ArrowDown' ? 40 : 0); } }} onKeyUp={event => { if (event.code === 'Space') { event.preventDefault(); setSpace(false); } }}
    onPointerDown={event => { if (disabled || event.button !== 0 && event.button !== 1 || !hand && event.button !== 1 && event.target !== event.currentTarget && !(event.target instanceof HTMLElement && event.target.hasAttribute('data-canvas-scene'))) return; event.preventDefault(); event.stopPropagation(); event.currentTarget.focus(); event.currentTarget.setPointerCapture(event.pointerId); gesture.current = { pointer: event.pointerId, x: event.clientX, y: event.clientY, left: event.currentTarget.scrollLeft, top: event.currentTarget.scrollTop }; }}
    onPointerMove={event => { const g = gesture.current; if (g?.pointer !== event.pointerId) return; if (Math.hypot(event.clientX-g.x,event.clientY-g.y)>3) dragged.current = true; event.currentTarget.scrollLeft = g.left - event.clientX + g.x; event.currentTarget.scrollTop = g.top - event.clientY + g.y; }}
    onPointerUp={event => { if (!gesture.current) return; gesture.current = null; if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId); }} onPointerCancel={() => { gesture.current = null; }} onLostPointerCapture={() => { gesture.current = null; }}>
    <div data-canvas-scene className={styles.scene} style={{ width: sceneWidth, height: sceneHeight }}>
      <div ref={page} className={styles.page} style={{ width, left, top, transform: scale === 1 ? undefined : `scale(${scale})`, '--canvas-zoom': scale } as CSSProperties}>{children}</div>
    </div>
  </div>;
}
