import { createHash } from 'node:crypto';
import { z } from 'zod';
import { updateStaticInlineStyle, updateStaticJsxText } from './ast-nudger';
import type { HostedLayoutEdit } from './hosted-editor-contract';
import { readHostedClassName, supportedHostedWidth } from './hosted-editor-layout';
import { validInlineStyleValue } from './inline-style';
import { INLINE_LAYOUT_PROPERTIES, type CanvasRenderPatch } from './source-canvas-contract';
import { inspectTranslation } from './translation';

export const hostedSourceLimit = 524288;
export const hostedSourcePath = z.string().max(260).regex(/^(?:[\w-]+(?:\.[\w-]+)*\/)*[\w-]+(?:\.[\w-]+)*\.[jt]sx$/i)
  .refine(path => !path.split('/').some(part => part.toLowerCase() === 'node_modules'), 'Select application source files');
const fileSchema = z.strictObject({ path: hostedSourcePath, source: z.string().min(1).max(hostedSourceLimit) });
export const hostedImportRequest = z.strictObject({
  importId: z.uuid(),
  name: z.string().trim().min(1).max(100),
  previewUrl: z.string().max(2048),
  files: z.array(fileSchema).min(1).max(80),
});
export const importedTarget = z.strictObject({
  path: hostedSourcePath,
  line: z.number().int().min(1).max(hostedSourceLimit),
  column: z.number().int().min(1).max(hostedSourceLimit),
});
export const importedLayoutTarget = importedTarget.extend({ revision: z.string().regex(/^[a-f0-9]{64}$/) });
const metadata = z.strictObject({
  kind: z.literal('source-import'),
  owner: z.uuid(),
  fingerprint: z.string().regex(/^[a-f0-9]{64}$/),
  files: z.array(fileSchema).min(1).max(80),
});
const snapshot = z.strictObject({
  files: z.array(fileSchema).min(1).max(80),
  edits: z.array(z.strictObject({
    anchor: importedTarget,
    before: z.string(),
    text: z.string().min(1).max(2000),
  })).max(200),
  layoutEdits: z.array(z.strictObject({
    anchor: importedTarget,
    property: z.enum(['translate', 'width', 'maxWidth', 'flexBasis']),
    before: z.string().max(160),
    after: z.string().max(160),
  })).max(200).default([]),
});
type ImportMetadata = z.infer<typeof metadata>;
type ImportSnapshot = z.infer<typeof snapshot>;
type ImportedTarget = z.infer<typeof importedTarget>;
const anchorKey = (anchor: ImportedTarget) => `${anchor.path}:${anchor.line}:${anchor.column}`;
const sourceRevision = (source: string) => createHash('sha256').update(source.replace(/^\uFEFF/, '')).digest('hex');

export function allowedHostedPreview(value: string, appOrigin: string, allowLocalFixture = false) {
  const url = new URL(value);
  const app = new URL(appOrigin);
  const isLoopback = (hostname: string) => ['127.0.0.1', 'localhost', '[::1]'].includes(hostname);
  const loopback = isLoopback(url.hostname) && isLoopback(app.hostname);
  const sameOrigin = url.origin === app.origin || loopback && url.port === app.port && url.protocol === app.protocol;
  if (url.username || url.password || url.hash || url.search) throw new Error('Use a preview URL without credentials, a query, or a fragment.');
  if (allowLocalFixture && sameOrigin && url.pathname === '/studio/preview/fixture-1') return url.href;
  const allowed = process.env.SLIGHTNUDGE_STAGING_PREVIEW_ORIGINS?.split(',').map(origin => origin.trim()) || [];
  if (sameOrigin || (url.protocol !== 'https:' && !(loopback && url.protocol === 'http:')) || !allowed.includes(url.origin)) {
    throw new Error('Choose an approved preview on a separate origin.');
  }
  return url.href;
}

export function isHostedImport(target: unknown): boolean {
  return Boolean(target && typeof target === 'object' && 'kind' in target && target.kind === 'source-import');
}

export function prepareHostedImport(request: z.infer<typeof hostedImportRequest>, owner: string, appOrigin: string) {
  const previewUrl = allowedHostedPreview(request.previewUrl, appOrigin);
  const files = [...request.files].sort((a, b) => a.path.localeCompare(b.path));
  if (new Set(files.map(file => file.path.toLowerCase())).size !== files.length) throw new Error('Source file paths must be unique.');
  const source = JSON.stringify({ files, edits: [] });
  if (Buffer.byteLength(source) > hostedSourceLimit) throw new Error('Choose a smaller set of source files. Hosted source is limited to 512 KB.');
  const fingerprint = createHash('sha256').update(JSON.stringify({ name: request.name, previewUrl, files })).digest('hex');
  // Scope idempotency to the authenticated owner. An interrupted membership write
  // can be retried with the same import without giving another account access.
  const bytes = createHash('sha256').update('hosted-import:' + owner + ':' + request.importId).digest();
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = bytes.toString('hex', 0, 16);
  const id = [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
  return { id, name: request.name, preview_url: previewUrl, target: { kind: 'source-import' as const, owner, fingerprint, files },
    source, preview_text: '', text_value: '' };
}

export function readHostedImportMetadata(value: unknown): ImportMetadata {
  return metadata.parse(value);
}

export function readHostedImportSnapshot(source: string): ImportSnapshot {
  return snapshot.parse(JSON.parse(source));
}

export function hostedImportPatches(saved: ImportSnapshot, revisions: Record<string, string>): CanvasRenderPatch[] {
  const patches = new Map<string, CanvasRenderPatch>();
  for (const edit of saved.edits) {
    patches.set(anchorKey(edit.anchor), { before: edit.anchor, after: edit.anchor, beforeText: edit.before, text: edit.text });
  }
  for (const edit of saved.layoutEdits) {
    const key = anchorKey(edit.anchor);
    const patch: CanvasRenderPatch = patches.get(key) ?? { before: edit.anchor, after: edit.anchor };
    patch.before = patch.after = { ...edit.anchor, revision: revisions[edit.anchor.path] };
    patch.inlineLayout ??= {};
    patch.inlineLayout[INLINE_LAYOUT_PROPERTIES[edit.property]] = { before: edit.before, after: edit.after };
    patches.set(key, patch);
  }
  return [...patches.values()];
}

export function hostedImportRevisions(original: ImportMetadata) {
  return Object.fromEntries(original.files.map(file => [file.path, sourceRevision(file.source)]));
}

const sourceOptions = (anchor: ImportedTarget, sourceText: string) => ({
  filePath: anchor.path, line: anchor.line, column: anchor.column, sourceText, dryRun: true as const,
});

function rebuildImportedFile(file: ImportMetadata['files'][number], snapshot: ImportSnapshot) {
  const changes = [
    ...snapshot.edits.map(edit => ({ ...edit, kind: 'text' as const })),
    ...snapshot.layoutEdits.map(edit => ({ ...edit, kind: 'layout' as const })),
  ].filter(edit => edit.anchor.path === file.path);
  // Work backwards through the original coordinates. At a shared anchor the
  // text is updated before style attributes, which can shift its contents.
  changes.sort((a, b) => b.anchor.line - a.anchor.line || b.anchor.column - a.anchor.column || Number(a.kind === 'layout') - Number(b.kind === 'layout'));
  let updated = file.source;
  for (const edit of changes) {
    const options = sourceOptions(edit.anchor, updated);
    const result = edit.kind === 'text' ? updateStaticJsxText({ ...options, value: edit.text })
      : updateStaticInlineStyle({ ...options, property: edit.property, value: edit.after, nativeOnly: true });
    if (!result.success || result.updatedSource === undefined) {
      return { error: result.success ? 'The source edit could not be verified.' : result.reason, status: 422 as const };
    }
    updated = result.updatedSource;
    if (file.source.startsWith('\uFEFF') && !updated.startsWith('\uFEFF')) updated = '\uFEFF' + updated;
  }
  const source = JSON.stringify({ ...snapshot, files: snapshot.files.map(entry => entry.path === file.path ? { ...entry, source: updated } : entry) });
  if (snapshot.edits.length + snapshot.layoutEdits.length > 200 || Buffer.byteLength(source) > hostedSourceLimit) {
    return { error: 'The edited source exceeds the hosted project limit.', status: 422 as const };
  }
  return { source };
}

export function stageHostedImportText(original: ImportMetadata, current: ImportSnapshot, anchor: ImportedTarget, expectedText: string, value: string) {
  const file = original.files.find(candidate => candidate.path === anchor.path);
  if (!file) return { error: 'This element is outside the imported source files.', status: 422 as const };
  const first = updateStaticJsxText({ ...sourceOptions(anchor, file.source), value });
  if (!first.success || typeof first.oldValue !== 'string') {
    return { error: first.success ? 'The source text could not be verified.' : first.reason, status: 422 as const };
  }
  const sameAnchor = (candidate: ImportedTarget) => anchorKey(candidate) === anchorKey(anchor);
  const previous = current.edits.find(edit => sameAnchor(edit.anchor));
  if ((previous?.text ?? first.oldValue).trim() !== expectedText.trim()) {
    return { error: 'The preview text differs from this source revision. Reconnect to the matching preview.', status: 409 as const };
  }
  const edits = current.edits.filter(edit => !sameAnchor(edit.anchor));
  if (first.oldValue !== value) edits.push({ anchor, before: first.oldValue, text: value });
  return rebuildImportedFile(file, { ...current, edits });
}

export function stageHostedImportLayout(original: ImportMetadata, current: ImportSnapshot, target: z.infer<typeof importedLayoutTarget>, layout: HostedLayoutEdit) {
  const { revision, ...anchor } = target;
  const file = original.files.find(candidate => candidate.path === anchor.path);
  if (!file || sourceRevision(file.source) !== revision) {
    return { error: 'This preview differs from the imported source. Reconnect to the matching preview.', status: 422 as const };
  }
  const classes = readHostedClassName(file.source, anchor) ?? '';
  const property = layout.kind === 'move' ? 'translate' : layout.property;
  const after = layout.kind === 'move' ? `${layout.x}px ${layout.y}px` : `${layout.width}px`;
  const result = updateStaticInlineStyle({ ...sourceOptions(anchor, file.source), property, value: after, nativeOnly: true });
  if (!result.success) return { error: result.reason, status: 422 as const };
  const before = layout.kind === 'resize' && /^\d+(?:\.\d+)?$/.test(result.oldValue) ? `${result.oldValue}px` : result.oldValue;
  if (!validInlineStyleValue(before)) return { error: 'The existing inline layout could not be verified.', status: 422 as const };
  if (layout.kind === 'move') {
    const classesPosition = inspectTranslation(classes).position;
    if (!classesPosition || classesPosition.x || classesPosition.y || !inspectTranslation(classes, before).position) {
      return { error: 'Move cannot safely replace this element’s authored transform.', status: 422 as const };
    }
  } else if (!supportedHostedWidth(classes, layout.property)) {
    return { error: 'This width uses responsive or overlapping rules.', status: 422 as const };
  }
  const layoutEdits = current.layoutEdits.filter(edit => anchorKey(edit.anchor) !== anchorKey(anchor) || edit.property !== property);
  if (before !== after && !(property === 'translate' && !before && after === '0px 0px')) layoutEdits.push({ anchor, property, before, after });
  return rebuildImportedFile(file, { ...current, layoutEdits });
}
