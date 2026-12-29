import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { requirePartnerAuth } from "@/app/api/partner/auth-helper";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const auth = await requirePartnerAuth(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { userId } = auth.partner;
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const disputeId = typeof body.disputeId === "string" ? body.disputeId.trim() : "";
  const message = typeof body.message === "string" ? body.message.trim() : "";
  const evidenceUrl =
    typeof body.evidenceUrl === "string" && body.evidenceUrl.trim() ? body.evidenceUrl.trim() : null;

  if (!disputeId || !message) {
    return NextResponse.json({ error: "disputeId and message are required." }, { status: 400 });
  }

  const admin = createSupabaseAdminClient();
  const { data: dispute, error: disputeError } = await admin
    .from("disputes")
    .select("id, against_user_id")
    .eq("id", disputeId)
    .maybeSingle();

  if (disputeError || !dispute) {
    return NextResponse.json({ error: "Dispute not found." }, { status: 404 });
  }

  const { data: insertedMessage, error: insertError } = await admin
    .from("dispute_messages")
    .insert({
      dispute_id: disputeId,
      sender_id: userId,
      sender_role: "partner",
      message,
      evidence_url: evidenceUrl,
    })
    .select("*")
    .single();

  if (insertError || !insertedMessage) {
    return NextResponse.json(
      { error: insertError?.message ?? "Failed to post dispute reply." },
      { status: 400 },
    );
  }

  return NextResponse.json({ disputeMessage: insertedMessage }, { status: 201 });
}
