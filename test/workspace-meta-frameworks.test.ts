import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { Project, SyntaxKind } from 'ts-morph';
import { inspectProjectCompatibility } from '../lib/slightnudge/project-compatibility';
import { viteStylesheetEntries } from '../lib/slightnudge/vite-source-project';
import { isViteRootRender } from '../lib/slightnudge/vite-source-ownership';
import { discoverWorkspaceApps } from '../lib/slightnudge/workspace-apps';

const editorRoot = process.cwd();
const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'sn-workspace-meta-'));
const originalCwd = process.cwd();

async function installDeps(dir: string, deps: Record<string, string>) {
  for (const [name, version] of Object.entries(deps)) {
    const modDir = path.join(dir, 'node_modules', ...name.split('/'));
    await fs.mkdir(modDir, { recursive: true });
    await fs.writeFile(path.join(modDir, 'package.json'), JSON.stringify({ name, version }));
  }
}

try {
  // 1. Monorepo workspace discovery & root switching inside managed clone bounds.
  const storeRepo = path.join(temp, '.slightnudge/repositories/mono');
  const appWeb = path.join(storeRepo, 'apps/web');
  const appDocs = path.join(storeRepo, 'apps/docs');
  const pkgUi = path.join(storeRepo, 'packages/ui');
  await fs.mkdir(path.join(appWeb, 'app'), { recursive: true });
  await fs.mkdir(path.join(appDocs, 'app/routes'), { recursive: true });
  await fs.mkdir(pkgUi, { recursive: true });
  await fs.symlink(path.join(editorRoot, 'node_modules'), path.join(temp, 'node_modules'), process.platform === 'win32' ? 'junction' : 'dir');
  await fs.writeFile(path.join(storeRepo, 'package.json'), JSON.stringify({ name: 'acme-mono', private: true, workspaces: ['apps/*', 'packages/*'] }));
  await fs.writeFile(path.join(appWeb, 'package.json'), JSON.stringify({ name: '@acme/web', dependencies: { next: '^16', react: '^19', 'react-dom': '^19', tailwindcss: '^4' } }));
  await installDeps(appWeb, { next: '16.4.3', react: '19.2.4', 'react-dom': '19.2.4', tailwindcss: '4.1.18' });
  await fs.writeFile(path.join(appWeb, 'app/page.tsx'), 'export default function Home() { return <h1>Web</h1>; }\n');
  await fs.writeFile(path.join(appDocs, 'package.json'), JSON.stringify({
    name: '@acme/docs',
    dependencies: { '@react-router/dev': '^7.2.0', 'react-router': '^7.2.0', react: '^19', 'react-dom': '^19', tailwindcss: '^4', vite: '^6' },
  }));
  await installDeps(appDocs, { vite: '6.3.0', react: '19.2.4', 'react-dom': '19.2.4', tailwindcss: '4.1.18' });
  await fs.writeFile(path.join(appDocs, 'app/root.tsx'), 'import "./app.css";\nexport default function Root() { return <html><body><h1>Docs</h1></body></html>; }\n');
  await fs.writeFile(path.join(appDocs, 'app/app.css'), '@import "tailwindcss";\n');
  await fs.writeFile(path.join(pkgUi, 'package.json'), JSON.stringify({ name: '@acme/ui' }));
  await fs.writeFile(path.join(temp, '.slightnudge/repositories.json'), JSON.stringify([
    { id: 'mono', name: 'mono', owner: 'acme', url: 'https://github.com/acme/mono', defaultBranch: 'main', localPath: storeRepo, importedAt: new Date().toISOString() },
  ]));

  const discovered = await discoverWorkspaceApps(storeRepo);
  assert.equal(discovered.length, 3);
  const webSummary = discovered.find(item => item.path === 'apps/web');
  const docsSummary = discovered.find(item => item.path === 'apps/docs');
  assert.equal(webSummary?.framework, 'Next.js');
  assert.equal(webSummary?.sourceMapping, true);
  assert.equal(docsSummary?.framework, 'React Router');
  assert.equal(docsSummary?.sourceMapping, true);
  assert.equal(docsSummary?.sourceAdapter, 'vite-react');

  process.chdir(temp);
  const { resolveCloneRoot, resolveRepositoryRoot, setRepositoryAppRoot } =
    await import(pathToFileURL(path.join(editorRoot, 'lib/slightnudge/repository-store.ts')).href);
  const switched = await setRepositoryAppRoot('mono', 'apps/docs');
  assert.equal(switched.appPath, 'apps/docs');
  assert.equal(await resolveRepositoryRoot('mono'), await fs.realpath(appDocs));
  assert.equal(await resolveCloneRoot('mono'), await fs.realpath(storeRepo));
  await assert.rejects(setRepositoryAppRoot('mono', '../../outside'), /valid workspace application path|inside this repository/);
  await setRepositoryAppRoot('mono', '');
  assert.equal(await resolveRepositoryRoot('mono'), await fs.realpath(storeRepo));

  // 2. Remix / React Router v7 / TanStack Start compatibility + stylesheet + ownership.
  for (const [label, extraDep, framework] of [
    ['remix', { '@remix-run/react': '^2.15.0' }, 'Remix'],
    ['rr7', { '@react-router/dev': '^7.2.0' }, 'React Router'],
    ['tanstack', { '@tanstack/react-start': '^1.115.0' }, 'TanStack Start'],
  ] as const) {
    const dir = path.join(temp, label);
    await fs.mkdir(path.join(dir, 'app/routes'), { recursive: true });
    await fs.mkdir(path.join(dir, 'src/routes'), { recursive: true });
    await installDeps(dir, { vite: '6.3.0', react: '19.2.4', 'react-dom': '19.2.4', tailwindcss: '4.1.18' });
    await fs.writeFile(path.join(dir, 'package.json'), JSON.stringify({
      dependencies: { vite: '^6', react: '^19', 'react-dom': '^19', tailwindcss: '^4', ...extraDep },
    }));
    const compat = await inspectProjectCompatibility(dir, ['app/root.tsx', 'app/routes/_index.tsx']);
    assert.equal(compat.framework, framework);
    assert.equal(compat.sourceAdapter, 'vite-react');
    assert.equal(compat.sourceMapping, true);
  }

  assert.deepEqual(viteStylesheetEntries(appDocs), [await fs.realpath(path.join(appDocs, 'app/app.css'))]);

  await fs.writeFile(path.join(appDocs, 'app/routes/home.tsx'), 'export default function Home() { return <section><h1>Hi</h1></section>; }\n');
  const routeProject = new Project();
  const remixRoute = routeProject.addSourceFileAtPath(path.join(appDocs, 'app/routes/home.tsx'));
  const h1 = remixRoute.getDescendantsOfKind(SyntaxKind.JsxOpeningElement).find(el => el.getTagNameNode().getText() === 'h1')!;
  assert.equal(isViteRootRender(appDocs, h1), true);

  console.log('PASS workspace picker and Vite meta-frameworks (Remix, React Router v7, TanStack Start)');
} finally {
  process.chdir(originalCwd);
  await fs.rm(temp, { recursive: true, force: true });
}
