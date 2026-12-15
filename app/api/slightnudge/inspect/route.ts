import { readFileSync } from 'node:fs';
import path from 'node:path';
import { withPerfRequest } from '@/lib/slightnudge/perf-stages';
import { NextResponse } from 'next/server';
import { inspectElement } from '@/lib/slightnudge/ast-nudger';
import { CloudBrainError, cloudInspectSource, isCloudTransformEnabled } from '@/lib/slightnudge/cloud-client';
import { getLatestUndoTarget } from '@/lib/slightnudge/edit-history';
import { resolveWorkspaceSourcePath } from '@/lib/slightnudge/repository-store';
import { corsHeaders, handleCorsPreflight, isAllowedOrigin } from '@/lib/slightnudge/cors';

export async function OPTIONS(request: Request) {
  return handleCorsPreflight(request) || new NextResponse(null, { status: 204 });
}

async function measuredPost(request: Request) {
  try {
    const origin = request.headers.get('origin');
    if (origin && !isAllowedOrigin(origin, request.url)) {
      return NextResponse.json({ error: 'Inspection must come from an authorized workspace.' }, { status: 403, headers: corsHeaders(request) });
    }
    const body = await request.json();
    const { filePath, line, column, elementId, tagName, className, rect, clickedRect } = body;

    if (!filePath) {
      return NextResponse.json({ error: 'filePath is required' }, { status: 400, headers: corsHeaders(request) });
    }

    const resolvedPath = resolveWorkspaceSourcePath(filePath);

    if (isCloudTransformEnabled()) {
      const logicalPath = path.relative(process.cwd(), resolvedPath).replace(/\\/g, '/');
      const sourceText = readFileSync(resolvedPath, 'utf8');
      const result = await cloudInspectSource({
        logicalPath,
        sourceText,
        line: line ? Number(line) : undefined,
        column: column ? Number(column) : undefined,
        elementId,
        tagName,
        className,
        rect,
        clickedRect,
      });
      return NextResponse.json(
        { ...result, filePath: resolvedPath, undoTarget: getLatestUndoTarget(resolvedPath) },
        { headers: corsHeaders(request) }
      );
    }

    const result = inspectElement({
      filePath: resolvedPath,
      line: line ? Number(line) : undefined,
      column: column ? Number(column) : undefined,
      elementId,
      tagName,
      className,
      rect,
      clickedRect,
    });

    return NextResponse.json({ ...result, undoTarget: getLatestUndoTarget(resolvedPath) }, { headers: corsHeaders(request) });
  } catch (error: any) {
    if (error instanceof CloudBrainError) {
      return NextResponse.json(
        { success: false, code: error.code, error: error.message },
        { status: error.status, headers: corsHeaders(request) }
      );
    }
    return NextResponse.json(
      { error: error?.message || 'Inspection failed' },
      { status: 500, headers: corsHeaders(request) }
    );
  }
}


export const POST = withPerfRequest(measuredPost);
