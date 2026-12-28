import { NextResponse } from "next/server";
import { getBookingFinancialAmounts, requireAdmin } from "@/app/api/admin/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PAGE_SIZE = 500;

async function loadBookingFinancialRows(admin: ReturnType<typeof createSupabaseAdminClient>) {
  const rows: Array<{
    id: string;
    booking_reference: string;
    customer_name: string;
    total_kobo: number;
    payment_status: string;
    status: string;
    commission_rate: number;
    commission_amount: number;
    partner_net_amount: number;
    created_at: string;
  }> = [];

  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await admin
      .from("bookings")
      .select("id, booking_reference, customer_name, total_kobo, payment_status, status, commission_rate, commission_amount, partner_net_amount, created_at")
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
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

  const queryErrors: string[] = [];
  function recordError(name: string, error: { message: string } | null | undefined) {
    if (!error) return;
    const detail = `${name}: ${error.message}`;
    queryErrors.push(detail);
    console.error(`[admin/overview] ${detail}`);
  }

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
      customerAccountCount,
      partnerAccountCount,
      totalVehicleCount,
      verifiedVehicleCount,
      rejectedVehicleCount,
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
      admin.from("profiles").select("id", { count: "exact", head: true }).eq("role", "user"),
      admin.from("profiles").select("id", { count: "exact", head: true }).eq("role", "partner"),
      admin.from("vehicles").select("id", { count: "exact", head: true }),
      admin.from("vehicles").select("id", { count: "exact", head: true }).eq("is_verified", true),
      admin.from("vehicles").select("id", { count: "exact", head: true }).not("rejection_reason", "is", null),
      admin
        .from("vehicles")
        .select("id, name, category, plate_number, daily_rate_kobo, is_verified, is_available, is_suspended, rejection_reason, partner_id, created_at")
        .order("created_at", { ascending: false })
        .limit(500),
    ]);

    recordError("profiles", profilesResult.error);
    recordError("fleet partners", partnersResult.error);
    recordError("customer KYC count", customerKycCount.error);
    recordError("vehicle verification count", vehicleQueueCount.error);
    recordError("dispute count", disputeCount.error);
    recordError("withdrawal count", withdrawalCount.error);
    recordError("completed booking count", completedCount.error);
    recordError("active vehicle count", activeVehicleCount.error);
    recordError("promo codes", promoCodesResult.error);
    recordError("booking financial rows", bookingRowsResult.error);
    recordError("partner wallet rows", walletRowsResult.error);
    recordError("customer account count", customerAccountCount.error);
    recordError("partner account count", partnerAccountCount.error);
    recordError("total vehicle count", totalVehicleCount.error);
    recordError("verified vehicle count", verifiedVehicleCount.error);
    recordError("rejected vehicle count", rejectedVehicleCount.error);
    recordError("vehicle inventory", allVehiclesResult.error);

    let inventoryRows = allVehiclesResult.data ?? [];
    if (allVehiclesResult.error?.message.toLowerCase().includes("is_suspended")) {
      const legacyInventory = await admin
        .from("vehicles")
        .select("id, name, category, plate_number, daily_rate_kobo, is_verified, is_available, rejection_reason, partner_id, created_at")
        .order("created_at", { ascending: false })
        .limit(500);
      recordError("vehicle inventory compatibility query", legacyInventory.error);
      if (!legacyInventory.error) {
        inventoryRows = (legacyInventory.data ?? []).map((vehicle) => ({
          ...vehicle,
          is_suspended: false,
        }));
      }
    }

    const profiles = profilesResult.data ?? [];
    const partnerRows = partnersResult.data ?? [];
    const unverifiedPartners = partnerRows.filter((partner) => !partner.is_verified);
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
    let partnerNetKobo = 0;
    let refundedBookingValueKobo = 0;
    const bookingStatusCounts = {
      pending: 0,
      confirmed: 0,
      inProgress: 0,
      completed: 0,
      cancelled: 0,
    };
    const currentMonth = new Date();
    currentMonth.setUTCDate(1);
    currentMonth.setUTCHours(0, 0, 0, 0);
    const monthlyFinancials = Array.from({ length: 6 }, (_, index) => {
      const monthDate = new Date(currentMonth);
      monthDate.setUTCMonth(monthDate.getUTCMonth() - (5 - index));
      return {
        month: `${monthDate.getUTCFullYear()}-${String(monthDate.getUTCMonth() + 1).padStart(2, "0")}`,
        paidGrossKobo: 0,
        platformCommission: 0,
      };
    });
    const monthlyByKey = new Map(monthlyFinancials.map((month) => [month.month, month]));
    for (const booking of bookingRowsResult.rows ?? []) {
      if (booking.status === "pending") bookingStatusCounts.pending += 1;
      else if (booking.status === "confirmed") bookingStatusCounts.confirmed += 1;
      else if (booking.status === "in_progress") bookingStatusCounts.inProgress += 1;
      else if (booking.status === "completed") bookingStatusCounts.completed += 1;
      else if (booking.status === "cancelled") bookingStatusCounts.cancelled += 1;

      if (booking.payment_status === "refunded") {
        refundedBookingValueKobo += Number(booking.total_kobo);
      }
      if (booking.payment_status !== "paid") continue;
      try {
        grossBookingValueKobo += Number(booking.total_kobo);
        const amounts = getBookingFinancialAmounts({
          totalKobo: Number(booking.total_kobo),
          commissionRate: Number(booking.commission_rate),
          commissionAmount: Number(booking.commission_amount),
          partnerNetAmount: Number(booking.partner_net_amount),
        });
        commissionEarnedCents += Math.round(amounts.commissionAmount * 100);
        partnerNetKobo += Math.round(amounts.partnerNetAmount * 100);
        const month = monthlyByKey.get(booking.created_at.slice(0, 7));
        if (month) {
          month.paidGrossKobo += Number(booking.total_kobo);
          month.platformCommission += amounts.commissionAmount;
        }
      } catch (error) {
        recordError("booking financial calculation", {
          message: error instanceof Error ? error.message : String(error),
        });
      }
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
      financialSummary: {
        paidGrossBookingValueKobo: grossBookingValueKobo,
        platformCommissionEarned: commissionEarnedCents / 100,
        partnerNetAmount: partnerNetKobo / 100,
        pendingPartnerPayouts: pendingPayoutCents / 100,
        refundedBookingValueKobo,
      },
      bookingStatusCounts,
      monthlyFinancials,
      recentBookings: [...(bookingRowsResult.rows ?? [])]
        .sort((left, right) => right.created_at.localeCompare(left.created_at))
        .slice(0, 50)
        .map((booking) => ({
          id: booking.id,
          bookingReference: booking.booking_reference,
          customerName: booking.customer_name,
          totalKobo: Number(booking.total_kobo),
          status: booking.status,
          paymentStatus: booking.payment_status,
          createdAt: booking.created_at,
        })),
      pendingCounts: {
        partners: relevantProfiles.length + unlinkedApplications.length,
        customerKyc: customerKycCount.count ?? 0,
        vehicles: vehicleQueueCount.count ?? 0,
        disputes: disputeCount.count ?? 0,
        withdrawals: withdrawalCount.count ?? 0,
      },
      accountCounts: {
        customers: customerAccountCount.count ?? 0,
        partners: partnerAccountCount.count ?? 0,
      },
      vehicleCounts: {
        total: totalVehicleCount.count ?? 0,
        verified: verifiedVehicleCount.count ?? 0,
        pending: vehicleQueueCount.count ?? 0,
        rejected: rejectedVehicleCount.count ?? 0,
      },
      totalVehicles: totalVehicleCount.count ?? 0,
      vehicles: inventoryRows.map((vehicle) => {
        const partner = partnerRows.find((p) => p.id === vehicle.partner_id) ?? null;
        return {
          ...vehicle,
          partner: partner
            ? { id: partner.id, company_name: partner.company_name, email: partner.email }
            : null,
        };
      }),
      promoCodes: promoCodesResult.data ?? [],
      partialErrors: queryErrors,
    });
  } catch (error) {
    console.error("[admin/overview] Unexpected aggregation failure:", error);
    return NextResponse.json({
      metrics: {
        grossBookingValueKobo: 0,
        platformCommissionEarned: 0,
        pendingPartnerPayouts: 0,
        completedBookings: 0,
        activeVehicles: 0,
      },
      financialSummary: {
        paidGrossBookingValueKobo: 0,
        platformCommissionEarned: 0,
        partnerNetAmount: 0,
        pendingPartnerPayouts: 0,
        refundedBookingValueKobo: 0,
      },
      bookingStatusCounts: { pending: 0, confirmed: 0, inProgress: 0, completed: 0, cancelled: 0 },
      monthlyFinancials: [],
      recentBookings: [],
      pendingCounts: { partners: 0, customerKyc: 0, vehicles: 0, disputes: 0, withdrawals: 0 },
      accountCounts: { customers: 0, partners: 0 },
      vehicleCounts: { total: 0, verified: 0, pending: 0, rejected: 0 },
      totalVehicles: 0,
      vehicles: [],
      promoCodes: [],
      partialErrors: [error instanceof Error ? error.message : String(error)],
    });
  }
}
