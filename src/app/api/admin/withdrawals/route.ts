import { NextResponse } from "next/server";
import { isRecord, isUuid, requireAdmin, writeAdminAuditLog } from "@/app/api/admin/auth";
import type { WithdrawalStatus } from "@/types/database";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const transitions: Record<WithdrawalStatus, WithdrawalStatus[]> = {
  pending: ["approved", "rejected"],
  approved: ["paid", "rejected"],
  paid: [],
  rejected: [],
};

export async function GET(request: Request) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  try {
    const { data: withdrawals, error } = await auth.admin
      .from("withdrawals")
      .select("*")
      .order("created_at", { ascending: false });
    if (error) return NextResponse.json({ error: "Could not load withdrawal requests." }, { status: 500 });

    const rows = withdrawals ?? [];
    const partnerIds = [...new Set(rows.map((row) => row.partner_id))];
    const { data: profiles, error: profileError } = partnerIds.length
      ? await auth.admin
          .from("profiles")
          .select("id, email, business_name, role")
          .in("id", partnerIds)
      : { data: [], error: null };
    if (profileError) {
      return NextResponse.json({ error: "Could not load withdrawal account details." }, { status: 500 });
    }

    return NextResponse.json({
      withdrawals: rows.map((withdrawal) => ({
        ...withdrawal,
        partner: (profiles ?? []).find((profile) => profile.id === withdrawal.partner_id) ?? null,
      })),
    });
  } catch {
    return NextResponse.json({ error: "Could not load withdrawal requests." }, { status: 500 });
  }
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

  if (
    !isRecord(body) ||
    !isUuid(body.withdrawalId) ||
    !["approved", "paid", "rejected"].includes(String(body.status))
  ) {
    return NextResponse.json({ error: "A valid withdrawal and status are required." }, { status: 400 });
  }

  const status = body.status as WithdrawalStatus;
  const adminNote = typeof body.adminNote === "string" ? body.adminNote.trim() : "";
  const transferReference =
    typeof body.transferReference === "string" ? body.transferReference.trim() : "";

  try {
    const { data: withdrawal, error: loadError } = await auth.admin
      .from("withdrawals")
      .select("id, status")
      .eq("id", body.withdrawalId)
      .maybeSingle();
    if (loadError) {
      return NextResponse.json({ error: "Could not load the withdrawal request." }, { status: 500 });
    }
    if (!withdrawal) return NextResponse.json({ error: "Withdrawal request was not found." }, { status: 404 });

    if (!transitions[withdrawal.status].includes(status)) {
      return NextResponse.json(
        { error: `Cannot move a ${withdrawal.status} withdrawal to ${status}.` },
        { status: 409 },
      );
    }
    if (status === "rejected" && adminNote.length < 5) {
      return NextResponse.json({ error: "A rejection note of at least five characters is required." }, { status: 400 });
    }

    const update: {
      status: WithdrawalStatus;
      admin_note?: string | null;
      paystack_transfer_ref?: string | null;
    } = { status };
    if (adminNote) update.admin_note = adminNote;
    if (status === "paid") update.paystack_transfer_ref = transferReference || null;

    const { data, error } = await auth.admin
      .from("withdrawals")
      .update(update)
      .eq("id", withdrawal.id)
      .eq("status", withdrawal.status)
      .select("*")
      .maybeSingle();
    if (error) {
      return NextResponse.json({ error: "Withdrawal status update failed; wallet balances were not changed outside the database trigger." }, { status: 500 });
    }
    if (!data) {
      return NextResponse.json({ error: "Withdrawal status changed concurrently. Reload and try again." }, { status: 409 });
    }

    await writeAdminAuditLog(auth.admin, auth.userId, `withdrawal_${status}`, "withdrawal", data.id, {
      status: data.status,
      amount: data.amount,
      adminNote: adminNote || null,
      transferReference: status === "paid" ? transferReference || null : null,
    });

    return NextResponse.json({ withdrawal: data });
  } catch {
    return NextResponse.json({ error: "Could not update the withdrawal request." }, { status: 500 });
  }
}
