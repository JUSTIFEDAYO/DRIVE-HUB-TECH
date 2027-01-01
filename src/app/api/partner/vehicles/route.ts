import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { requirePartnerAuth } from "@/app/api/partner/auth-helper";
import type { VehicleCategory } from "@/types/database";
import type { CityZone, ServiceTierType } from "@/types/pricing";

export const runtime = "nodejs";

const VALID_CATEGORIES: readonly VehicleCategory[] = [
  "standard_sedan",
  "executive_sedan",
  "suv",
  "luxury_suv",
  "escort_hilux",
];

const VALID_ZONES: readonly CityZone[] = [
  "akure_alagbaka",
  "akure_ijapo",
  "akure_oba_adesida",
  "akure_airport",
  "ondo_city_yaba",
  "ondo_city_oka",
  "ondo_city_unimed",
];

export async function POST(request: Request) {
  const auth = await requirePartnerAuth(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { userId, email, profile } = auth.partner;
  if (profile.verification_status !== "verified") {
    return NextResponse.json(
      { error: "Your partner documents must be verified by an admin before uploading vehicles." },
      { status: 403 },
    );
  }
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const make = typeof body.make === "string" ? body.make.trim() : "";
  const model = typeof body.model === "string" ? body.model.trim() : "";
  const year = typeof body.year === "string" || typeof body.year === "number" ? String(body.year).trim() : "";
  const category = body.category as VehicleCategory;
  const transmission = typeof body.transmission === "string" ? body.transmission.trim() : "";
  const location = typeof body.location === "string" ? body.location.trim() : "";
  const plateNumber = typeof body.plateNumber === "string" ? body.plateNumber.trim().toUpperCase() : "";
  const homeZone = (VALID_ZONES.includes(body.homeZone as CityZone)
    ? body.homeZone
    : "akure_alagbaka") as CityZone;

  const dailyRateNgn = Number(body.dailyRateNgn);
  const cautionDeposit = Number(body.cautionDeposit ?? 0);
  const chauffeurDailyRate = Number(body.chauffeurDailyRate ?? 0);
  const images = Array.isArray(body.images)
    ? [...new Set(body.images.flatMap((media) => {
        if (typeof media !== "string" || !media.trim()) return [];
        try {
          const url = new URL(media.trim());
          return url.protocol === "http:" || url.protocol === "https:" ? [url.toString()] : [];
        } catch {
          return [];
        }
      }))]
    : [];
  const firstImageUrl = images.find((url) => !/\.(mp4|webm|mov|m4v)(?:[?#].*)?$/i.test(url)) ?? null;

  if (!make || !model || !year || !plateNumber || !VALID_CATEGORIES.includes(category)) {
    return NextResponse.json(
      { error: "Make, model, year, plate number, and a valid category are required." },
      { status: 400 },
    );
  }

  if (!Number.isFinite(dailyRateNgn) || dailyRateNgn <= 0) {
    return NextResponse.json({ error: "Daily rate (NGN) must be greater than 0." }, { status: 400 });
  }

  const admin = createSupabaseAdminClient();

  let { data: fleetPartner } = await admin
    .from("fleet_partners")
    .select("*")
    .eq("profile_id", userId)
    .maybeSingle();

  if (!fleetPartner) {
    const { data: createdPartner, error: partnerError } = await admin
      .from("fleet_partners")
      .insert({
        profile_id: userId,
        company_name: profile.business_name ?? "DriveHub Partner Fleet",
        contact_name: profile.business_name ?? "Partner",
        phone: "N/A",
        email: email || `${userId}@partner.drivehub.ng`,
        city: location.toLowerCase().includes("ondo") ? "Ondo City" : "Akure",
        is_verified: false,
      })
      .select("*")
      .single();

    if (partnerError || !createdPartner) {
      return NextResponse.json(
        { error: partnerError?.message ?? "Could not initialize fleet partner record." },
        { status: 500 },
      );
    }
    fleetPartner = createdPartner;
  }

  const allowedTiers: ServiceTierType[] =
    category === "escort_hilux" ? ["escort_convoy", "chauffeur"] : ["chauffeur", "self_drive"];

  const { data: vehicle, error: insertError } = await admin
    .from("vehicles")
    .insert({
      partner_id: fleetPartner.id,
      name: `${make} ${model} ${year}`.trim(),
      category,
      allowed_tiers: allowedTiers,
      daily_rate_kobo: Math.round(dailyRateNgn * 100),
      plate_number: plateNumber,
      home_zone: homeZone,
      is_verified: false,
      is_available: true,
      image_url: firstImageUrl,
      images,
      caution_deposit: Number.isFinite(cautionDeposit) && cautionDeposit >= 0 ? cautionDeposit : 0,
      chauffeur_daily_rate:
        Number.isFinite(chauffeurDailyRate) && chauffeurDailyRate >= 0 ? chauffeurDailyRate : 0,
      chauffeur_daily_fee:
        Number.isFinite(chauffeurDailyRate) && chauffeurDailyRate >= 0 ? chauffeurDailyRate : 0,
      chauffeur_available: true,
      transmission: transmission || "Automatic",
      location: location || "Akure, Ondo State",
    })
    .select("*")
    .single();

  if (insertError) {
    return NextResponse.json({ error: insertError.message }, { status: 400 });
  }

  return NextResponse.json({ vehicle }, { status: 201 });
}

export async function PATCH(request: Request) {
  const auth = await requirePartnerAuth(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const vehicleId = typeof body.vehicleId === "string" ? body.vehicleId.trim() : "";
  if (!vehicleId) {
    return NextResponse.json({ error: "vehicleId is required." }, { status: 400 });
  }

  const admin = createSupabaseAdminClient();
  const { data: fleetPartner } = await admin
    .from("fleet_partners")
    .select("id")
    .eq("profile_id", auth.partner.userId)
    .maybeSingle();

  if (!fleetPartner) {
    return NextResponse.json({ error: "Fleet partner record not found." }, { status: 404 });
  }

  if (body.action === "add_blackout" || body.action === "remove_blackout") {
    if (body.action === "add_blackout") {
      const startDate = typeof body.startDate === "string" ? body.startDate : "";
      const endDate = typeof body.endDate === "string" ? body.endDate : "";
      const reason = typeof body.reason === "string" ? body.reason.trim() : null;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(endDate) || endDate < startDate) {
        return NextResponse.json({ error: "A valid blackout start and end date are required." }, { status: 400 });
      }

      const { data: ownedVehicle } = await admin
        .from("vehicles")
        .select("id")
        .eq("id", vehicleId)
        .eq("partner_id", fleetPartner.id)
        .maybeSingle();
      if (!ownedVehicle) {
        return NextResponse.json({ error: "Vehicle not found or not owned by this partner." }, { status: 404 });
      }

      const { data: blackout, error } = await admin
        .from("vehicle_blackout_dates")
        .insert({ vehicle_id: vehicleId, start_date: startDate, end_date: endDate, reason })
        .select("*")
        .single();
      if (error) {
        return NextResponse.json({ error: error.message }, { status: 400 });
      }
      return NextResponse.json({ blackout });
    }

    const blackoutId = typeof body.blackoutId === "string" ? body.blackoutId : "";
    if (!blackoutId) {
      return NextResponse.json({ error: "blackoutId is required." }, { status: 400 });
    }
    const { data: ownedVehicle } = await admin
      .from("vehicles")
      .select("id")
      .eq("id", vehicleId)
      .eq("partner_id", fleetPartner.id)
      .maybeSingle();
    if (!ownedVehicle) {
      return NextResponse.json({ error: "Vehicle not found or not owned by this partner." }, { status: 404 });
    }
    const { error } = await admin
      .from("vehicle_blackout_dates")
      .delete()
      .eq("id", blackoutId)
      .eq("vehicle_id", vehicleId);
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return NextResponse.json({ removed: true });
  }

  const updates: Record<string, unknown> = {};
  if (typeof body.isAvailable === "boolean") {
    updates.is_available = body.isAvailable;
  }
  if (typeof body.dailyRateNgn === "number" && body.dailyRateNgn > 0) {
    updates.daily_rate_kobo = Math.round(body.dailyRateNgn * 100);
  }
  if (typeof body.cautionDeposit === "number" && body.cautionDeposit >= 0) {
    updates.caution_deposit = body.cautionDeposit;
  }
  if (typeof body.chauffeurDailyRate === "number" && body.chauffeurDailyRate >= 0) {
    updates.chauffeur_daily_rate = body.chauffeurDailyRate;
    updates.chauffeur_daily_fee = body.chauffeurDailyRate;
  }
  if (typeof body.chauffeurAvailable === "boolean") {
    updates.chauffeur_available = body.chauffeurAvailable;
  }
  if (typeof body.location === "string" && body.location.trim()) {
    updates.location = body.location.trim();
  }
  if (typeof body.transmission === "string" && body.transmission.trim()) {
    updates.transmission = body.transmission.trim();
  }

  const isMakingAvailable = updates.is_available === true;
  if (isMakingAvailable) {
    const { data: current, error: currentError } = await admin
      .from("vehicles")
      .select("id, is_suspended")
      .eq("id", vehicleId)
      .eq("partner_id", fleetPartner.id)
      .maybeSingle();
    if (currentError) {
      return NextResponse.json({ error: "Could not check whether this vehicle can be made available." }, { status: 500 });
    }
    if (!current) {
      return NextResponse.json({ error: "Vehicle not found or not owned by this partner." }, { status: 404 });
    }
    if (current.is_suspended) {
      return NextResponse.json({ error: "This vehicle was removed from the active fleet by Admin." }, { status: 409 });
    }
  }

  let updateQuery = admin
    .from("vehicles")
    .update(updates)
    .eq("id", vehicleId)
    .eq("partner_id", fleetPartner.id);
  if (isMakingAvailable) updateQuery = updateQuery.eq("is_suspended", false);
  const { data: vehicle, error } = await updateQuery.select("*").maybeSingle();

  if (error) {
    return NextResponse.json(
      { error: error.message },
      { status: 404 },
    );
  }
  if (!vehicle) {
    return NextResponse.json({
      error: isMakingAvailable
        ? "This vehicle was removed from the active fleet by Admin."
        : "Vehicle not found or not owned by this partner.",
    }, { status: isMakingAvailable ? 409 : 404 });
  }

  return NextResponse.json({ vehicle });
}
