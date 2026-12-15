import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { isViteReactTailwindProject } from './vite-source-project';

export interface CompatibilityCheck {
  id: string;
  label: string;
  state: 'available' | 'setup' | 'limited' | 'unsupported';
  detail: string;
}
export interface ProjectCompatibility {
  framework: string;
  editingBeta: boolean;
  nextVersion?: string;
  tailwindVersion?: string;
  router: 'app' | 'pages' | 'mixed' | 'unknown';
  sourceMapping: boolean;
  sourceAdapter?: 'next' | 'vite-react' | 'vite-template';
  viteVersion?: string;
  checks: CompatibilityCheck[];
}

type Manifest = { version?: string; dependencies?: Record<string, string>; devDependencies?: Record<string, string>; workspaces?: unknown };

async function manifest(file: string): Promise<Manifest | null> {
  try {
    const source = await readFile(file, 'utf8');
    if (source.length > 1024 * 1024) return null;
    const value = JSON.parse(source);
    return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
  } catch { return null; }
}

/** Read package metadata only. Never load a repository's configuration or scripts. */
export async function inspectProjectCompatibility(root: string, files: string[]): Promise<ProjectCompatibility> {
  const pkg = await manifest(path.join(root, 'package.json'));
  const deps = { ...pkg?.devDependencies, ...pkg?.dependencies };
  const installed = async (name: string) => {
    try {
      // Do not climb into the editor's own node_modules when a fresh clone
      // has no installation. Direct paths also work with pnpm junctions.
      const value = (await manifest(path.join(root, 'node_modules', name, 'package.json')))?.version;
      return typeof value === 'string' && /^\d+\.\d+\.\d+(?:[-+].*)?$/.test(value) ? value : undefined;
    } catch { return undefined; }
  };
  const [nextVersion, tailwindVersion] = await Promise.all([installed('next'), installed('tailwindcss')]);
  const hasBlade = files.some(file => /\.blade\.php$/i.test(file));
  const hasPhp = files.some(file => /\.php$/i.test(file) && !/\.blade\.php$/i.test(file));
  const hasEjs = Boolean(deps.ejs) || files.some(file => /\.ejs$/i.test(file));
  const hasHbs = Boolean(deps.handlebars) || files.some(file => /\.hbs$/i.test(file));
  const hasDjango = files.some(file => /(?:templates\/.*\.html$|\.njk$)/i.test(file));
  const hasStaticHtml = files.some(file => /\.html?$/i.test(file));
  const framework = deps.next ? 'Next.js'
    : deps['@remix-run/react'] || deps['@remix-run/dev'] ? 'Remix'
    : deps['@react-router/dev'] ? 'React Router'
    : deps['@tanstack/react-start'] ? 'TanStack Start'
    : deps.astro ? 'Astro'
    : deps.nuxt ? 'Nuxt'
    : deps['@sveltejs/kit'] ? 'SvelteKit'
    : deps.svelte ? 'Svelte'
    : deps.vue ? 'Vue'
    : deps.vite ? 'Vite'
    : deps.react ? 'React'
    : hasBlade ? 'Blade'
    : hasPhp ? 'WordPress'
    : hasEjs ? 'EJS'
    : hasHbs ? 'Handlebars'
    : hasDjango ? 'Django'
    : hasStaticHtml ? 'HTML / Static'
    : 'Web application';
  const viteReact = ['Vite', 'Remix', 'React Router', 'TanStack Start'].includes(framework) && isViteReactTailwindProject(deps);
  const templateFramework = ['Astro', 'Vue', 'Nuxt', 'Svelte', 'SvelteKit', 'HTML / Static', 'Blade', 'WordPress', 'EJS', 'Handlebars', 'Django'].includes(framework) && !deps['solid-js'];
  const staticOnlyFramework = ['HTML / Static', 'Blade', 'WordPress', 'EJS', 'Handlebars', 'Django'].includes(framework);
  const [viteVersion, reactVersion, reactDomVersion] = viteReact
    ? await Promise.all([installed('vite'), installed('react'), installed('react-dom')])
    : templateFramework && !staticOnlyFramework
      ? [await (framework === 'Astro' ? installed('astro') : framework === 'Nuxt' ? installed('nuxt') : framework === 'SvelteKit' ? installed('@sveltejs/kit') : installed('vite'))]
      : [];
  const app = files.some(file => /^(?:src\/)?app\/(?:.*\/)?page\.[jt]sx?$/.test(file));
  const pages = files.some(file => /^(?:src\/)?pages\/(?!api\/|_app\.|_document\.|_error\.).*\.[jt]sx?$/.test(file));
  const router = app && pages ? 'mixed' : app ? 'app' : pages ? 'pages' : 'unknown';
  const major = nextVersion ? Number(nextVersion.split('.')[0]) : undefined;
  const viteCompilerSupported = !tailwindVersion || /^[34]\./.test(tailwindVersion);
  const viteMapping = viteReact && (!deps.tailwindcss || viteCompilerSupported);
  const viteReady = viteMapping && Boolean(viteVersion && reactVersion && reactDomVersion) && (!deps.tailwindcss || Boolean(tailwindVersion));
  const templateMapping = templateFramework && (!deps.tailwindcss || viteCompilerSupported);
  const templateReady = templateMapping && (staticOnlyFramework || Boolean(viteVersion)) && (!deps.tailwindcss || Boolean(tailwindVersion));
  const sourceMapping = framework === 'Next.js' && (major === undefined || major >= 13) || viteMapping || templateMapping;
  const sourceAdapter = viteReact ? 'vite-react' : templateMapping ? 'vite-template' : sourceMapping ? 'next' : undefined;
  const checks: CompatibilityCheck[] = [];
  checks.push(viteReact ? {
    id: 'framework', label: 'Source mapping', state: !viteMapping ? 'unsupported' : viteReady ? 'available' : 'setup',
    detail: !viteMapping ? 'Vite source editing requires Tailwind CSS 3 or 4 when Tailwind is installed.'
      : viteReady
        ? tailwindVersion
          ? 'Vite ' + viteVersion + ' with React and Tailwind CSS is installed. Enable the development adapter and connect a local preview.'
          : 'Vite ' + viteVersion + ' with React is installed. Enable the development adapter for JSX text, CSS Modules, and inline style editing.'
        : 'Install this project’s Vite, React, and declared style dependencies before enabling source mapping.',
  } : templateFramework ? {
    id: 'framework', label: 'Source mapping', state: !templateMapping ? 'unsupported' : templateReady ? 'available' : 'setup',
    detail: !templateMapping ? `${framework} source editing requires Tailwind CSS 3 or 4 when Tailwind is installed.`
      : templateReady
        ? `${framework}${viteVersion ? ' ' + viteVersion : ''} is supported. Enable the template adapter or preview server to edit static markup, CSS, and inline styles.`
        : `Install this ${framework} project’s dependencies before enabling source mapping.`,
  } : { id: 'framework', label: 'Source mapping', state: !sourceMapping ? 'unsupported' : nextVersion ? 'available' : 'setup', detail: framework !== 'Next.js'
    ? pkg?.workspaces ? 'Choose a supported app as the project root. Workspace-root editing is not supported yet.'
      : 'This project is preview-only. Source editing supports eligible Next.js, Vite/React, Astro, Vue/Nuxt, Svelte/SvelteKit, HTML/CSS, and template projects.'
    : major !== undefined && major < 13 ? `Next.js ${nextVersion} is installed. Source mapping requires Next.js 13 or newer.`
    : nextVersion ? `Next.js ${nextVersion} installed. Use the development adapter with Turbopack or Webpack; a live connection still needs verification.`
    : 'Install this project’s dependencies before enabling source mapping. The declared version is not a verified runtime.' });
  checks.push(viteReact || templateMapping ? {
    id: 'router', label: 'Page structure', state: 'available', detail: templateMapping ? `The template adapter maps static ${framework} markup rendered by the development preview.` : 'The Vite adapter maps React JSX rendered by the development preview.',
  } : { id: 'router', label: 'Page structure', state: router === 'app' || router === 'pages' || router === 'mixed' ? 'available' : 'limited', detail: router === 'app'
    ? 'App Router detected. Static JSX elements can be inspected once the adapter connects.'
    : router === 'pages' || router === 'mixed' ? `${router === 'mixed' ? 'App and Pages routers' : 'Pages Router'} detected. Static JSX elements can be inspected once the adapter connects.`
    : 'No conventional Next.js page entry was found. Monorepos and custom source roots need an app-level connection.' });
  const tailwindMajor = tailwindVersion?.split('.')[0];
  checks.push({ id: 'styles', label: 'Visual styles', state: tailwindMajor === '3' || tailwindMajor === '4' ? 'available' : deps.tailwindcss && !tailwindVersion ? 'setup' : 'limited', detail: tailwindMajor === '3' || tailwindMajor === '4'
    ? `Tailwind ${tailwindVersion} installed. Each style edit is checked with this project’s compiler; computed class expressions remain protected.`
    : deps.tailwindcss && !tailwindVersion ? 'Tailwind is declared but its installed compiler could not be read. Install dependencies to verify visual style edits.'
    : tailwindVersion ? `Tailwind ${tailwindVersion} is outside the supported compiler versions (3 and 4). Style editing is limited.`
    : 'No installed Tailwind compiler was found. Static text can be edited, alongside unambiguous CSS/CSS Module declarations and inline style properties.' });
  checks.push({ id: 'content', label: 'Editable content', state: 'limited', detail: 'Static JSX/template text, literal classes, CSS Module declarations, and inline styles are supported. Dynamic expressions stay protected.' });
  const editingBeta = ['Vite', 'Remix', 'React Router', 'TanStack Start', 'Astro', 'Vue', 'Nuxt', 'Svelte', 'SvelteKit', 'HTML / Static', 'Blade', 'WordPress', 'EJS', 'Handlebars', 'Django'].includes(framework);
  return { framework, editingBeta, nextVersion, viteVersion, tailwindVersion, router, sourceMapping, sourceAdapter, checks };
}
