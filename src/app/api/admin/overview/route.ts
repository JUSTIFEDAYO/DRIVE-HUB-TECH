import { NextResponse } from "next/server";
import { getBookingFinancialAmounts, requireAdmin } from "@/app/api/admin/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PAGE_SIZE = 500;

async function loadBookingFinancialRows(admin: ReturnType<typeof createSupabaseAdminClient>) {
  const rows: Array<{
    total_kobo: number;
    payment_status: string;
    commission_rate: number;
    commission_amount: number;
    partner_net_amount: number;
  }> = [];

  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await admin
      .from("bookings")
      .select("total_kobo, payment_status, commission_rate, commission_amount, partner_net_amount")
      .range(from, from + PAGE_SIZE - 1);
    if (error) return { rows: null, error };
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE_SIZE) return { rows, error: null };
  }
}

async function loadWalletRows(admin: ReturnType<typeof createSupabaseAdminClient>) {
  const rows: Array<{ pending_balance: number }> = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await admin
      .from("partner_wallets")
      .select("pending_balance")
      .range(from, from + PAGE_SIZE - 1);
    if (error) return { rows: null, error };
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE_SIZE) return { rows, error: null };
  }
}

export async function GET(request: Request) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  try {
    const admin = auth.admin;
    const [
      profilesResult,
      partnersResult,
      customerKycCount,
      vehicleQueueCount,
      disputeCount,
      withdrawalCount,
      completedCount,
      activeVehicleCount,
      promoCodesResult,
      bookingRowsResult,
      walletRowsResult,
      allVehiclesResult,
    ] = await Promise.all([
      admin.from("profiles").select("id, email, role, verification_status, business_name").limit(5000),
      admin.from("fleet_partners").select("id, profile_id, company_name, email, is_verified").limit(5000),
      admin
        .from("profiles")
        .select("id", { count: "exact", head: true })
        .eq("role", "user")
        .eq("verification_status", "pending")
        .not("kyc_doc_url", "is", null),
      admin.from("vehicles").select("id", { count: "exact", head: true }).eq("is_verified", false),
      admin.from("disputes").select("id", { count: "exact", head: true }).in("status", ["open", "under_review"]),
      admin.from("withdrawals").select("id", { count: "exact", head: true }).in("status", ["pending", "approved"]),
      admin.from("bookings").select("id", { count: "exact", head: true }).eq("status", "completed"),
      admin
        .from("vehicles")
        .select("id", { count: "exact", head: true })
        .eq("is_verified", true)
        .eq("is_available", true),
      admin.from("promo_codes").select("*").order("created_at", { ascending: false }).limit(500),
      loadBookingFinancialRows(admin),
      loadWalletRows(admin),
      admin
        .from("vehicles")
        .select("id, name, category, plate_number, daily_rate_kobo, is_verified, is_available, rejection_reason, partner_id, created_at")
        .order("created_at", { ascending: false })
        .limit(500),
    ]);

    if (
      profilesResult.error || partnersResult.error || customerKycCount.error || vehicleQueueCount.error ||
      disputeCount.error || withdrawalCount.error || completedCount.error || activeVehicleCount.error ||
      promoCodesResult.error || bookingRowsResult.error || walletRowsResult.error
    ) {
      console.error("[admin/overview] Query errors:", { profiles: profilesResult.error, partners: partnersResult.error, customerKyc: customerKycCount.error, vehicleQueue: vehicleQueueCount.error, disputes: disputeCount.error, withdrawals: withdrawalCount.error, completed: completedCount.error, activeVehicles: activeVehicleCount.error, promoCodes: promoCodesResult.error, bookings: bookingRowsResult.error, wallets: walletRowsResult.error, allVehicles: allVehiclesResult.error });
      return NextResponse.json({ error: "Could not load admin overview data." }, { status: 500 });
    }

    const profiles = profilesResult.data ?? [];
    const unverifiedPartners = (partnersResult.data ?? []).filter((partner) => !partner.is_verified);
    const relevantProfiles = profiles.filter((profile) => {
      const hasFleetApplication = unverifiedPartners.some(
        (partner) => partner.profile_id === profile.id ||
          (profile.email && partner.email.toLowerCase() === profile.email.toLowerCase()),
      );
      const hasPartnerProfile = profile.verification_status !== "verified" && Boolean(profile.business_name?.trim());
      return profile.role !== "admin" && (hasFleetApplication || hasPartnerProfile);
    });
    const unlinkedApplications = unverifiedPartners.filter(
      (partner) => !profiles.some(
        (profile) => profile.id === partner.profile_id ||
          (profile.email && partner.email.toLowerCase() === profile.email.toLowerCase()),
      ),
    );

    let grossBookingValueKobo = 0;
    let commissionEarnedCents = 0;
    for (const booking of bookingRowsResult.rows ?? []) {
      if (booking.payment_status !== "paid") continue;
      grossBookingValueKobo += Number(booking.total_kobo);
      const amounts = getBookingFinancialAmounts({
        totalKobo: Number(booking.total_kobo),
        commissionRate: Number(booking.commission_rate),
        commissionAmount: Number(booking.commission_amount),
        partnerNetAmount: Number(booking.partner_net_amount),
      });
      commissionEarnedCents += Math.round(amounts.commissionAmount * 100);
    }

    const pendingPayoutCents = (walletRowsResult.rows ?? []).reduce(
      (total, wallet) => total + Math.round(Number(wallet.pending_balance) * 100),
      0,
    );

    return NextResponse.json({
      metrics: {
        grossBookingValueKobo,
        platformCommissionEarned: commissionEarnedCents / 100,
        pendingPartnerPayouts: pendingPayoutCents / 100,
        completedBookings: completedCount.count ?? 0,
        activeVehicles: activeVehicleCount.count ?? 0,
      },
      pendingCounts: {
        partners: relevantProfiles.length + unlinkedApplications.length,
        customerKyc: customerKycCount.count ?? 0,
        vehicles: vehicleQueueCount.count ?? 0,
        disputes: disputeCount.count ?? 0,
        withdrawals: withdrawalCount.count ?? 0,
      },
      accountCounts: {
        users: profiles.filter((p) => p.role === "user").length,
        partners: profiles.filter((p) => p.role === "partner").length,
      },
      totalVehicles: (allVehiclesResult.data ?? []).length,
      vehicles: (allVehiclesResult.data ?? []).map((vehicle) => {
        const partner = (partnersResult.data ?? []).find((p) => p.id === vehicle.partner_id) ?? null;
        return {
          ...vehicle,
          partner: partner
            ? { id: partner.id, company_name: partner.company_name, email: partner.email }
            : null,
        };
      }),
      promoCodes: promoCodesResult.data ?? [],
    });
  } catch {
    return NextResponse.json({ error: "Could not load admin overview data." }, { status: 500 });
  }
}
