import type {
  AddonCode,
  CityZone,
  PricingBreakdown,
  PricingInput,
  PricingLineItem,
  ServiceTierType,
} from "@/types/pricing";

export const INTERCITY_SURCHARGE_KOBO = 2_500_000;

export const ADDON_PRICES_KOBO: Record<AddonCode, number> = {
  airport_meet_greet: 500_000,
  airport_pickup_dropoff: 500_000,
  interstate_travel: 2_500_000,
  extra_security_detail: 2_000_000,
  child_seat: 300_000,
  fuel_full_tank: 2_500_000,
};

const ADDON_LABELS: Record<AddonCode, string> = {
  airport_meet_greet: "Airport meet and greet",
  airport_pickup_dropoff: "Airport pickup / drop-off",
  interstate_travel: "Inter-state travel",
  extra_security_detail: "Extra security detail",
  child_seat: "Child seat",
  fuel_full_tank: "Full tank of fuel",
};

const SERVICE_TIERS: readonly ServiceTierType[] = [
  "chauffeur",
  "self_drive",
  "escort_convoy",
];

const CITY_ZONES: readonly CityZone[] = [
  "akure_alagbaka",
  "akure_ijapo",
  "akure_oba_adesida",
  "akure_airport",
  "ondo_city_yaba",
  "ondo_city_oka",
  "ondo_city_unimed",
];

function parseIsoDate(value: string, fieldName: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new Error(`${fieldName} must be a valid ISO date (YYYY-MM-DD).`);
  }

  const timestamp = Date.parse(`${value}T00:00:00.000Z`);
  if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0, 10) !== value) {
    throw new Error(`${fieldName} must be a valid ISO date (YYYY-MM-DD).`);
  }

  return timestamp;
}

function isIntercityRoute(pickupZone: CityZone, dropoffZone: CityZone): boolean {
  return (
    (pickupZone.startsWith("akure_") && dropoffZone.startsWith("ondo_city_")) ||
    (pickupZone.startsWith("ondo_city_") && dropoffZone.startsWith("akure_"))
  );
}

function ensureSafeKobo(value: number, description: string): number {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error(`${description} exceeds the supported integer-kobo range.`);
  }

  return value;
}

export function calculatePricing(input: PricingInput): PricingBreakdown {
  if (!Number.isSafeInteger(input.vehicleDailyRateKobo) || input.vehicleDailyRateKobo <= 0) {
    throw new Error("vehicleDailyRateKobo must be a positive integer.");
  }

  if (!SERVICE_TIERS.includes(input.serviceTier)) {
    throw new Error("serviceTier is invalid.");
  }

  if (!CITY_ZONES.includes(input.pickupZone) || !CITY_ZONES.includes(input.dropoffZone)) {
    throw new Error("pickupZone and dropoffZone must be valid city zones.");
  }

  const startTimestamp = parseIsoDate(input.startDate, "startDate");
  const endTimestamp = parseIsoDate(input.endDate, "endDate");
  if (endTimestamp < startTimestamp) {
    throw new Error("endDate cannot be earlier than startDate.");
  }

  const daysCount = (endTimestamp - startTimestamp) / 86_400_000 + 1;
  const baseTotalKobo = ensureSafeKobo(
    input.vehicleDailyRateKobo * daysCount,
    "Base rental total",
  );
  const chauffeurFeeKobo =
    input.serviceTier === "chauffeur"
      ? ensureSafeKobo((input.chauffeurDailyFeeKobo ?? 0) * daysCount, "Chauffeur fee")
      : 0;
  const cautionDepositKobo = ensureSafeKobo(input.cautionDepositKobo ?? 0, "Caution deposit");
  const promoDiscountKobo = ensureSafeKobo(input.promoDiscountKobo ?? 0, "Promo discount");
  const weeklyDiscountKobo =
    input.serviceTier === "self_drive" && daysCount >= 7
      ? Math.floor(baseTotalKobo / 10)
      : 0;
  const intercitySurchargeKobo = isIntercityRoute(input.pickupZone, input.dropoffZone)
    ? INTERCITY_SURCHARGE_KOBO
    : 0;
  const uniqueAddons = new Set(input.addons);
  const lineItems: PricingLineItem[] = [
    { code: "base_rental", label: "Base rental", amountKobo: baseTotalKobo },
  ];
  let addonsTotalKobo = 0;

  for (const addon of uniqueAddons) {
    const price = ADDON_PRICES_KOBO[addon];
    if (price === undefined) {
      throw new Error(`Unknown add-on: ${String(addon)}.`);
    }

    addonsTotalKobo = ensureSafeKobo(addonsTotalKobo + price, "Add-on total");
    lineItems.push({ code: addon, label: ADDON_LABELS[addon], amountKobo: price });
  }

  if (chauffeurFeeKobo > 0) {
    lineItems.push({
      code: "chauffeur_fee",
      label: "Chauffeur service",
      amountKobo: chauffeurFeeKobo,
    });
  }

  if (weeklyDiscountKobo > 0) {
    lineItems.push({
      code: "weekly_self_drive_discount",
      label: "10% weekly self-drive discount",
      amountKobo: -weeklyDiscountKobo,
    });
  }

  if (intercitySurchargeKobo > 0) {
    lineItems.push({
      code: "intercity_surcharge",
      label: "Akure–Ondo City inter-city surcharge",
      amountKobo: intercitySurchargeKobo,
    });
  }

  const totalKobo = ensureSafeKobo(
    baseTotalKobo -
      weeklyDiscountKobo +
      chauffeurFeeKobo +
      intercitySurchargeKobo +
      addonsTotalKobo -
      promoDiscountKobo,
    "Booking total",
  );
  if (promoDiscountKobo > 0) {
    lineItems.push({
      code: "promo_discount",
      label: "Promo code discount",
      amountKobo: -promoDiscountKobo,
    });
  }

  return {
    daysCount,
    baseTotalKobo,
    weeklyDiscountKobo,
    intercitySurchargeKobo,
    addonsTotalKobo,
    totalKobo,
    totalNgn: totalKobo / 100,
    lineItems,
    promoDiscountKobo,
    cautionDepositKobo,
  };
}
