import { NextResponse } from "next/server";
import { createSupabaseAdminClient, createSupabaseServerClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const authHeader = request.headers.get("authorization") ?? "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  if (!token) {
    return NextResponse.json({ error: "Authentication is required." }, { status: 401 });
  }

  const auth = createSupabaseServerClient();
  const {
    data: { user },
    error: authError,
  } = await auth.auth.getUser(token);
  if (authError || !user) {
    return NextResponse.json({ error: "Invalid or expired session." }, { status: 401 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const bookingId = typeof body.bookingId === "string" ? body.bookingId.trim() : "";
  const rating = Number(body.rating);
  const comment = typeof body.comment === "string" ? body.comment.trim() : "";
  if (!bookingId || !Number.isInteger(rating) || rating < 1 || rating > 5) {
    return NextResponse.json({ error: "A booking and rating from 1 to 5 are required." }, { status: 400 });
  }

  const admin = createSupabaseAdminClient();
  const { data: booking, error: bookingError } = await admin
    .from("bookings")
    .select("id, vehicle_id, customer_id, customer_email, status")
    .eq("id", bookingId)
    .maybeSingle();
  if (bookingError || !booking) {
    return NextResponse.json({ error: "Booking not found." }, { status: 404 });
  }

  const ownedByCustomer =
    booking.customer_id === user.id ||
    (typeof booking.customer_email === "string" &&
      booking.customer_email.toLowerCase() === (user.email ?? "").toLowerCase());
  if (!ownedByCustomer) {
    return NextResponse.json({ error: "You can only review your own trips." }, { status: 403 });
  }
  if (booking.status !== "completed") {
    return NextResponse.json({ error: "Reviews can only be submitted after the trip is completed." }, { status: 400 });
  }

  const { data: existing } = await admin
    .from("reviews")
    .select("id")
    .eq("booking_id", bookingId)
    .maybeSingle();
  if (existing) {
    return NextResponse.json({ error: "A review has already been submitted for this trip." }, { status: 409 });
  }

  const { data: review, error: insertError } = await admin
    .from("reviews")
    .insert({
      booking_id: bookingId,
      vehicle_id: booking.vehicle_id,
      customer_id: user.id,
      rating,
      comment: comment || null,
    })
    .select("*")
    .single();
  if (insertError || !review) {
    return NextResponse.json({ error: insertError?.message ?? "Could not submit review." }, { status: 400 });
  }

  return NextResponse.json({ review }, { status: 201 });
}
