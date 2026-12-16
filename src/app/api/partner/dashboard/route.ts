import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { requirePartnerAuth } from "@/app/api/partner/auth-helper";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const auth = await requirePartnerAuth(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { userId, profile } = auth.partner;
  const admin = createSupabaseAdminClient();

  try {
    const [
      { data: fleetPartner },
      { data: wallet },
      { data: withdrawals },
    ] = await Promise.all([
      admin
        .from("fleet_partners")
        .select("*")
        .eq("profile_id", userId)
        .maybeSingle(),
      admin
        .from("partner_wallets")
        .select("*")
        .eq("partner_id", userId)
        .maybeSingle(),
      admin
        .from("withdrawals")
        .select("*")
        .eq("partner_id", userId)
        .order("created_at", { ascending: false })
        .limit(100),
    ]);

    const vehiclesResult = fleetPartner
      ? await admin
          .from("vehicles")
          .select("*")
          .eq("partner_id", fleetPartner.id)
          .order("created_at", { ascending: false })
          .limit(100)
      : { data: [], error: null };

    const vehicleIds = (vehiclesResult.data ?? []).map((v) => v.id);
    const { data: blackoutDates } =
      vehicleIds.length > 0
        ? await admin
            .from("vehicle_blackout_dates")
            .select("*")
            .in("vehicle_id", vehicleIds)
            .order("start_date", { ascending: true })
        : { data: [] };
    let bookingIdsForPartner: string[] = [];
    if (vehicleIds.length > 0) {
      const { data: partnerBookings } = await admin
        .from("bookings")
        .select("id")
        .in("vehicle_id", vehicleIds);
      bookingIdsForPartner = (partnerBookings ?? []).map((b) => b.id);
    }

    let disputesQuery = admin
      .from("disputes")
      .select("*")
      .order("created_at", { ascending: false });

    if (bookingIdsForPartner.length > 0) {
      disputesQuery = disputesQuery.or(
        `against_user_id.eq.${userId},booking_id.in.(${bookingIdsForPartner.join(",")})`,
      );
    } else {
      disputesQuery = disputesQuery.eq("against_user_id", userId);
    }

    const { data: disputes } = await disputesQuery;
    const disputeIds = (disputes ?? []).map((d) => d.id);

    const { data: disputeMessages } =
      disputeIds.length > 0
        ? await admin
            .from("dispute_messages")
            .select("*")
            .in("dispute_id", disputeIds)
            .order("created_at", { ascending: true })
        : { data: [] };

    return NextResponse.json({
      profile,
      fleetPartner: fleetPartner ?? null,
      vehicles: vehiclesResult.data ?? [],
      blackoutDates: blackoutDates ?? [],
      wallet: wallet ?? {
        partner_id: userId,
        available_balance: 0,
        pending_balance: 0,
        bank_code: null,
        account_number: null,
        account_name: null,
        recipient_code: null,
        updated_at: new Date().toISOString(),
      },
      withdrawals: withdrawals ?? [],
      disputes: disputes ?? [],
      disputeMessages: disputeMessages ?? [],
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to load partner dashboard.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  const auth = await requirePartnerAuth(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { userId, email, profile } = auth.partner;
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const admin = createSupabaseAdminClient();

  if (body.action === "submit_kyc") {
    const businessName = typeof body.businessName === "string" ? body.businessName.trim() : "";
    const kycDocUrl = typeof body.kycDocUrl === "string" ? body.kycDocUrl.trim() : "";
    const city = body.city === "Ondo City" ? "Ondo City" : "Akure";
    const phone = typeof body.phone === "string" && body.phone.trim() ? body.phone.trim() : "N/A";
    const contactName =
      typeof body.contactName === "string" && body.contactName.trim()
        ? body.contactName.trim()
        : businessName;

    if (!businessName || !kycDocUrl) {
      return NextResponse.json(
        { error: "Business name and KYC document upload are required." },
        { status: 400 },
      );
    }

    const { data: updatedProfile, error: profileError } = await admin
      .from("profiles")
      .update({
        business_name: businessName,
        kyc_doc_url: kycDocUrl,
        verification_status: "pending",
        rejection_reason: null,
      })
      .eq("id", userId)
      .select("*")
      .single();

    if (profileError) {
      return NextResponse.json({ error: profileError.message }, { status: 500 });
    }

    const { data: existingFleetPartner } = await admin
      .from("fleet_partners")
      .select("*")
      .eq("profile_id", userId)
      .maybeSingle();

    let fleetPartner = existingFleetPartner;
    if (!fleetPartner) {
      const { data: createdPartner, error: partnerError } = await admin
        .from("fleet_partners")
        .insert({
          profile_id: userId,
          company_name: businessName,
          contact_name: contactName,
          phone,
          email: email || `${userId}@partner.drivehub.ng`,
          city,
          is_verified: false,
        })
        .select("*")
        .single();

      if (partnerError) {
        return NextResponse.json({ error: partnerError.message }, { status: 500 });
      }
      fleetPartner = createdPartner;
    } else {
      const { data: updatedPartner } = await admin
        .from("fleet_partners")
        .update({
          company_name: businessName,
          city,
        })
        .eq("id", fleetPartner.id)
        .select("*")
        .single();
      if (updatedPartner) fleetPartner = updatedPartner;
    }

    return NextResponse.json({ profile: updatedProfile, fleetPartner });
  }

  if (body.action === "save_bank") {
    const bankCode = typeof body.bankCode === "string" ? body.bankCode.trim() : "";
    const accountNumber = typeof body.accountNumber === "string" ? body.accountNumber.trim() : "";
    const accountName = typeof body.accountName === "string" ? body.accountName.trim() : "";

    if (!bankCode || !/^\d{10}$/.test(accountNumber) || !accountName) {
      return NextResponse.json(
        { error: "Verified bank code, 10-digit account number, and account name are required." },
        { status: 400 },
      );
    }

    const { data: wallet, error: walletError } = await admin
      .from("partner_wallets")
      .upsert(
        {
          partner_id: userId,
          bank_code: bankCode,
          account_number: accountNumber,
          account_name: accountName,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "partner_id" },
      )
      .select("*")
      .single();

    if (walletError) {
      return NextResponse.json({ error: walletError.message }, { status: 500 });
    }

    return NextResponse.json({ wallet });
  }

  return NextResponse.json({ error: `Unsupported action. Profile role: ${profile.role}` }, { status: 400 });
}
