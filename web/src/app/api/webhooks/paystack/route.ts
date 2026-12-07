import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { requireWebhookSecrets } from "@/lib/server/payment-config";

// A Paystack event is a few kilobytes. Anything bigger is refused before any hashing (DEV-PAY-015).
const MAX_BODY_BYTES = 64 * 1024;

async function readBoundedBody(req: NextRequest): Promise<string | null> {
  const declared = Number(req.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) return null;
  const reader = req.body?.getReader();
  if (!reader) return "";
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_BODY_BYTES) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

export async function POST(req: NextRequest) {
  try {
    const signature = req.headers.get("x-paystack-signature");
    let secrets;
    try {
      secrets = requireWebhookSecrets();
    } catch {
      console.error("[Paystack Webhook] Required webhook secrets are not configured");
      return NextResponse.json(
        { error: "Webhook configuration error" },
        { status: 500 },
      );
    }
    const { paystackSecret: secret, internalSecret } = secrets;

    const rawBody = await readBoundedBody(req);
    if (rawBody === null) {
      return NextResponse.json({ error: "Payload too large" }, { status: 413 });
    }

    const hash = crypto
      .createHmac("sha512", secret)
      .update(rawBody)
      .digest("hex");

    const supplied = Buffer.from(signature || '');
    const expected = Buffer.from(hash);
    if (supplied.length !== expected.length || !crypto.timingSafeEqual(supplied, expected)) {
      console.error("[Paystack Webhook] Signature mismatch");
      return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
    }

    let event: { event?: string; data?: { reference?: string; id?: string | number } };
    try {
      event = JSON.parse(rawBody);
    } catch {
      return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
    }
    console.log(`[Paystack Webhook] Received event: ${event.event}`);

    const apiUrl = process.env.API_URL || process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";
    const internalHeaders = {
      "Content-Type": "application/json",
      "X-Kanvise-Internal-Secret": internalSecret,
    };

    // Store the verified event first. Payment-link references (KPL-) are then
    // confirmed by a durable job; Paystack gets its 200 as soon as the event is stored.
    const stored = await fetch(`${apiUrl}/internal/payments/events`, {
      method: "POST",
      headers: internalHeaders,
      signal: AbortSignal.timeout(20_000),
      body: rawBody,
    });
    if (!stored.ok) {
      const errText = await stored.text();
      console.error(`[Paystack Webhook] Could not store the event (${stored.status}):`, errText);
      // 500 makes Paystack retry the delivery later.
      return NextResponse.json({ error: "Backend could not store the event" }, { status: 500 });
    }
    const route = (await stored.json().catch(() => ({}))) as { route?: string };

    // Older course and programme checkouts (KAN- references) are still confirmed here.
    if (route.route !== "link" && event.event === "charge.success" && event.data) {
      const { reference, id: transactionId } = event.data;

      let confirmRes = await fetch(`${apiUrl}/internal/payments/confirm`, {
        method: "POST",
        headers: internalHeaders,
        signal: AbortSignal.timeout(20_000),
        body: JSON.stringify({
          paystack_reference: reference,
          paystack_transaction_id: transactionId ? String(transactionId) : null
        })
      });

      // A reference belongs to either an existing course/programme checkout or
      // a standalone mock order. Both paths re-verify server-side.
      if (confirmRes.status === 404) {
        confirmRes = await fetch(`${apiUrl}/internal/payments/mock-confirm`, {
          method: "POST",
          headers: internalHeaders,
          signal: AbortSignal.timeout(20_000),
          body: JSON.stringify({
            paystack_reference: reference,
            paystack_transaction_id: transactionId ? String(transactionId) : null
          })
        });
      }

      if (!confirmRes.ok) {
        const errText = await confirmRes.text();
        console.error(`[Paystack Webhook] Hono API confirmation failed (${confirmRes.status}):`, errText);
        // Return 500 to tell Paystack to retry this webhook delivery later
        return NextResponse.json({ error: "Backend confirmation failed", details: errText }, { status: 500 });
      }

      console.log(`[Paystack Webhook] Successfully confirmed payment for reference: ${reference}`);
    }

    return NextResponse.json({ received: true }, { status: 200 });
  } catch (error: unknown) {
    console.error("[Paystack Webhook] Fatal error processing event:", error);
    return NextResponse.json({ error: "Internal webhook processing error" }, { status: 500 });
  }
}
