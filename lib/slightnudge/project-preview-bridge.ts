import { buildSync, stop } from 'esbuild';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getSourceCanvasBridge } from './source-canvas-bridge';

let desktopBundle: string | undefined;

/** Adapter scripts are copied into the project's preview server. Bundle the
 * browser entry so they share Apex's geometry without project-side imports. */
export function getProjectPreviewBridge(repositoryId: string) {
  if (desktopBundle === undefined) {
    const sourceRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
    const entry = 'lib/slightnudge/desktop-preview-gestures.ts';
    // Source installs can run from another workspace. Packaged builds can
    // instead have the traced source files alongside the runtime working dir.
    const appRoot = existsSync(path.join(sourceRoot, entry)) ? sourceRoot : process.cwd();
    try {
      desktopBundle = buildSync({
        absWorkingDir: appRoot,
        entryPoints: [entry],
        bundle: true,
        platform: 'browser',
        format: 'iife',
        globalName: 'previewGestures',
        target: 'es2022',
        write: false,
      }).outputFiles[0].text;
    } finally {
      // A retained esbuild worker can lock a disposable workspace on Windows.
      void stop();
    }
  }
  return getSourceCanvasBridge(false, repositoryId, `(() => { ${desktopBundle} return previewGestures.mountDesktopPreviewGestures; })()`);
}
