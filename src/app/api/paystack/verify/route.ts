import { NextResponse } from "next/server";
import { isValidPaystackPayment, verifyPaystackTransaction } from "@/lib/paystack";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }

  if (
    !isRecord(body) ||
    typeof body.bookingId !== "string" ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(body.bookingId) ||
    typeof body.reference !== "string" ||
    body.reference.length < 8 ||
    body.reference.length > 200
  ) {
    return NextResponse.json({ error: "Booking ID and Paystack reference are required." }, { status: 400 });
  }

  try {
    const supabase = createSupabaseAdminClient();
    const { data: booking, error: bookingError } = await supabase
      .from("bookings")
      .select("id, booking_reference, total_kobo, paystack_reference, status, payment_status")
      .eq("id", body.bookingId)
      .maybeSingle();

    if (bookingError) {
      return NextResponse.json({ error: "Could not load the booking." }, { status: 500 });
    }
    if (
      !booking ||
      (booking.paystack_reference !== body.reference &&
        booking.booking_reference !== body.reference)
    ) {
      return NextResponse.json({ error: "Booking or payment reference was not found." }, { status: 404 });
    }

    const verification = await verifyPaystackTransaction(body.reference);
    const transaction = verification.data;
    if (
      !verification.status ||
      !isValidPaystackPayment(transaction, Number(booking.total_kobo), body.reference)
    ) {
      return NextResponse.json(
        { error: "Paystack payment could not be verified against this booking." },
        { status: 400 },
      );
    }

    const { data: updatedBooking, error: updateError } = await supabase
      .from("bookings")
      .update({
        paystack_reference: body.reference,
        status: "confirmed",
        payment_status: "paid",
        paid_at: new Date().toISOString(),
      })
      .eq("id", booking.id)
      .in(
        "paystack_reference",
        [booking.paystack_reference, body.reference].filter(
          (reference): reference is string => reference !== null,
        ),
      )
      .in("status", ["pending", "confirmed"])
      .in("payment_status", ["unpaid", "paid"])
      .select("id, booking_reference, status, payment_status, total_kobo")
      .maybeSingle();

    if (updateError) {
      return NextResponse.json({ error: "Could not confirm the verified booking." }, { status: 500 });
    }
    if (!updatedBooking) {
      return NextResponse.json({ error: "This booking can no longer be confirmed." }, { status: 409 });
    }

    return NextResponse.json({
      bookingId: updatedBooking.id,
      bookingReference: updatedBooking.booking_reference,
      status: updatedBooking.status,
      paymentStatus: updatedBooking.payment_status,
      totalKobo: Number(updatedBooking.total_kobo),
    });
  } catch {
    return NextResponse.json({ error: "Paystack verification is temporarily unavailable." }, { status: 502 });
  }
}
