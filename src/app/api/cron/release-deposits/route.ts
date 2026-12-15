import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const cronSecret = process.env.CRON_SECRET?.trim();
  if (cronSecret) {
    const authHeader = request.headers.get("authorization") ?? "";
    if (authHeader !== `Bearer ${cronSecret}`) {
      return NextResponse.json({ error: "Unauthorized cron request." }, { status: 401 });
    }
  }

  const admin = createSupabaseAdminClient();
  const cutoffIso = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

  const { data: candidates, error: fetchError } = await admin
    .from("bookings")
    .select("id, booking_reference, completed_at, end_date")
    .eq("status", "completed")
    .eq("deposit_status", "held")
    .or(`completed_at.lte.${cutoffIso},and(completed_at.is.null,end_date.lte.${cutoffIso.slice(0, 10)})`);

  if (fetchError) {
    return NextResponse.json({ error: fetchError.message }, { status: 500 });
  }

  if (!candidates || candidates.length === 0) {
    return NextResponse.json({ releasedCount: 0, releasedBookingIds: [] });
  }

  const candidateIds = candidates.map((b) => b.id);
  const { data: openDisputes, error: disputeError } = await admin
    .from("disputes")
    .select("booking_id")
    .in("booking_id", candidateIds)
    .in("status", ["open", "under_review"]);

  if (disputeError) {
    return NextResponse.json({ error: disputeError.message }, { status: 500 });
  }

  const disputedBookingIds = new Set((openDisputes ?? []).map((d) => d.booking_id));
  const eligibleIds = candidateIds.filter((id) => !disputedBookingIds.has(id));

  if (eligibleIds.length === 0) {
    return NextResponse.json({ releasedCount: 0, releasedBookingIds: [] });
  }

  const nowIso = new Date().toISOString();
  const { error: updateError } = await admin
    .from("bookings")
    .update({
      deposit_status: "released",
      deposit_release_at: nowIso,
    })
    .in("id", eligibleIds);

  if (updateError) {
    return NextResponse.json({ error: updateError.message }, { status: 500 });
  }

  return NextResponse.json({
    releasedCount: eligibleIds.length,
    releasedBookingIds: eligibleIds,
  });
}
