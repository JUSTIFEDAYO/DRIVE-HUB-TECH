import { NextResponse } from "next/server";
import { isRecord, isUuid, requireAdmin, writeAdminAuditLog } from "@/app/api/admin/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const { data: bookings, error } = await auth.admin
    .from("bookings")
    .select("id, booking_reference, customer_name, vehicle_id, total_kobo, end_date, created_at")
    .eq("status", "completed")
    .eq("deposit_status", "held")
    .order("end_date", { ascending: false })
    .limit(500);

  if (error) return NextResponse.json({ error: "Could not load completed booking deposits." }, { status: 500 });

  const rows = bookings ?? [];
  const bookingIds = rows.map((booking) => booking.id);
  const vehicleIds = [...new Set(rows.map((booking) => booking.vehicle_id))];
  const [disputesResult, vehiclesResult] = await Promise.all([
    bookingIds.length
      ? auth.admin.from("disputes").select("booking_id").in("booking_id", bookingIds).in("status", ["open", "under_review"])
      : Promise.resolve({ data: [], error: null }),
    vehicleIds.length
      ? auth.admin.from("vehicles").select("id, name, plate_number, caution_deposit").in("id", vehicleIds)
      : Promise.resolve({ data: [], error: null }),
  ]);

  if (disputesResult.error || vehiclesResult.error) {
    return NextResponse.json({ error: "Could not check deposit eligibility." }, { status: 500 });
  }

  const disputed = new Set((disputesResult.data ?? []).map((dispute) => dispute.booking_id));
  const vehicles = vehiclesResult.data ?? [];
  const deposits = rows
    .filter((booking) => !disputed.has(booking.id))
    .map((booking) => ({
      ...booking,
      vehicle: vehicles.find((vehicle) => vehicle.id === booking.vehicle_id) ?? null,
    }));

  return NextResponse.json({ deposits });
}

export async function PATCH(request: Request) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }

  if (!isRecord(body) || !isUuid(body.bookingId)) {
    return NextResponse.json({ error: "A valid booking is required." }, { status: 400 });
  }

  const { data: openDispute, error: disputeError } = await auth.admin
    .from("disputes")
    .select("id")
    .eq("booking_id", body.bookingId)
    .in("status", ["open", "under_review"])
    .limit(1)
    .maybeSingle();

  if (disputeError) return NextResponse.json({ error: "Could not check for open disputes." }, { status: 500 });
  if (openDispute) return NextResponse.json({ error: "Caution deposits cannot be released while a dispute is open." }, { status: 409 });

  const releasedAt = new Date().toISOString();
  const { data, error } = await auth.admin
    .from("bookings")
    .update({ deposit_status: "released", deposit_release_at: releasedAt })
    .eq("id", body.bookingId)
    .eq("status", "completed")
    .eq("deposit_status", "held")
    .select("id, booking_reference, deposit_status, deposit_release_at")
    .maybeSingle();

  if (error) return NextResponse.json({ error: "Could not release the caution deposit." }, { status: 500 });
  if (!data) return NextResponse.json({ error: "This booking is no longer eligible for deposit release." }, { status: 409 });

  await writeAdminAuditLog(auth.admin, auth.userId, "caution_deposit_released", "booking", data.id, {
    bookingReference: data.booking_reference,
    releasedAt: data.deposit_release_at,
  });

  return NextResponse.json({ booking: data });
}
