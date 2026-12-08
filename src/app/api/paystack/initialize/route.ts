import { NextResponse } from "next/server";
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
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(body.bookingId)
  ) {
    return NextResponse.json({ error: "A valid booking ID is required." }, { status: 400 });
  }

  const secret = process.env.PAYSTACK_SECRET_KEY;
  const appUrl = process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/+$/, "");
  if (!secret || !appUrl) {
    return NextResponse.json(
      { error: "Paystack or application URL configuration is missing." },
      { status: 500 },
    );
  }

  try {
    const supabase = createSupabaseAdminClient();
    const { data: booking, error: bookingError } = await supabase
      .from("bookings")
      .select("id, booking_reference, customer_email, total_kobo, paystack_reference, status, payment_status")
      .eq("id", body.bookingId)
      .maybeSingle();

    if (bookingError) {
      return NextResponse.json({ error: "Could not load the booking." }, { status: 500 });
    }
    if (!booking) {
      return NextResponse.json({ error: "Booking was not found." }, { status: 404 });
    }
    if (booking.status !== "pending" || booking.payment_status !== "unpaid") {
      return NextResponse.json({ error: "This booking is not available for payment." }, { status: 409 });
    }

    const amount = Number(booking.total_kobo);
    if (!Number.isSafeInteger(amount) || amount <= 0) {
      return NextResponse.json({ error: "The booking amount is invalid." }, { status: 500 });
    }

    const response = await fetch("https://api.paystack.co/transaction/initialize", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${secret}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        email: booking.customer_email,
        amount,
        currency: "NGN",
        reference: booking.booking_reference,
        callback_url: `${appUrl}/bookings/${booking.id}?reference=${encodeURIComponent(booking.booking_reference)}`,
      }),
      cache: "no-store",
    });

    const paystackData: unknown = await response.json();
    const paystackMessage =
      isRecord(paystackData) && typeof paystackData.message === "string"
        ? paystackData.message
        : "Paystack initialization failed";
    if (!response.ok) {
      return NextResponse.json({ error: paystackMessage }, { status: 400 });
    }
    if (
      !isRecord(paystackData) ||
      paystackData.status !== true ||
      !isRecord(paystackData.data) ||
      typeof paystackData.data.authorization_url !== "string" ||
      typeof paystackData.data.reference !== "string"
    ) {
      return NextResponse.json({ error: paystackMessage }, { status: 400 });
    }

    const authorizationUrl = paystackData.data.authorization_url;
    const reference = paystackData.data.reference;
    if (booking.paystack_reference !== reference) {
      const { data: updatedBooking, error: updateError } = await supabase
        .from("bookings")
        .update({ paystack_reference: reference })
        .eq("id", booking.id)
        .eq("status", "pending")
        .eq("payment_status", "unpaid")
        .select("id")
        .maybeSingle();

      if (updateError) {
        return NextResponse.json({ error: "Could not save the Paystack reference." }, { status: 500 });
      }
      if (!updatedBooking) {
        return NextResponse.json({ error: "This booking is no longer available for payment." }, { status: 409 });
      }
    }

    return NextResponse.json({
      authorization_url: authorizationUrl,
      reference,
    });
  } catch {
    return NextResponse.json({ error: "Paystack initialization is temporarily unavailable." }, { status: 502 });
  }
}
