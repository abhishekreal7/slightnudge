import { createHash } from 'node:crypto';
import { NextResponse } from 'next/server';
import {
  deleteElement,
  duplicateElement,
  insertElement,
  nudgeElement,
  reorderElement,
  updateStaticClassToken,
  updateStaticJsxText,
  updateStaticTailwindClass,
  wrapElement,
  type EditableStyleProperty,
} from '@/lib/slightnudge/ast-nudger';
import {
  normalizeLogicalSourcePath,
  requireCloudAccount,
  validateSourceTextInput,
} from '@/lib/slightnudge/cloud-auth';
import { corsHeaders, handleCorsPreflight } from '@/lib/slightnudge/cors';
import { assertSourceRevision } from '@/lib/slightnudge/source-draft';

const NUDGE_DIRECTIONS = new Set(['left', 'right', 'up', 'down']);
const REORDER_DIRECTIONS = new Set(['earlier', 'later', 'top', 'bottom']);
const INSERT_POSITIONS = new Set(['inside-end', 'after']);

function sourceRevision(text: string): string {
  const clean = text.startsWith('\uFEFF') ? text.slice(1) : text;
  return createHash('sha256').update(clean).digest('hex');
}

export async function OPTIONS(request: Request) {
  return handleCorsPreflight(request) || new NextResponse(null, { status: 204 });
}

export async function POST(request: Request) {
  const headers = { ...corsHeaders(request), 'Cache-Control': 'no-store' };
  const auth = await requireCloudAccount(request, { requirePaidPlan: true });
  if (!auth.valid) return auth.response;

  try {
    const contentLength = Number(request.headers.get('content-length') || 0);
    if (contentLength > 768 * 1024) {
      return NextResponse.json({ error: 'Transform payload is too large.' }, { status: 413, headers });
    }
    const body = await request.json();
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ error: 'Invalid transform payload.' }, { status: 400, headers });
    }

    const kind = typeof body.kind === 'string' ? body.kind : '';
    const logicalPath = normalizeLogicalSourcePath(body.logicalPath);
    const sourceText = validateSourceTextInput(body.sourceText);

    if (typeof body.expectedRevision === 'string' && body.expectedRevision.length > 0) {
      assertSourceRevision(sourceText, body.expectedRevision);
    }

    const line = body.line ? Number(body.line) : undefined;
    const column = body.column ? Number(body.column) : undefined;
    const elementId = typeof body.elementId === 'string' ? body.elementId : undefined;
    const tagName = typeof body.tagName === 'string' ? body.tagName : undefined;

    let result: {
      success: boolean;
      reason?: string;
      updatedSource?: string;
      line?: number;
      oldToken?: string;
      newToken?: string;
      oldClassName?: string;
      newClassName?: string;
      oldValue?: string;
      newValue?: string;
      presetName?: string;
    };

    if (kind === 'style') {
      if (typeof body.property !== 'string' || typeof body.value !== 'string') {
        return NextResponse.json({ error: 'Style property and value are required.' }, { status: 400, headers });
      }
      result = updateStaticTailwindClass({
        filePath: logicalPath,
        sourceText,
        line,
        column,
        elementId,
        property: body.property as EditableStyleProperty,
        value: body.value,
        breakpoint: typeof body.breakpoint === 'string' ? body.breakpoint : undefined,
        important: body.important === true,
        dryRun: true,
      });
    } else if (kind === 'text') {
      if (typeof body.value !== 'string') {
        return NextResponse.json({ error: 'Updated text value is required.' }, { status: 400, headers });
      }
      result = updateStaticJsxText({
        filePath: logicalPath,
        sourceText,
        line,
        column,
        elementId,
        value: body.value,
        dryRun: true,
      });
    } else if (kind === 'class-token') {
      if (body.operation !== 'add' && body.operation !== 'remove') {
        return NextResponse.json({ error: 'Class token operation must be add or remove.' }, { status: 400, headers });
      }
      if (typeof body.token !== 'string') {
        return NextResponse.json({ error: 'Class token string is required.' }, { status: 400, headers });
      }
      result = updateStaticClassToken({
        filePath: logicalPath,
        sourceText,
        line,
        column,
        elementId,
        operation: body.operation,
        token: body.token,
        dryRun: true,
      });
    } else if (kind === 'nudge') {
      if (typeof body.direction !== 'string' || !NUDGE_DIRECTIONS.has(body.direction)) {
        return NextResponse.json({ error: 'Valid nudge direction is required.' }, { status: 400, headers });
      }
      result = nudgeElement({
        filePath: logicalPath,
        sourceText,
        line,
        column,
        elementId,
        direction: body.direction as 'left' | 'right' | 'up' | 'down',
        stepSize: body.stepSize === 'big' ? 'big' : 'normal',
        breakpoint: typeof body.breakpoint === 'string' ? body.breakpoint : undefined,
        dryRun: true,
      });
    } else if (kind === 'reorder') {
      const direction = typeof body.direction === 'string' && REORDER_DIRECTIONS.has(body.direction)
        ? (body.direction as 'earlier' | 'later' | 'top' | 'bottom')
        : undefined;
      const targetIndex = typeof body.targetIndex === 'number' && Number.isInteger(body.targetIndex) && body.targetIndex >= 0
        ? body.targetIndex
        : undefined;
      if (!direction && targetIndex === undefined) {
        return NextResponse.json({ error: 'Reorder direction or targetIndex is required.' }, { status: 400, headers });
      }
      result = reorderElement({
        filePath: logicalPath,
        sourceText,
        line,
        column,
        elementId,
        tagName,
        className: typeof body.className === 'string' ? body.className : undefined,
        direction,
        targetIndex,
        dryRun: true,
      });
    } else if (kind === 'duplicate') {
      result = duplicateElement({
        filePath: logicalPath,
        sourceText,
        line,
        column,
        elementId,
        tagName,
        dryRun: true,
      });
    } else if (kind === 'delete') {
      result = deleteElement({
        filePath: logicalPath,
        sourceText,
        line,
        column,
        elementId,
        tagName,
        dryRun: true,
      });
    } else if (kind === 'wrap') {
      result = wrapElement({
        filePath: logicalPath,
        sourceText,
        line,
        column,
        elementId,
        tagName,
        containerTag: typeof body.containerTag === 'string' ? body.containerTag : undefined,
        containerClassName: typeof body.containerClassName === 'string' ? body.containerClassName : undefined,
        dryRun: true,
      });
    } else if (kind === 'insert') {
      if (typeof body.presetId !== 'string' || !body.presetId) {
        return NextResponse.json({ error: 'Asset presetId is required.' }, { status: 400, headers });
      }
      const position = typeof body.position === 'string' && INSERT_POSITIONS.has(body.position)
        ? (body.position as 'inside-end' | 'after')
        : undefined;
      result = insertElement({
        filePath: logicalPath,
        sourceText,
        line,
        column,
        elementId,
        tagName,
        presetId: body.presetId,
        position,
        dryRun: true,
      });
    } else {
      return NextResponse.json(
        { error: 'Supported cloud transforms are style, text, class-token, nudge, reorder, duplicate, delete, wrap, and insert.' },
        { status: 400, headers }
      );
    }

    if (!result.success || typeof result.updatedSource !== 'string') {
      return NextResponse.json(
        { success: false, error: result.reason || 'This element cannot be modified safely.' },
        { status: 422, headers }
      );
    }

    return NextResponse.json(
      {
        success: true,
        logicalPath,
        plan: auth.context.account.plan,
        revision: sourceRevision(result.updatedSource),
        updatedSource: result.updatedSource,
        line: result.line,
        oldToken: result.oldToken,
        newToken: result.newToken,
        oldClassName: result.oldClassName,
        newClassName: result.newClassName,
        oldValue: result.oldValue,
        newValue: result.newValue,
        presetName: result.presetName,
      },
      { headers }
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Cloud source transform failed.';
    const status = /source changed/i.test(message) ? 409 : 400;
    return NextResponse.json({ success: false, error: message }, { status, headers });
  }
}
