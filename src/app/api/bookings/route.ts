import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { calculatePricing } from "@/lib/pricing";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import type { AddonCode, CityZone, ServiceTierType } from "@/types/pricing";
import type { PromoCodeRow } from "@/types/database";

export const runtime = "nodejs";

const SERVICE_TIERS: readonly ServiceTierType[] = ["chauffeur", "self_drive", "escort_convoy"];
const CITY_ZONES: readonly CityZone[] = [
  "akure_alagbaka",
  "akure_ijapo",
  "akure_oba_adesida",
  "akure_airport",
  "ondo_city_yaba",
  "ondo_city_oka",
  "ondo_city_unimed",
];
const ADDONS: readonly AddonCode[] = [
  "airport_meet_greet",
  "airport_pickup_dropoff",
  "interstate_travel",
  "extra_security_detail",
  "child_seat",
  "fuel_full_tank",
];
const PENDING_HOLD_MS = 30 * 60 * 1000;

type BookingRequest = {
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  serviceTier: ServiceTierType;
  vehicleId: string;
  pickupZone: CityZone;
  dropoffZone: CityZone;
  startDate: string;
  endDate: string;
  addons: AddonCode[];
  promoCode: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isShortText(value: unknown, maximumLength: number): value is string {
  return typeof value === "string" && value.trim().length > 0 && value.trim().length <= maximumLength;
}

function parseBookingRequest(value: unknown): BookingRequest | null {
  if (!isRecord(value)) return null;
  if (
    !isShortText(value.customerName, 120) ||
    !isShortText(value.customerEmail, 254) ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.customerEmail.trim()) ||
    !isShortText(value.customerPhone, 40) ||
    typeof value.serviceTier !== "string" ||
    !SERVICE_TIERS.includes(value.serviceTier as ServiceTierType) ||
    typeof value.vehicleId !== "string" ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value.vehicleId) ||
    typeof value.pickupZone !== "string" ||
    !CITY_ZONES.includes(value.pickupZone as CityZone) ||
    typeof value.dropoffZone !== "string" ||
    !CITY_ZONES.includes(value.dropoffZone as CityZone) ||
    typeof value.startDate !== "string" ||
    typeof value.endDate !== "string" ||
    !Array.isArray(value.addons) ||
    value.addons.some((addon) => typeof addon !== "string" || !ADDONS.includes(addon as AddonCode)) ||
    (value.promoCode !== undefined && typeof value.promoCode !== "string")
  ) {
    return null;
  }

  return {
    customerName: value.customerName.trim(),
    customerEmail: value.customerEmail.trim().toLowerCase(),
    customerPhone: value.customerPhone.trim(),
    serviceTier: value.serviceTier as ServiceTierType,
    vehicleId: value.vehicleId,
    pickupZone: value.pickupZone as CityZone,
    dropoffZone: value.dropoffZone as CityZone,
    startDate: value.startDate,
    endDate: value.endDate,
    addons: value.addons as AddonCode[],
    promoCode: typeof value.promoCode === "string" ? value.promoCode.trim().toUpperCase() : "",
  };
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }

  const input = parseBookingRequest(body);
  if (!input) {
    return NextResponse.json({ error: "Booking details are invalid or incomplete." }, { status: 400 });
  }

  let pricing;
  let validatedPromo: PromoCodeRow | null = null;
  try {
    const supabase = createSupabaseAdminClient();
    const { data: vehicle, error: vehicleError } = await supabase
      .from("vehicles")
      .select(
        "id, partner_id, name, allowed_tiers, daily_rate_kobo, is_verified, is_available, caution_deposit, chauffeur_available, chauffeur_daily_fee, chauffeur_daily_rate",
      )
      .eq("id", input.vehicleId)
      .maybeSingle();

    if (vehicleError) {
      return NextResponse.json({ error: "Could not load the selected vehicle." }, { status: 500 });
    }
    if (!vehicle || !vehicle.is_verified || !vehicle.is_available || !vehicle.allowed_tiers.includes(input.serviceTier)) {
      return NextResponse.json({ error: "The selected vehicle is not available for this service." }, { status: 400 });
    }
    if (input.serviceTier === "chauffeur" && !vehicle.chauffeur_available) {
      return NextResponse.json({ error: "Chauffeur-driven service is unavailable for this vehicle." }, { status: 400 });
    }

    const [overlappingBookings, blackoutDates] = await Promise.all([
      supabase
        .from("bookings")
        .select("id, status, payment_status, created_at")
        .eq("vehicle_id", input.vehicleId)
        .in("status", ["confirmed", "in_progress", "pending"])
        .lte("start_date", input.endDate)
        .gte("end_date", input.startDate),
      supabase
        .from("vehicle_blackout_dates")
        .select("id")
        .eq("vehicle_id", input.vehicleId)
        .lte("start_date", input.endDate)
        .gte("end_date", input.startDate),
    ]);
    const availabilityError = overlappingBookings.error ?? blackoutDates.error;
    if (availabilityError) {
      console.error("[bookings] Availability query failed:", {
        bookings: overlappingBookings.error,
        blackoutDates: blackoutDates.error,
      });
      return NextResponse.json({
        error: `Could not verify vehicle availability: ${availabilityError.message}`,
        code: availabilityError.code,
      }, { status: 500 });
    }
    const pendingCutoff = Date.now() - PENDING_HOLD_MS;
    const blockingBooking = (overlappingBookings.data ?? []).find((booking) =>
      booking.status === "confirmed" || booking.status === "in_progress" ||
      (booking.status === "pending" && (
        booking.payment_status === "paid" ||
        (booking.payment_status === "unpaid" && Date.parse(booking.created_at) >= pendingCutoff)
      )),
    );
    if (blockingBooking) {
      return NextResponse.json({ error: "The selected vehicle already has an active booking that overlaps those dates." }, { status: 409 });
    }
    if ((blackoutDates.data?.length ?? 0) > 0) {
      return NextResponse.json({ error: "The selected vehicle is blocked out for part of those dates." }, { status: 409 });
    }

    const { data: partner, error: partnerError } = await supabase
      .from("fleet_partners")
      .select("id, is_verified")
      .eq("id", vehicle.partner_id)
      .maybeSingle();
    if (partnerError) {
      return NextResponse.json({ error: "Could not verify the selected vehicle partner." }, { status: 500 });
    }
    if (!partner?.is_verified) {
      return NextResponse.json({ error: "The selected vehicle is not available for booking." }, { status: 400 });
    }

    const dailyRateKobo = Number(vehicle.daily_rate_kobo);
    if (!Number.isSafeInteger(dailyRateKobo) || dailyRateKobo <= 0) {
      return NextResponse.json({ error: "The selected vehicle has an invalid rate." }, { status: 500 });
    }

    const chauffeurFeeKobo = input.serviceTier === "chauffeur"
      ? Math.round(
          Number(vehicle.chauffeur_daily_fee ?? vehicle.chauffeur_daily_rate ?? 0) * 100,
        )
      : 0;

    pricing = calculatePricing({
      serviceTier: input.serviceTier,
      vehicleDailyRateKobo: dailyRateKobo,
      startDate: input.startDate,
      endDate: input.endDate,
      pickupZone: input.pickupZone,
      dropoffZone: input.dropoffZone,
      addons: input.addons,
      chauffeurDailyFeeKobo: chauffeurFeeKobo,
      cautionDepositKobo: Math.round(Number(vehicle.caution_deposit ?? 0) * 100),
    });

    if (input.promoCode) {
      const { data: promos, error: promoError } = await supabase
        .from("promo_codes")
        .select("*")
        .limit(5000);

      if (promoError) {
        console.error("[bookings] Promo validation query failed:", promoError);
        return NextResponse.json({ error: "Could not validate this promo code." }, { status: 500 });
      }

      const normalizedCode = input.promoCode.trim().toUpperCase();
      const promo = (promos ?? []).find((item) => item.code.trim().toUpperCase() === normalizedCode);
      if (!promo || !promo.is_active) {
        return NextResponse.json({ error: "This promo code is invalid or inactive." }, { status: 400 });
      }
      if (promo.expires_at && (!Number.isFinite(Date.parse(promo.expires_at)) || Date.parse(promo.expires_at) <= Date.now())) {
        return NextResponse.json({ error: "This promo code has expired." }, { status: 400 });
      }
      if (promo.max_uses !== null && Number(promo.used_count) >= Number(promo.max_uses)) {
        return NextResponse.json({ error: "This promo code has reached its usage limit." }, { status: 400 });
      }
      validatedPromo = promo;

      const subtotalBeforeDiscount = pricing.totalKobo;
      let promoDiscountKobo =
        promo.discount_type === "percentage"
          ? Math.floor(subtotalBeforeDiscount * (Number(promo.discount_value) / 100))
          : Math.round(Number(promo.discount_value) * 100);
      promoDiscountKobo = Math.min(promoDiscountKobo, subtotalBeforeDiscount);

      pricing = calculatePricing({
        serviceTier: input.serviceTier,
        vehicleDailyRateKobo: dailyRateKobo,
        startDate: input.startDate,
        endDate: input.endDate,
        pickupZone: input.pickupZone,
        dropoffZone: input.dropoffZone,
        addons: input.addons,
        chauffeurDailyFeeKobo: chauffeurFeeKobo,
        promoDiscountKobo,
        cautionDepositKobo: Math.round(Number(vehicle.caution_deposit ?? 0) * 100),
      });
    }

    const year = new Date().getUTCFullYear();
    // booking_reference is also the bearer value used by the booking SELECT RLS policy.
    const bookingReference = `DH-${year}-${randomBytes(16).toString("hex").toUpperCase()}`;
    const paystackReference = bookingReference;
    const { data: booking, error: insertError } = await supabase
      .from("bookings")
      .insert({
        booking_reference: bookingReference,
        customer_name: input.customerName,
        customer_email: input.customerEmail,
        customer_phone: input.customerPhone,
        service_tier: input.serviceTier,
        vehicle_id: vehicle.id,
        pickup_zone: input.pickupZone,
        dropoff_zone: input.dropoffZone,
        start_date: input.startDate,
        end_date: input.endDate,
        days_count: pricing.daysCount,
        addons: [...new Set(input.addons)],
        subtotal_kobo: pricing.baseTotalKobo,
        intercity_surcharge_kobo: pricing.intercitySurchargeKobo,
        addons_total_kobo: pricing.addonsTotalKobo,
        total_kobo: pricing.totalKobo,
        promo_code: validatedPromo?.code ?? null,
        promo_discount_kobo: pricing.promoDiscountKobo,
        chauffeur_fee_kobo: pricing.lineItems.find((item) => item.code === "chauffeur_fee")?.amountKobo ?? 0,
        status: "pending",
        payment_status: "unpaid",
        paystack_reference: paystackReference,
      })
      .select("id, booking_reference, total_kobo, paystack_reference")
      .single();

    if (insertError || !booking) {
      console.error("Create booking error:", insertError);
      return NextResponse.json({ error: insertError?.message ?? "Booking insert returned no row." }, { status: 500 });
    }

    if (validatedPromo) {
      const { data: usageClaimed, error: usageError } = await supabase.rpc(
        "increment_promo_code_usage",
        { p_promo_id: validatedPromo.id },
      );
      if (usageError || !usageClaimed) {
        if (usageError) console.error("[bookings] Atomic promo usage claim failed:", usageError);
        const { error: deleteError } = await supabase
          .from("bookings")
          .delete()
          .eq("id", booking.id)
          .eq("payment_status", "unpaid");
        if (deleteError) {
          console.error("[bookings] Could not remove booking after promo claim failure:", deleteError);
          const { error: cancelError } = await supabase
            .from("bookings")
            .update({ status: "cancelled" })
            .eq("id", booking.id)
            .eq("payment_status", "unpaid");
          if (cancelError) console.error("[bookings] Could not cancel booking after promo claim failure:", cancelError);
        }
        return NextResponse.json(
          {
            error: usageError
              ? `Could not securely reserve promo code usage. Apply supabase/migrations/008_admin_broadcast_and_promo_usage.sql and retry. (${usageError.message}, code ${usageError.code})`
              : "This promo code reached its usage limit or became inactive. Please apply another code.",
          },
          { status: usageError ? 500 : 409 },
        );
      }
    }

    const { error: notificationError } = await supabase.from("partner_booking_notifications").insert({
      partner_id: vehicle.partner_id,
      booking_id: booking.id,
      customer_name: input.customerName,
      vehicle_name: vehicle.name,
      pickup_date: input.startDate,
      dropoff_date: input.endDate,
      total_ngn: Math.round((pricing.totalKobo / 100) * 100) / 100,
    });
    if (notificationError) {
      console.error("[bookings] Partner booking alert could not be saved:", {
        bookingId: booking.id,
        code: notificationError.code,
        message: notificationError.message,
      });
    }

    return NextResponse.json(
      {
        bookingId: booking.id,
        bookingReference: booking.booking_reference,
        paystackReference: booking.paystack_reference,
        totalKobo: Number(booking.total_kobo),
        pricing,
      },
      { status: 201 },
    );
  } catch (error) {
    console.error("Create booking error:", error);
    if (error instanceof Error && /date|integer|zone|tier|add-on/i.test(error.message)) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return NextResponse.json({ error: error instanceof Error ? error.message : "Booking could not be completed." }, { status: 500 });
  }
}
