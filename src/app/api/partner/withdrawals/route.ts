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

  const amount = Number(body.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    return NextResponse.json({ error: "Withdrawal amount must be greater than 0." }, { status: 400 });
  }

  const admin = createSupabaseAdminClient();
  const { data: wallet, error: walletError } = await admin
    .from("partner_wallets")
    .select("*")
    .eq("partner_id", userId)
    .maybeSingle();

  if (walletError || !wallet) {
    return NextResponse.json({ error: "Partner wallet not found." }, { status: 404 });
  }

  if (!wallet.bank_code || !wallet.account_number || !wallet.account_name) {
    return NextResponse.json(
      { error: "Please verify and save your bank account before requesting a withdrawal." },
      { status: 400 },
    );
  }

  if (amount > Number(wallet.available_balance)) {
    return NextResponse.json(
      { error: "Requested amount exceeds your available balance." },
      { status: 400 },
    );
  }

  const { data: withdrawal, error: insertError } = await admin
    .from("withdrawals")
    .insert({
      partner_id: userId,
      amount,
      status: "pending",
    })
    .select("*")
    .single();

  if (insertError || !withdrawal) {
    return NextResponse.json(
      { error: insertError?.message ?? "Failed to create withdrawal request." },
      { status: 400 },
    );
  }

  const { data: updatedWallet } = await admin
    .from("partner_wallets")
    .select("*")
    .eq("partner_id", userId)
    .single();

  return NextResponse.json({ withdrawal, wallet: updatedWallet ?? wallet }, { status: 201 });
}
