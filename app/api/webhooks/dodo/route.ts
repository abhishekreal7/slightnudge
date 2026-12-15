import { editorBillingEvent, updateEditorBilling } from '@/lib/payments/editor-billing';
import { NextResponse } from 'next/server';
import { handleDodoWebhookEvent, verifyDodoWebhook } from '@/lib/payments/dodo';

export async function POST(req: Request) {
  try {
    const rawBody = await req.text();

    const headers: Record<string, string> = {};
    req.headers.forEach((val, key) => {
      headers[key.toLowerCase()] = val;
    });

    let event: unknown;
    let editorSignature = false;
    try {
      event = verifyDodoWebhook(rawBody, headers, { editor: true });
      editorSignature = true;
    } catch {
      try {
        event = verifyDodoWebhook(rawBody, headers);
      } catch {
        return NextResponse.json({ error: 'Invalid webhook signature' }, { status: 400 });
      }
    }

    const billing = editorBillingEvent(event);
    if (billing) {
      if (!editorSignature) return NextResponse.json({ error: 'Invalid editor webhook signature' }, { status: 400 });
      await updateEditorBilling(billing);
      return NextResponse.json({ received: true, action: 'editor_billing_updated' });
    }

    if (billing === null) return NextResponse.json({ received: true, action: 'ignored' });
    const result = await handleDodoWebhookEvent(event);

    return NextResponse.json({
      received: true,
      action: result.action,
      paymentId: result.paymentId,
      runId: result.runId,
    });
  } catch (err: any) {
    console.error('[Dodo Webhook Internal Error]:', err.message);
    return NextResponse.json({ error: 'Webhook processing error' }, { status: 500 });
  }
}
