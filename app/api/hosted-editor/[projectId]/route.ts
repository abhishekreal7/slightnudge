import { z } from 'zod';
import { requireAccount } from '@/lib/auth/account';
import { getSupabaseAdmin } from '@/lib/db/client';
import { updateStaticJsxText } from '@/lib/slightnudge/ast-nudger';
import type { HostedEditorState } from '@/lib/slightnudge/hosted-editor-contract';
import { hostedLayoutPatch, readHostedClassName, stageHostedLayout } from '@/lib/slightnudge/hosted-editor-layout';
import { allowedHostedPreview, hostedImportPatches, hostedImportRevisions, hostedSourcePath, importedLayoutTarget, importedTarget, isHostedImport, readHostedImportMetadata, readHostedImportSnapshot, stageHostedImportLayout, stageHostedImportText } from '@/lib/slightnudge/hosted-project-import';

const id = z.uuid();
const targetSchema = z.object({ path: z.string(), line: z.number().int().positive(), column: z.number().int().positive(), elementId: z.string().optional(), revision: z.string().optional(), previewClassName: z.string().max(12000).optional() });
const common = { operationId: id, baseRevision: id };
const translation = z.number().int().min(-2048).max(2048);
const layoutSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('move'), x: translation, y: translation }),
  z.strictObject({ kind: z.literal('resize'), property: z.enum(['width', 'maxWidth', 'flexBasis']), width: z.number().min(1).max(2048) }),
]);
const commandSchema = z.discriminatedUnion('action', [
  z.strictObject({ ...common, action: z.literal('stage'), draftId: id.nullable(), value: z.string().trim().min(1).max(2000), layout: layoutSchema.optional(),
    selection: importedTarget.extend({ beforeText: z.string().min(1).max(2000) }).optional(), layoutTarget: importedLayoutTarget.optional() }),
  z.strictObject({ ...common, action: z.literal('save'), draftId: id }),
  z.strictObject({ ...common, action: z.literal('undo') }),
]);

const json = (value: unknown, status = 200) => Response.json(value, { status, headers: { 'Cache-Control': 'no-store' } });
const notFound = () => json({ error: 'This staging project is unavailable.' }, 404);

type RouteContext = { params: Promise<{ projectId: string }> };
async function handle(request: Request, context: RouteContext) {
  const project = id.safeParse((await context.params).projectId);
  if (!project.success || process.env.SLIGHTNUDGE_HOSTED_STAGING !== '1') return notFound();
  if (!request.headers.get('authorization')) return json({ error: 'Sign in to continue.' }, 401);

  const auth = await requireAccount(request);
  if (auth.response) return auth.response;
  if (request.method === 'POST' && request.headers.get('x-editor-actor') !== auth.account.userId) return json({ error: 'The signed-in account changed. Reopen staging to continue.' }, 401);
  const admin = getSupabaseAdmin();
  if (!admin || auth.account.localDemo) return json({ error: 'Staging sign-in is unavailable.' }, 503);
  const scope = { p_actor: auth.account.userId, p_project: project.data };

  try {
    let command;
    if (request.method === 'POST') {
      let bytes = 0;
      const reader = request.body?.getReader();
      let raw = '';
      if (!reader) return json({ error: 'An editor command is required.' }, 400);
      const decoder = new TextDecoder();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        if (bytes > 16384) {
          void reader.cancel().catch(() => {});
          return json({ error: 'The editor command is too large.' }, 413);
        }
        raw += decoder.decode(value, { stream: true });
      }
      let body: unknown;
      try { body = JSON.parse(raw + decoder.decode()); } catch { return json({ error: 'Invalid editor command.' }, 400); }
      const parsed = commandSchema.safeParse(body);
      if (!parsed.success) return json({ error: 'Invalid editor command.' }, 400);
      command = parsed.data;
    }

    const { data: current, error } = await admin.rpc('sn_editor_command', {
      ...scope, p_action: 'read', ...(command ? { p_operation: command.operationId } : {}),
    });
    if (error || !current) throw new Error('Could not read staging project');
    if (current.code === 'NOT_FOUND') return notFound();
    const imported = isHostedImport(current.project.target) ? readHostedImportMetadata(current.project.target) : undefined;
    const legacy = imported ? undefined : targetSchema.parse(current.project.target);
    const url = new URL(request.url);
    const previewUrl = allowedHostedPreview(current.project.preview_url, url.origin, !imported);

    if (!command) {
      const state = {
        actorId: scope.p_actor, name: current.project.name, previewUrl,
        previewText: current.project.preview_text, text: current.project.text_value, revision: current.project.revision,
        draft: current.draft ? { id: current.draft.id, text: current.draft.text_value, baseRevision: current.draft.base_revision } : null,
        canUndo: current.canUndo,
      };
      const requestedSource = url.searchParams.get('source');
      if (imported) {
        if (requestedSource !== null) {
          if (!hostedSourcePath.safeParse(requestedSource).success) return json({ error: 'Invalid source file path.' }, 400);
          const file = readHostedImportSnapshot(current.project.source).files.find(candidate => candidate.path === requestedSource);
          if (!file) return notFound();
          return new Response(file.source, { headers: {
            'Cache-Control': 'no-store', 'Content-Type': 'text/plain; charset=utf-8', 'X-Content-Type-Options': 'nosniff',
            'Content-Disposition': `attachment; filename="${file.path.split('/').at(-1)}"`,
          } });
        }
        const snapshot = readHostedImportSnapshot(current.draft?.source ?? current.project.source);
        const revisions = hostedImportRevisions(imported);
        return json({ ...state, imported: { paths: snapshot.files.map(file => file.path), revisions, patches: hostedImportPatches(snapshot, revisions) } } satisfies HostedEditorState);
      }
      if (!legacy || requestedSource !== null) return notFound();
      const { previewClassName, ...target } = legacy;
      const className = previewClassName === undefined ? undefined : readHostedClassName(current.draft?.source ?? current.project.source, target);
      return json({ ...state, target, layoutEnabled: className !== undefined,
        layoutPatch: className !== undefined && previewClassName !== undefined ? hostedLayoutPatch(target, previewClassName, className) : undefined,
      } satisfies HostedEditorState);
    }

    const { action, operationId, ...payload } = command;
    let source: string | null = null;
    if (command.action === 'stage' && !current.completed && command.baseRevision === current.project.revision && command.draftId === (current.draft?.id ?? null)) {
      try {
        const working = current.draft?.base_revision === current.project.revision ? current.draft : current.project;
        if (imported) {
          const snapshot = readHostedImportSnapshot(working.source);
          let edit;
          if (command.layout && command.layoutTarget && !command.selection) {
            edit = stageHostedImportLayout(imported, snapshot, command.layoutTarget, command.layout);
          } else if (command.selection && !command.layout && !command.layoutTarget) {
            const { beforeText, ...anchor } = command.selection;
            edit = stageHostedImportText(imported, snapshot, anchor, beforeText, command.value);
          } else return json({ error: 'Choose a mapped element in the imported source.' }, 422);
          if ('error' in edit) return json({ error: edit.error }, edit.status ?? 422);
          source = edit.source;
        } else if (!legacy || command.selection || command.layoutTarget) {
          return json({ error: 'Choose the registered staging element.' }, 422);
        } else if (command.layout) {
          const { previewClassName, ...target } = legacy;
          if (previewClassName === undefined) return json({ error: 'This staging target has no registered layout baseline.' }, 422);
          if (command.value !== working.text_value) return json({ error: 'The text changed. Reconnect before changing the layout.' }, 409);
          const edit = stageHostedLayout(working.source, target, previewClassName, command.layout);
          if (!edit.success) return json({ error: edit.reason }, 422);
          source = edit.source;
        } else {
          const target = legacy;
          const edit = updateStaticJsxText({ filePath: target.path, line: target.line, column: target.column, elementId: target.elementId,
            sourceText: working.source, value: command.value, dryRun: true });
          if (!edit.success || edit.updatedSource === undefined) return json({ error: edit.success ? 'Could not verify the updated source.' : edit.reason }, 422);
          source = edit.updatedSource;
        }
        if (Buffer.byteLength(source, 'utf8') > 524288) return json({ error: 'The edited source exceeds the staging limit.' }, 422);
      } catch {
        return json({ error: command.layout ? 'The source layout could not be verified.' : 'The source text could not be verified.' }, 422);
      }
    }
    const { data: receipt, error: commandError } = await admin.rpc('sn_editor_command', {
      ...scope, p_action: action, p_operation: operationId, p_request: payload, p_source: source,
    });
    if (commandError || !receipt) throw new Error('Could not record staging edit');
    if (receipt.code === 'NOT_FOUND') return notFound();
    if (receipt.code) return json({ code: receipt.code, error: 'The draft or source changed. Review the current revision and retry.' }, receipt.code === 'INVALID' ? 400 : 409);
    return json(receipt);
  } catch (error) {
    console.warn('Hosted staging request failed', error instanceof z.ZodError ? 'Invalid project target mapping' : error instanceof Error ? error.message : 'Unknown error');
    return json({ error: 'The hosted editor could not reach staging. Your queued edit can be retried.' }, 503);
  }
}

export const GET = handle;
export const POST = handle;
