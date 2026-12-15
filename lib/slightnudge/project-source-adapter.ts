import { getNextSourceAdapterStatus, installNextSourceAdapter, removeNextSourceAdapter, syncNextSourceAdapter } from './next-source-adapter';
import { getTemplateSourceAdapterStatus, installTemplateSourceAdapter, removeTemplateSourceAdapter, syncTemplateSourceAdapter } from './template-source-adapter';
import { getViteSourceAdapterStatus, installViteSourceAdapter, removeViteSourceAdapter, syncViteSourceAdapter } from './vite-source-adapter';
import { inspectProjectCompatibility, type ProjectCompatibility } from './project-compatibility';
import { resolveRepositoryRoot } from './repository-store';

const nextAdapter = { status: getNextSourceAdapterStatus, install: installNextSourceAdapter, remove: removeNextSourceAdapter, sync: syncNextSourceAdapter };
const viteAdapter = { status: getViteSourceAdapterStatus, install: installViteSourceAdapter, remove: removeViteSourceAdapter, sync: syncViteSourceAdapter };
const templateAdapter = { status: getTemplateSourceAdapterStatus, install: installTemplateSourceAdapter, remove: removeTemplateSourceAdapter, sync: syncTemplateSourceAdapter };

export function projectSourceAdapter(project: ProjectCompatibility) {
  if (project.framework === 'Next.js') return nextAdapter;
  if (project.sourceAdapter === 'vite-react') return viteAdapter;
  if (project.sourceAdapter === 'vite-template') return templateAdapter;
}

export async function repositorySourceAdapter(repositoryId: string) {
  const root = await resolveRepositoryRoot(repositoryId);
  return projectSourceAdapter(await inspectProjectCompatibility(root, []));
}

const syncing = new Map<string, Promise<{ updated: boolean } | undefined>>();

export function syncRepositorySourceAdapter(repositoryId: string) {
  const inFlight = syncing.get(repositoryId);
  if (inFlight) return inFlight;
  const update = repositorySourceAdapter(repositoryId).then(adapter => adapter?.sync(repositoryId)).finally(() => syncing.delete(repositoryId));
  syncing.set(repositoryId, update);
  return update;
}
