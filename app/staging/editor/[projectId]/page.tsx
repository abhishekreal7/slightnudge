import { notFound } from 'next/navigation';
import { HostedEditorStaging } from '@/components/slightnudge/HostedEditorStaging';

export const dynamic = 'force-dynamic';

export default async function HostedEditorPage({ params }: { params: Promise<{ projectId: string }> }) {
  if (process.env.SLIGHTNUDGE_HOSTED_STAGING !== '1') notFound();
  const { projectId } = await params;
  return <HostedEditorStaging key={projectId} projectId={projectId} />;
}
