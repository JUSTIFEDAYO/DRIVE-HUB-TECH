import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import {
  getPaystackWebhookSecret,
  isValidPaystackPayment,
  processPaystackWebhookOnce,
  verifyPaystackWebhookSignature,
} from "@/lib/paystack";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import type { Json } from "@/types/database";

export const runtime = "nodejs";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export async function POST(request: Request) {
  const rawBody = await request.text();
  const signature = request.headers.get("x-paystack-signature");
  const secret = getPaystackWebhookSecret();
  if (!secret || !verifyPaystackWebhookSignature(rawBody, signature, secret)) {
    return NextResponse.json({ error: "Invalid Paystack webhook signature." }, { status: 401 });
  }

  let payload: unknown;
  try {
    payload = JSON.parse(rawBody) as unknown;
  } catch {
    return NextResponse.json({ error: "Webhook body must be valid JSON." }, { status: 400 });
  }
  if (!isRecord(payload) || typeof payload.event !== "string" || !isRecord(payload.data)) {
    return NextResponse.json({ error: "Webhook event payload is invalid." }, { status: 400 });
  }

  const event = payload.event;
  const data = payload.data;
  const reference = typeof data.reference === "string" ? data.reference : "";
  const payloadId = typeof payload.id === "string" || typeof payload.id === "number"
    ? String(payload.id)
    : null;
  const eventId = payloadId
    ? `${event}:${payloadId}`
    : `${event}:${reference || createHash("sha256").update(rawBody).digest("hex")}`;

  try {
    const supabase = createSupabaseAdminClient();
    let amountKobo = 0;
    if (event === "charge.success") {
      amountKobo = typeof data.amount === "number" ? data.amount : Number.NaN;
      if (
        !isValidPaystackPayment(
          {
            status: typeof data.status === "string" ? data.status : undefined,
            currency: typeof data.currency === "string" ? data.currency : undefined,
            amount: amountKobo,
            reference,
          },
          amountKobo,
          reference,
        ) || !reference
      ) {
        return NextResponse.json({ error: "Paystack charge details are invalid." }, { status: 400 });
      }

      const { data: booking, error: bookingError } = await supabase
        .from("bookings")
        .select("id, total_kobo")
        .eq("paystack_reference", reference)
        .maybeSingle();
      if (bookingError) {
        return NextResponse.json({ error: "Could not load the payment booking." }, { status: 500 });
      }
      if (!booking || Number(booking.total_kobo) !== amountKobo) {
        return NextResponse.json({ error: "Paystack amount does not match the booking." }, { status: 400 });
      }
    }

    const result = await processPaystackWebhookOnce(() =>
      supabase.rpc("process_paystack_webhook", {
        p_event_id: eventId,
        p_event_type: event,
        p_payload: payload as Json,
        p_paystack_reference: reference,
        p_amount_kobo: amountKobo,
      }),
    );

    return NextResponse.json({ status: result });
  } catch {
    return NextResponse.json({ error: "Paystack webhook processing failed." }, { status: 500 });
  }
}
