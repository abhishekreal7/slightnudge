import { requireAccount } from '@/lib/auth/account';
import { getSupabaseAdmin } from '@/lib/db/client';
import { hostedImportRequest, hostedSourceLimit, prepareHostedImport, readHostedImportMetadata } from '@/lib/slightnudge/hosted-project-import';

export async function POST(request: Request) {
  const json = (value: object, status: number) => Response.json(value, { status, headers: { 'Cache-Control': 'no-store' } });
  if (process.env.SLIGHTNUDGE_HOSTED_STAGING !== '1') return json({ error: 'Hosted import is unavailable.' }, 404);
  if (!request.headers.get('authorization')) return json({ error: 'Sign in to import a project.' }, 401);
  const auth = await requireAccount(request);
  if (auth.response) return auth.response;
  const admin = getSupabaseAdmin();
  if (!admin || auth.account.localDemo) return json({ error: 'Hosted import is unavailable.' }, 503);
  const invited = process.env.SLIGHTNUDGE_HOSTED_IMPORT_ACCOUNTS?.split(',').map(value => value.trim()).filter(Boolean);
  if (invited?.length && !invited.includes(auth.account.userId)) return json({ error: 'This account has not been invited to hosted import.' }, 403);

  const reader = request.body?.getReader();
  if (!reader) return json({ error: 'Choose source files to import.' }, 400);
  let input: unknown;
  try {
    const decoder = new TextDecoder('utf-8', { fatal: true });
    let body = '';
    let bytes = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > hostedSourceLimit + 16384) {
        void reader.cancel().catch(() => {});
        return json({ error: 'Choose a smaller set of source files.' }, 413);
      }
      body += decoder.decode(value, { stream: true });
    }
    input = JSON.parse(body + decoder.decode());
  } catch {
    return json({ error: 'The import payload could not be read.' }, 400);
  }
  const parsed = hostedImportRequest.safeParse(input);
  if (!parsed.success) return json({ error: 'Provide a project name, preview URL, and valid JSX or TSX source files.' }, 400);
  let project;
  try {
    project = prepareHostedImport(parsed.data, auth.account.userId, new URL(request.url).origin);
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : 'Could not validate the import.' }, 422);
  }

  try {
    const { error: writeError } = await admin.from('sn_editor_projects').upsert(project, { onConflict: 'id', ignoreDuplicates: true });
    if (writeError) throw writeError;
    const { data: existing, error: readError } = await admin.from('sn_editor_projects').select('target').eq('id', project.id).single();
    if (readError || !existing) throw new Error('Cannot verify the imported project');
    const stored = readHostedImportMetadata(existing.target);
    if (stored.owner !== auth.account.userId || stored.fingerprint !== project.target.fingerprint) {
      return json({ error: 'This import request was already used for a different project.' }, 409);
    }
    const { error: membershipError } = await admin.from('sn_editor_members').upsert(
      { project_id: project.id, actor_id: auth.account.userId },
      { onConflict: 'project_id,actor_id', ignoreDuplicates: true },
    );
    if (membershipError) throw membershipError;
    return json({ id: project.id }, 200);
  } catch {
    return json({ error: 'The import could not be confirmed. Retry to reopen the same import.' }, 503);
  }
}
