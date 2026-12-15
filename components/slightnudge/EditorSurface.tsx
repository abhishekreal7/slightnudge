'use client';

import { useLayoutEffect, type ComponentProps, type CSSProperties, type ReactNode } from 'react';
import { CanvasStage } from './CanvasStage';
import styles from './canvas-stage.module.css';
import type { EditorView } from '@/lib/slightnudge/editor-route';

export type EditorMode = 'studio' | 'window';

/** Presentation only: both layouts receive the same source canvas and callbacks. */
export function EditorSurface({ mode, view, responsiveWidth, children, ...stage }: Omit<ComponentProps<typeof CanvasStage>, 'children'> & { mode: EditorMode; view?: EditorView; responsiveWidth?: number; children: ReactNode }) {
  const fitCanvas = mode === 'studio' || view === 'fit';
  const scale = typeof stage.zoom === 'number' ? stage.zoom : 1;
  const onRenderedScale = stage.onRenderedScale;
  useLayoutEffect(() => {
    if (!fitCanvas) {
      onRenderedScale?.(scale);
      window.dispatchEvent(new Event('resize'));
    }
  }, [fitCanvas, scale, onRenderedScale]);

  if (fitCanvas) return <CanvasStage {...stage}>{children}</CanvasStage>;
  return <div className={styles.fullCanvas} data-zoom={scale} data-responsive-preview={responsiveWidth ? 'true' : undefined} style={{
    '--canvas-zoom': scale,
    '--preview-width': responsiveWidth ? `${responsiveWidth}px` : undefined,
  } as CSSProperties}><div className={styles.fullPage}>{children}</div></div>;
}
