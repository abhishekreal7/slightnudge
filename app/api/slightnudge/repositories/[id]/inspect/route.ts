import { NextResponse } from 'next/server';
import { readFile } from 'node:fs/promises';
import { inspectElement } from '@/lib/slightnudge/ast-nudger';
import { resolveRepositoryRoot, resolveRepositorySourcePath } from '@/lib/slightnudge/repository-store';
import { componentSourceHash, verifySingleUseDefinition } from '@/lib/slightnudge/component-ownership';
import { getLatestUndoTarget } from '@/lib/slightnudge/edit-history';
import { corsHeaders, handleCorsPreflight, isAllowedOrigin } from '@/lib/slightnudge/cors';
import { inspectListData } from '@/lib/slightnudge/list-data';
import type { DirectLayoutTarget } from '@/lib/slightnudge/source-inspection-cache';

export async function OPTIONS(request: Request) {
  return handleCorsPreflight(request) || new NextResponse(null, { status: 204 });
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    if (Number(request.headers.get('content-length') || 0) > 4096) {
      return NextResponse.json({ error: 'The source selection is too large.' }, { status: 413, headers: corsHeaders(request) });
    }
    const origin = request.headers.get('origin');
    if (origin && !isAllowedOrigin(origin, request.url)) {
      return NextResponse.json({ error: 'Source inspection must come from this SlightNudge workspace.' }, { status: 403, headers: corsHeaders(request) });
    }

    const { id } = await context.params;
    const body = await request.json();
    if (typeof body.path !== 'string' || body.path.length > 1000) {
      return NextResponse.json({ error: 'Choose a source file from the imported repository.' }, { status: 400, headers: corsHeaders(request) });
    }
    const line = Number(body.line);
    const column = Number(body.column);
    if (!Number.isSafeInteger(line) || line < 1 || !Number.isSafeInteger(column) || column < 1) {
      return NextResponse.json({ error: 'The preview did not provide a valid source location.' }, { status: 400, headers: corsHeaders(request) });
    }

    const source = await resolveRepositorySourcePath(id, body.path);
    const revision = typeof body.sourceRevision === 'string' && /^[a-f0-9]{64}$/.test(body.sourceRevision) ? body.sourceRevision : undefined;
    if (body.sourceRevision !== undefined && !revision) {
      return NextResponse.json({ error: 'The preview did not provide a valid source revision.' }, { status: 400, headers: corsHeaders(request) });
    }
    const sourceText = revision ? await readFile(source.filePath, 'utf8') : undefined;
    const stale = () => NextResponse.json({
      found: false, safeToEdit: false, refusedSafely: true, filePath: source.path, code: 'SOURCE_CHANGED',
      reason: 'The preview source changed. Refresh the preview and select the element again.',
    }, { status: 409, headers: corsHeaders(request) });
    if (sourceText !== undefined && componentSourceHash(sourceText.replace(/^\uFEFF/, '')) !== revision) return stale();
    const result = inspectElement({
      filePath: source.filePath,
      sourceText,
      line,
      column,
      elementId: typeof body.elementId === 'string' ? body.elementId.slice(0, 200) : undefined,
      tagName: typeof body.tagName === 'string' ? body.tagName : undefined,
      className: typeof body.className === 'string' ? body.className : undefined,
      rect: body.rect,
      clickedRect: body.clickedRect,
    });
    if (revision && (!result.found || result.line !== line || result.column !== column ||
        typeof body.tagName !== 'string' || result.tagName?.toLowerCase() !== body.tagName.toLowerCase())) return stale();
    let listData = result.repeated && sourceText && Number.isSafeInteger(body.itemIndex) && body.itemIndex >= 0 && [0, 1].includes(body.itemVariant)
      ? inspectListData({ filePath: source.filePath, source: sourceText, line, column, tagName: result.tagName, itemIndex: body.itemIndex, itemVariant: body.itemVariant })
      : undefined;
    let singleUse = false;
    let directLayoutTargets: DirectLayoutTarget[] | undefined;
    const cssOrInlineEditable = Boolean(result.cssModuleClass || result.inlineStyleEditable);
    const textEditable = result.textEditable === true || Boolean(result.textSegments?.length);
    if (typeof body.instance === 'string' && body.instance.length <= 3500 && (result.safeToEdit || textEditable || cssOrInlineEditable || listData)
        && result.line === line && result.column === column && result.tagName === body.tagName) {
      try {
        const proof = verifySingleUseDefinition({ root: await resolveRepositoryRoot(id), filePath: source.path, line, column,
          trace: body.instance, revision, listData: Boolean(listData), forInspection: true });
        singleUse = true;
        if (result.safeToEdit) directLayoutTargets = proof.directLayoutTargets;
      } catch { listData = undefined; }
    }
    const undoTarget = body.includeUndoTarget === false ? undefined : getLatestUndoTarget(source.filePath, id, source.path);
    const ownership = typeof body.instance === 'string' ? {
      directEdit: singleUse && (result.safeToEdit || cssOrInlineEditable),
      directTextEdit: singleUse && textEditable,
    } : {};
    return NextResponse.json({ ...result, ...ownership, listData, directLayoutTargets, canUndo: Boolean(undoTarget), undoTarget, path: source.path }, { headers: corsHeaders(request) });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Could not inspect that source location.';
    const status = /could not be found/i.test(message) ? 404 : 400;
    return NextResponse.json({ error: message }, { status, headers: corsHeaders(request) });
  }
}

