import { NextResponse } from 'next/server';
import { inspectElement } from '@/lib/slightnudge/ast-nudger';
import {
  normalizeLogicalSourcePath,
  requireCloudAccount,
  validateSourceTextInput,
} from '@/lib/slightnudge/cloud-auth';
import { corsHeaders, handleCorsPreflight } from '@/lib/slightnudge/cors';

export async function OPTIONS(request: Request) {
  return handleCorsPreflight(request) || new NextResponse(null, { status: 204 });
}

export async function POST(request: Request) {
  const headers = { ...corsHeaders(request), 'Cache-Control': 'no-store' };
  const auth = await requireCloudAccount(request, { requirePaidPlan: false });
  if (!auth.valid) return auth.response;

  try {
    const contentLength = Number(request.headers.get('content-length') || 0);
    if (contentLength > 768 * 1024) {
      return NextResponse.json({ error: 'Inspection payload is too large.' }, { status: 413, headers });
    }
    const body = await request.json();
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ error: 'Invalid inspect payload.' }, { status: 400, headers });
    }

    const logicalPath = normalizeLogicalSourcePath(body.logicalPath);
    const sourceText = validateSourceTextInput(body.sourceText);

    const result = inspectElement({
      filePath: logicalPath,
      sourceText,
      line: body.line ? Number(body.line) : undefined,
      column: body.column ? Number(body.column) : undefined,
      elementId: typeof body.elementId === 'string' ? body.elementId : undefined,
      tagName: typeof body.tagName === 'string' ? body.tagName : undefined,
      className: typeof body.className === 'string' ? body.className : undefined,
      rect: body.rect && typeof body.rect === 'object' ? body.rect : undefined,
      clickedRect: body.clickedRect && typeof body.clickedRect === 'object' ? body.clickedRect : undefined,
    });

    return NextResponse.json(
      { ...result, logicalPath, plan: auth.context.account.plan },
      { headers }
    );
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Cloud inspection failed.' },
      { status: 400, headers }
    );
  }
}
