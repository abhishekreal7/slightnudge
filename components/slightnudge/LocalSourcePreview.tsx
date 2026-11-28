'use client';

import { useEffect, useLayoutEffect, useState } from 'react';
import { startLocalSourceCanvas } from '@/lib/slightnudge/source-canvas-bridge';
import PlainStaticPage from '@/fixtures/1-plain-static';
import SeveralUtilitiesPage from '@/fixtures/2-several-utilities';
import ConditionalPage from '@/fixtures/3-conditional-cn';
import SharedPage from '@/fixtures/4-shared-component';
import ResponsivePage from '@/fixtures/5-responsive-classes';

const pages = { 'fixture-1': PlainStaticPage, 'fixture-2': SeveralUtilitiesPage, 'fixture-3': ConditionalPage, 'fixture-4': SharedPage, 'fixture-5': ResponsivePage };

/** Mount the real client page before restoring mutable drafts. During source
 * rebuilds Next's server/client bundles can differ; this editor-owned preview
 * must not hydrate one source revision over another. */
export function LocalSourcePreview({ pageId }: { pageId: string }) {
  const [mounted, setMounted] = useState(false);
  const Page = pages[pageId as keyof typeof pages];
  useLayoutEffect(() => {
    const canvasPage = new URL(location.href).searchParams.get('__slightnudge_canvas') === '1';
    document.documentElement.toggleAttribute('data-editor-canvas-page', canvasPage);
    return () => document.documentElement.removeAttribute('data-editor-canvas-page');
  }, []);
  useEffect(() => { setMounted(true); }, []);
  useEffect(() => {
    if (!mounted) return;
    startLocalSourceCanvas();
    const els = document.querySelectorAll('[class*="font-["]');
    for (const el of els) {
      const cls = el.getAttribute('class') || '';
      for (const tok of cls.split(/\s+/)) {
        const bare = tok.split(':').pop() || '';
        const q = bare.match(/^font-\[[^[]*?'([^']+)'/);
        const raw = q?.[1] || bare.match(/^font-\[([^\],]+)/)?.[1];
        if (!raw) continue;
        const name = raw.replace(/['"]/g, '').replace(/_/g, ' ').trim();
        if (!name || /^\d+(?:px|rem|em|%)?$/.test(name) || /^(?:sf pro|new york|sf mono|inter|system-ui|sans-serif|serif|monospace)/i.test(name)) continue;
        const fam = encodeURIComponent(name).replace(/%20/g, '+');
        const href = `https://fonts.googleapis.com/css2?family=${fam}:ital,wght@0,400;0,500;0,600;0,700;0,800;1,400&display=swap`;
        if (!document.head.querySelector(`link[data-slightnudge-font="${CSS.escape(href)}"]`)) {
          const link = document.createElement('link');
          link.rel = 'stylesheet';
          link.href = href;
          link.dataset.slightnudgeFont = href;
          document.head.appendChild(link);
        }
      }
    }
  }, [mounted]);
  return <>
    <style data-canvas-document-chrome>{`
      html[data-editor-canvas-page], html[data-editor-canvas-page] body {
        overflow: hidden !important;
        scrollbar-width: none !important;
        scrollbar-gutter: auto !important;
      }
      html[data-editor-canvas-page]::-webkit-scrollbar,
      html[data-editor-canvas-page] body::-webkit-scrollbar {
        display: none !important;
        width: 0 !important;
        height: 0 !important;
      }
    `}</style>
    <div data-source-canvas-root>{mounted && Page && <Page />}</div>
  </>;
}
