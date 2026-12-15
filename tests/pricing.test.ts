import { describe, expect, it } from "vitest";
import { calculatePricing } from "@/lib/pricing";
import type { PricingInput } from "@/types/pricing";

function makeInput(overrides: Partial<PricingInput> = {}): PricingInput {
  return {
    serviceTier: "chauffeur",
    vehicleDailyRateKobo: 10_000,
    startDate: "2026-01-01",
    endDate: "2026-01-01",
    pickupZone: "akure_alagbaka",
    dropoffZone: "akure_ijapo",
    addons: [],
    ...overrides,
  };
}

describe("calculatePricing", () => {
  it("counts a same-day rental as one day", () => {
    const result = calculatePricing(makeInput());
    expect(result.daysCount).toBe(1);
    expect(result.baseTotalKobo).toBe(10_000);
  });

  it("rejects an end date before the start date", () => {
    expect(() => calculatePricing(makeInput({ startDate: "2026-01-02", endDate: "2026-01-01" }))).toThrow(/endDate/i);
  });

  it.each([0, -1, 1.5])( "rejects a non-positive or non-integer daily rate (%s)", (rate) => {
    expect(() => calculatePricing(makeInput({ vehicleDailyRateKobo: rate }))).toThrow(/positive integer/i);
  });

  it("does not surcharge a route within Akure", () => {
    const result = calculatePricing(makeInput({ pickupZone: "akure_airport", dropoffZone: "akure_alagbaka" }));
    expect(result.intercitySurchargeKobo).toBe(0);
  });

  it("surcharges a route between Akure and Ondo City", () => {
    const result = calculatePricing(makeInput({ pickupZone: "akure_alagbaka", dropoffZone: "ondo_city_yaba" }));
    expect(result.intercitySurchargeKobo).toBeGreaterThan(0);
  });

  it("applies the integer-floored 10% discount from seven self-drive days", () => {
    const sixDays = calculatePricing(makeInput({ serviceTier: "self_drive", vehicleDailyRateKobo: 12_345, endDate: "2026-01-06" }));
    const sevenDays = calculatePricing(makeInput({ serviceTier: "self_drive", vehicleDailyRateKobo: 12_345, endDate: "2026-01-07" }));
    expect(sixDays.weeklyDiscountKobo).toBe(0);
    expect(sevenDays.weeklyDiscountKobo).toBe(8_641);
  });

  it("deduplicates add-ons", () => {
    const once = calculatePricing(makeInput({ addons: ["child_seat"] }));
    const repeated = calculatePricing(makeInput({ addons: ["child_seat", "child_seat", "child_seat"] }));
    expect(repeated.addonsTotalKobo).toBe(once.addonsTotalKobo);
    expect(repeated.totalKobo).toBe(once.totalKobo);
  });

  it("adds chauffeur fees and promo discounts while preserving caution deposit separately", () => {
    const result = calculatePricing(makeInput({
      endDate: "2026-01-03",
      chauffeurDailyFeeKobo: 5_000,
      promoDiscountKobo: 2_000,
      cautionDepositKobo: 50_000,
    }));
    expect(result.lineItems.find((item) => item.code === "chauffeur_fee")?.amountKobo).toBe(15_000);
    expect(result.promoDiscountKobo).toBe(2_000);
    expect(result.cautionDepositKobo).toBe(50_000);
    expect(result.totalKobo).toBe(30_000 + 15_000 - 2_000);
  });
});
