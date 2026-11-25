'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { layoutGrips, type LayoutGrip, type LayoutProperty } from '@/lib/editor/geometry/layout-resize';
import styles from './editor-workspace.module.css';

type Mode = Parameters<typeof layoutGrips>[1];
type Props = {
  target: HTMLElement;
  mode: Mode;
  zoom: number;
  scope: string;
  commit(property: LayoutProperty, utility: string): void;
};

export function LayoutResizeHandles({ target, mode, zoom, scope, commit }: Props) {
  const [grips, setGrips] = useState<LayoutGrip[]>([]);
  const drag = useRef<{
    grip: LayoutGrip; id: number; start: number; initial: string | null;
    cssName: string; capture: HTMLElement; frame: number; all: boolean; pair: boolean; delta: number; bypass: boolean;
  } | null>(null);
  const [readout, setReadout] = useState('');
  useLayoutEffect(() => {
    const refresh = () => { if (!drag.current) setGrips(layoutGrips(target, mode, scope)); };
    refresh();
    const observer = new ResizeObserver(refresh);
    observer.observe(target);
    return () => observer.disconnect();
  }, [target, mode, scope]);
  const finish = (save: boolean) => {
    const s = drag.current;
    if (!s) return;
    drag.current = null;
    cancelAnimationFrame(s.frame);
    if (s.initial === null) target.removeAttribute('style');
    else target.setAttribute('style', s.initial);
    if (s.capture.hasPointerCapture(s.id)) s.capture.releasePointerCapture(s.id);
    setReadout('');
    if (save && Math.abs(s.delta * zoom) >= 2) {
      const value = s.grip.resolve(s.delta, s.bypass, s.all, s.pair);
      commit(value.property ?? s.grip.property, value.utility);
    }
  };
  const cancelRef = useRef(() => finish(false));
  cancelRef.current = () => finish(false);
  useEffect(() => {
    const cancel = () => cancelRef.current();
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') cancel(); };
    window.addEventListener('keydown', key, true);
    window.addEventListener('blur', cancel);
    return () => { window.removeEventListener('keydown', key, true); window.removeEventListener('blur', cancel); cancel(); };
  }, [target, mode, scope]);
  return <>{grips.map(grip => <button type="button" key={grip.key} aria-label={grip.label} title={grip.label}
    className={styles.resizeHandle} style={{ left: grip.x, top: grip.y, transform: 'translate(-50%,-50%)', cursor: grip.axis === 'x' ? 'ew-resize' : 'ns-resize' }}
    onPointerDown={event => {
      if (event.button !== 0 || drag.current) return;
      event.preventDefault(); event.stopPropagation();
      const fresh = layoutGrips(target, mode, scope).find(g => g.key === grip.key);
      if (!fresh) return;
      const cssName = grip.property.replace(/[A-Z]/g, c => '-' + c.toLowerCase());
      event.currentTarget.setPointerCapture(event.pointerId);
      drag.current = { grip: fresh, id: event.pointerId, start: grip.axis === 'x' ? event.clientX : event.clientY,
        capture: event.currentTarget, frame: 0, cssName, initial: target.getAttribute('style'), all: event.shiftKey, pair: event.altKey, delta: 0, bypass: false };
    }}
    onPointerMove={event => {
      const s = drag.current;
      if (!s || s.id !== event.pointerId) return;
      s.delta = ((grip.axis === 'x' ? event.clientX : event.clientY) - s.start) / zoom;
      s.all = event.shiftKey; s.pair = event.altKey;
      s.bypass = event.ctrlKey || event.metaKey;
      if (!s.frame) s.frame = requestAnimationFrame(() => {
        s.frame = 0;
        const value = s.grip.resolve(s.delta, s.bypass, s.all, s.pair);
        const name = (value.property ?? s.grip.property).replace(/[A-Z]/g, c => '-' + c.toLowerCase());
        if (s.cssName !== name) {
          if (s.initial === null) target.removeAttribute('style');
          else target.setAttribute('style', s.initial);
          s.cssName = name;
        }
        target.style.setProperty(name, value.css);
        if (mode === 'crop') target.style.objectFit = 'cover';
        setReadout(value.utility);
      });
    }}
    onPointerUp={event => {
      const s = drag.current;
      if (!s || s.id !== event.pointerId) return;
      s.delta = ((grip.axis === 'x' ? event.clientX : event.clientY) - s.start) / zoom;
      s.all = event.shiftKey; s.pair = event.altKey;
      s.bypass = event.ctrlKey || event.metaKey;
      finish(true);
    }}
    onLostPointerCapture={() => finish(false)} onPointerCancel={() => finish(false)}
    onKeyDown={event => {
      const keys = grip.axis === 'x' ? ['ArrowLeft', 'ArrowRight'] : ['ArrowUp', 'ArrowDown'];
      const direction = keys.indexOf(event.key);
      if (direction < 0) return;
      event.stopPropagation(); event.preventDefault();
      commit(grip.property, grip.resolve((direction ? 1 : -1) * (event.shiftKey ? 10 : 1), event.ctrlKey || event.metaKey).utility);
    }}
    onClick={event => event.stopPropagation()}><span className={styles.handleDot} /></button>)}
    {readout && <output className={styles.radiusTooltip}>{readout}</output>}</>;
}
