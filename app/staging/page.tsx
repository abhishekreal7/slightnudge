import { notFound } from 'next/navigation';
import { HostedProjectImport } from '@/components/slightnudge/HostedProjectImport';

export const dynamic = 'force-dynamic';

export default function StagingPage() {
  if (process.env.SLIGHTNUDGE_HOSTED_STAGING !== '1') notFound();
  return <HostedProjectImport />;
}
