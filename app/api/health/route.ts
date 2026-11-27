import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

function envConfigured(value: string | undefined, ...placeholders: string[]) {
  if (!value || !value.trim()) return false;
  return !placeholders.some((placeholder) => value.includes(placeholder));
}

export async function GET(request: Request) {
  const strict = new URL(request.url).searchParams.get('strict') === '1';
  const checks = {
    database:
      envConfigured(process.env.NEXT_PUBLIC_SUPABASE_URL, 'your-project') &&
      envConfigured(process.env.SUPABASE_SERVICE_ROLE_KEY, 'your-service-role'),
    auth:
      envConfigured(process.env.NEXT_PUBLIC_SUPABASE_URL, 'your-project') &&
      envConfigured(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, 'your-anon-key'),
    payments:
      envConfigured(process.env.DODO_PAYMENTS_API_KEY, 'dodo_api_xxx') &&
      envConfigured(process.env.DODO_PAYMENTS_WEBHOOK_KEY, 'whsec_xxx'),
    ai: envConfigured(process.env.ANTHROPIC_API_KEY, 'sk-ant-xxx'),
    encryption: Boolean(
      process.env.SHIPCHECK_ENCRYPTION_KEY &&
      process.env.SHIPCHECK_ENCRYPTION_KEY.length >= 32
    ),
  };

  const productionDegraded = process.env.NODE_ENV === 'production' && !checks.database;
  const healthy = !(strict && productionDegraded);

  return NextResponse.json(
    {
      status: healthy ? 'healthy' : 'degraded',
      environment: process.env.NODE_ENV || 'development',
      timestamp: new Date().toISOString(),
      uptime: Math.floor(process.uptime()),
      version: '1.0.0',
      checks,
    },
    {
      status: healthy ? 200 : 503,
      headers: {
        'Cache-Control': 'no-store, no-cache, must-revalidate',
      },
    }
  );
}
