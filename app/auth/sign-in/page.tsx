import { redirect } from 'next/navigation';

export default async function SignInRedirect({ searchParams }: { searchParams: Promise<{ returnTo?: string }> }) {
  const { returnTo } = await searchParams;
  redirect(returnTo === 'pricing' ? '/login?next=%2Fpricing' : '/login');
}
