import { createServer, type Server } from 'node:http';
import { createRequire } from 'node:module';
import { lstat, readFile, realpath } from 'node:fs/promises';
import path from 'node:path';
import { getProjectPreviewBridge } from './project-preview-bridge';

const require = createRequire(import.meta.url);
const templateMarkers = require('./template-markers.cjs') as {
  injectTemplateSourceMarkers: (source: string, root: string, resourcePath: string) => string;
};

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.woff2': 'font/woff2',
};

/**
 * Loopback development server for Plain HTML + CSS static sites (no Vite or bundler required).
 * Injects non-invasive data-source-* markers and the live preview bridge into HTML responses only.
 */
export async function startStaticHtmlPreviewServer(projectRoot: string, port = 0, repositoryId = ''): Promise<{
  url: string;
  port: number;
  close: () => Promise<void>;
}> {
  const rootReal = await realpath(projectRoot);
  const bridgeScript = `window.__slightnudge_hydrated = true;\n${getProjectPreviewBridge(repositoryId)}`;

  const server: Server = createServer(async (req, res) => {
    try {
      const rawReq = req.url || '/';
      if (rawReq.includes('%2e%2e') || rawReq.includes('%2E%2E') || rawReq.includes('..')) {
        res.writeHead(403).end('Forbidden');
        return;
      }
      const reqUrl = new URL(rawReq, 'http://127.0.0.1');
      if (reqUrl.pathname === '/__slightnudge-static-bridge.mjs') {
        res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end(bridgeScript);
        return;
      }

      let rel = decodeURIComponent(reqUrl.pathname).replace(/^\/+/, '');
      if (!rel || rel.endsWith('/')) rel += 'index.html';
      if (rel.includes('\0') || rel.split('/').some(part => part === '..' || part === '.git' || part === 'node_modules')) {
        res.writeHead(403).end('Forbidden');
        return;
      }

      const candidate = path.resolve(rootReal, rel);
      const info = await lstat(candidate).catch(() => null);
      if (!info || !info.isFile() || info.isSymbolicLink()) {
        res.writeHead(404).end('Not found');
        return;
      }
      const actual = await realpath(candidate);
      const relCheck = path.relative(rootReal, actual);
      if (!relCheck || relCheck.startsWith('..') || path.isAbsolute(relCheck)) {
        res.writeHead(403).end('Forbidden');
        return;
      }

      const ext = path.extname(actual).toLowerCase();
      if (ext === '.html' || ext === '.htm') {
        const raw = await readFile(actual, 'utf8');
        let marked = templateMarkers.injectTemplateSourceMarkers(raw, rootReal, actual);
        const tag = `<script type="module" src="/__slightnudge-static-bridge.mjs"></script>`;
        if (/<\/body>/i.test(marked)) marked = marked.replace(/<\/body>/i, `${tag}</body>`);
        else marked += `\n${tag}`;
        res.writeHead(200, { 'Content-Type': MIME_TYPES['.html'], 'Cache-Control': 'no-store' });
        res.end(marked);
        return;
      }

      const bytes = await readFile(actual);
      res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      res.end(bytes);
    } catch {
      res.writeHead(500).end('Static preview server error');
    }
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => resolve());
  });
  const addr = server.address();
  const actualPort = typeof addr === 'object' && addr ? addr.port : port;
  return {
    port: actualPort,
    url: `http://127.0.0.1:${actualPort}`,
    close: () => new Promise<void>(resolve => server.close(() => resolve())),
  };
}
