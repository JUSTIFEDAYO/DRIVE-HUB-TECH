"use client";

import { FormEvent, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { calculatePricing } from "@/lib/pricing";
import type { AddonCode, CityZone, ServiceTierType } from "@/types/pricing";
import type { VehicleRow } from "@/types/database";
import { formatNaira, formatZone } from "@/components/format";

const tierOptions: Array<{ value: ServiceTierType; label: string }> = [
  { value: "chauffeur", label: "Chauffeur-Driven" },
  { value: "self_drive", label: "Self-Drive" },
  { value: "escort_convoy", label: "Escort & Convoy" },
];

const zoneOptions: Array<{ value: CityZone; label: string }> = [
  { value: "akure_alagbaka", label: "Akure — Alagbaka" },
  { value: "akure_ijapo", label: "Akure — Ijapo" },
  { value: "akure_oba_adesida", label: "Akure — Oba Adesida" },
  { value: "akure_airport", label: "Akure Airport" },
  { value: "ondo_city_yaba", label: "Ondo City — Yaba" },
  { value: "ondo_city_oka", label: "Ondo City — Oka" },
  { value: "ondo_city_unimed", label: "Ondo City — UNIMED" },
];

const addonOptions: Array<{ value: AddonCode; label: string }> = [
  { value: "airport_meet_greet", label: "Airport meet and greet" },
  { value: "airport_pickup_dropoff", label: "Airport pickup / drop-off" },
  { value: "interstate_travel", label: "Inter-state travel" },
  { value: "extra_security_detail", label: "Extra security detail" },
  { value: "child_seat", label: "Child seat" },
  { value: "fuel_full_tank", label: "Full tank of fuel" },
];

function isoDate(offset = 0) {
  const date = new Date();
  date.setDate(date.getDate() + offset);
  return date.toISOString().slice(0, 10);
}

export function BookingConfigurator({
  vehicles,
  initialVehicleId,
  initialTier,
}: {
  vehicles: VehicleRow[];
  initialVehicleId: string;
  initialTier: ServiceTierType;
}) {
  const router = useRouter();
  const [serviceTier, setServiceTier] = useState<ServiceTierType>(initialTier);
  const [vehicleId, setVehicleId] = useState(initialVehicleId);
  const [pickupZone, setPickupZone] = useState<CityZone>("akure_alagbaka");
  const [dropoffZone, setDropoffZone] = useState<CityZone>("akure_airport");
  const [startDate, setStartDate] = useState(isoDate());
  const [endDate, setEndDate] = useState(isoDate(1));
  const [addons, setAddons] = useState<AddonCode[]>([]);
  const [promoCode, setPromoCode] = useState("");
  const [appliedPromo, setAppliedPromo] = useState<{
    code: string;
    discountType: "percentage" | "fixed_ngn";
    discountValue: number;
  } | null>(null);
  const [promoBusy, setPromoBusy] = useState(false);
  const [promoMessage, setPromoMessage] = useState("");
  const [promoError, setPromoError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const allowedVehicles = useMemo(
    () => vehicles.filter((vehicle) =>
      vehicle.allowed_tiers.includes(serviceTier) &&
      (serviceTier !== "chauffeur" || vehicle.chauffeur_available),
    ),
    [vehicles, serviceTier],
  );

  const chauffeurOffered = useMemo(
    () => vehicles.some((vehicle) => vehicle.allowed_tiers.includes("chauffeur") && vehicle.chauffeur_available),
    [vehicles],
  );
  const selfDriveOffered = useMemo(
    () => vehicles.some((vehicle) => vehicle.allowed_tiers.includes("self_drive")),
    [vehicles],
  );

  const selectedVehicle =
    allowedVehicles.find((vehicle) => vehicle.id === vehicleId) ??
    allowedVehicles[0];

  const pricing = useMemo(() => {
    if (!selectedVehicle) return null;
    try {
      const pricingInput = {
        serviceTier,
        vehicleDailyRateKobo: Number(selectedVehicle.daily_rate_kobo),
        startDate,
        endDate,
        pickupZone,
        dropoffZone,
        addons,
        chauffeurDailyFeeKobo: Math.round(
          Number(selectedVehicle.chauffeur_daily_fee ?? selectedVehicle.chauffeur_daily_rate ?? 0) * 100,
        ),
        cautionDepositKobo: Math.round(Number(selectedVehicle.caution_deposit ?? 0) * 100),
      };
      const beforePromo = calculatePricing(pricingInput);
      if (!appliedPromo) return beforePromo;
      const rawDiscount = appliedPromo.discountType === "percentage"
        ? Math.floor(beforePromo.totalKobo * (appliedPromo.discountValue / 100))
        : Math.round(appliedPromo.discountValue * 100);
      const promoDiscountKobo = Math.min(rawDiscount, beforePromo.totalKobo);
      return promoDiscountKobo > 0
        ? calculatePricing({ ...pricingInput, promoDiscountKobo })
        : beforePromo;
    } catch {
      return null;
    }
  }, [selectedVehicle, serviceTier, startDate, endDate, pickupZone, dropoffZone, addons, appliedPromo]);

  async function applyPromoCode() {
    const code = promoCode.trim().toUpperCase();
    if (!code || !pricing) {
      setPromoError("Enter a promo code after completing the trip details.");
      setPromoMessage("");
      return;
    }

    setPromoBusy(true);
    setPromoError("");
    setPromoMessage("");
    try {
      const response = await fetch("/api/promo-codes/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code, subtotalKobo: pricing.totalKobo + pricing.promoDiscountKobo }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Could not validate promo code.");
      const promo = result.promoCode as {
        code: string;
        discountType: "percentage" | "fixed_ngn";
        discountValue: number;
      };
      setPromoCode(promo.code);
      setAppliedPromo(promo);
      setPromoMessage(`${promo.code} applied.`);
    } catch (error) {
      setAppliedPromo(null);
      setPromoError(error instanceof Error ? error.message : "Could not validate promo code.");
    } finally {
      setPromoBusy(false);
    }
  }

  function removePromoCode() {
    setAppliedPromo(null);
    setPromoCode("");
    setPromoError("");
    setPromoMessage("Promo code removed.");
  }

  function toggleAddon(code: AddonCode) {
    setAddons((current) =>
      current.includes(code) ? current.filter((item) => item !== code) : [...current, code],
    );
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setError("");

    if (!selectedVehicle) {
      setError("Please select an available vehicle.");
      setSubmitting(false);
      return;
    }

    const form = new FormData(event.currentTarget);
    const payload = {
      customerName: String(form.get("customerName") ?? ""),
      customerEmail: String(form.get("customerEmail") ?? ""),
      customerPhone: String(form.get("customerPhone") ?? ""),
      serviceTier,
      vehicleId: selectedVehicle.id,
      pickupZone,
      dropoffZone,
      startDate,
      endDate,
      addons,
      promoCode: appliedPromo?.code ?? "",
    };

    try {
      const response = await fetch("/api/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not create booking.");
      window.dispatchEvent(new Event("drivehub:booking-created"));
      router.push(`/checkout/${data.bookingId}`);
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Could not create booking.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid min-w-0 grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(320px,380px)]">
      <div className="space-y-6">
        {selectedVehicle && (
          <section aria-label="Selected vehicle summary" className="overflow-hidden rounded-2xl border border-amber-200 bg-white shadow-sm md:p-1">
            <div className="grid min-w-0 grid-cols-1 sm:grid-cols-[180px_minmax(0,1fr)]">
              {selectedVehicle.image_url ? (
                <img
                  src={selectedVehicle.image_url}
                  alt={selectedVehicle.name}
                  className="h-44 w-full object-cover sm:h-full sm:min-h-40"
                />
              ) : (
                <div className="flex h-44 items-center justify-center bg-slate-100 text-sm font-semibold text-slate-500 sm:h-full sm:min-h-40">
                  Vehicle photo unavailable
                </div>
              )}
              <div className="min-w-0 p-4 sm:p-5">
                <p className="text-xs font-black uppercase tracking-[0.14em] text-amber-700">Your selected vehicle</p>
                <div className="mt-1 flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="text-xl font-black text-slate-900">{selectedVehicle.name}</h2>
                  <p className="font-black text-slate-900">{formatNaira(Number(selectedVehicle.daily_rate_kobo))}<span className="ml-1 text-xs font-semibold text-slate-500">/ day</span></p>
                </div>
                <p className="mt-1 text-sm capitalize text-slate-600">{selectedVehicle.category.replaceAll("_", " ")}</p>
                <dl className="mt-4 grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
                  <div>
                    <dt className="text-xs font-bold uppercase tracking-wide text-slate-500">Pickup</dt>
                    <dd className="mt-1 font-semibold text-slate-800">{formatZone(pickupZone)} · {startDate}</dd>
                  </div>
                  <div>
                    <dt className="text-xs font-bold uppercase tracking-wide text-slate-500">Dropoff</dt>
                    <dd className="mt-1 font-semibold text-slate-800">{formatZone(dropoffZone)} · {endDate}</dd>
                  </div>
                </dl>
              </div>
            </div>
          </section>
        )}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm md:p-6">
          <h2 className="text-lg font-black">1. Choose a service tier</h2>
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {tierOptions.map((tier) => (
              <button
                key={tier.value}
                type="button"
                disabled={
                  (tier.value === "chauffeur" && !chauffeurOffered) ||
                  (tier.value === "self_drive" && !selfDriveOffered)
                }
                onClick={() => {
                  setServiceTier(tier.value);
                  setVehicleId("");
                }}
                className={`rounded-xl border p-4 text-left font-black ${serviceTier === tier.value ? "border-[#F59E0B] bg-[#F59E0B]/10 ring-2 ring-[#F59E0B]/20" : "border-slate-200 bg-white"}`}
              >
                {tier.label}
              </button>
            ))}
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm md:p-6">
          <h2 className="text-lg font-black">2. Vehicle and route</h2>
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="field-label" htmlFor="vehicle">Vehicle</label>
              <select
                className="field"
                id="vehicle"
                value={selectedVehicle?.id ?? ""}
                onChange={(event) => setVehicleId(event.target.value)}
                required
              >
                {allowedVehicles.length === 0 && <option value="">No vehicles available</option>}
                {allowedVehicles.map((vehicle) => (
                  <option key={vehicle.id} value={vehicle.id}>
                    {vehicle.name} — {formatNaira(Number(vehicle.daily_rate_kobo))}/day
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="field-label" htmlFor="pickup">Pickup zone</label>
              <select className="field" id="pickup" value={pickupZone} onChange={(event) => setPickupZone(event.target.value as CityZone)}>
                {zoneOptions.map((zone) => <option key={zone.value} value={zone.value}>{zone.label}</option>)}
              </select>
            </div>
            <div>
              <label className="field-label" htmlFor="dropoff">Dropoff zone</label>
              <select className="field" id="dropoff" value={dropoffZone} onChange={(event) => setDropoffZone(event.target.value as CityZone)}>
                {zoneOptions.map((zone) => <option key={zone.value} value={zone.value}>{zone.label}</option>)}
              </select>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="field-label" htmlFor="startDate">Start date</label>
                <input className="field min-w-0" id="startDate" type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} required />
              </div>
              <div>
                <label className="field-label" htmlFor="endDate">End date</label>
                <input className="field min-w-0" id="endDate" type="date" min={startDate} value={endDate} onChange={(event) => setEndDate(event.target.value)} required />
              </div>
            </div>
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm md:p-6">
          <h2 className="text-lg font-black">3. Add-ons</h2>
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {addonOptions.map((addon) => (
              <label key={addon.value} className={`flex cursor-pointer items-center gap-3 rounded-xl border p-4 ${addons.includes(addon.value) ? "border-[#F59E0B] bg-[#F59E0B]/10" : "border-slate-200"}`}>
                <input type="checkbox" checked={addons.includes(addon.value)} onChange={() => toggleAddon(addon.value)} />
                <span className="font-bold">{addon.label}</span>
              </label>
            ))}
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm md:p-6">
          <h2 className="text-lg font-black">Promo code</h2>
          <div className="mt-4 flex flex-col gap-3 sm:flex-row">
            <label className="sr-only" htmlFor="promoCode">Promo code</label>
            <input
              className="field uppercase"
              id="promoCode"
              value={promoCode}
              onChange={(event) => {
                setPromoCode(event.target.value.toUpperCase());
                setAppliedPromo(null);
                setPromoMessage("");
                setPromoError("");
              }}
              maxLength={32}
              placeholder="Enter promo code"
            />
            {appliedPromo ? (
              <button type="button" onClick={removePromoCode} className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-bold text-slate-800">
                Remove
              </button>
            ) : (
              <button type="button" onClick={() => void applyPromoCode()} disabled={promoBusy || !promoCode.trim() || !pricing} className="rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50">
                {promoBusy ? "Checking…" : "Apply code"}
              </button>
            )}
          </div>
          {promoMessage && <p role="status" className="mt-2 text-sm font-semibold text-emerald-700">{promoMessage}</p>}
          {promoError && <p role="alert" className="mt-2 text-sm font-semibold text-rose-700">{promoError}</p>}
          {!promoMessage && !promoError && <p className="mt-2 text-xs text-slate-500">Apply a code to preview your discount. Eligibility is checked again when the booking is created.</p>}
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm md:p-6">
          <h2 className="text-lg font-black">4. Customer details</h2>
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="field-label" htmlFor="customerName">Full name</label>
              <input className="field" id="customerName" name="customerName" required maxLength={120} />
            </div>
            <div>
              <label className="field-label" htmlFor="customerPhone">Phone</label>
              <input className="field" id="customerPhone" name="customerPhone" required maxLength={40} />
            </div>
            <div className="md:col-span-2">
              <label className="field-label" htmlFor="customerEmail">Email</label>
              <input className="field" id="customerEmail" name="customerEmail" type="email" required maxLength={254} />
            </div>
          </div>
        </section>
      </div>

      <aside className="h-fit min-w-0 max-w-full rounded-2xl bg-[#0F172A] p-5 text-white sm:p-6 lg:sticky lg:top-28">
        <p className="text-xs font-black uppercase tracking-[0.14em] text-[#F59E0B]">Live price breakdown</p>
        {pricing ? (
          <>
            <div className="mt-5 space-y-3">
              {pricing.lineItems.map((item) => (
                <div key={item.code} className="flex justify-between gap-4 text-sm">
                  <span className={`min-w-0 break-words ${item.amountKobo < 0 ? "text-emerald-300" : "text-slate-300"}`}>{item.label}</span>
                  <strong className={`shrink-0 ${item.amountKobo < 0 ? "text-emerald-300" : ""}`}>{item.amountKobo < 0 ? "-" : ""}{formatNaira(Math.abs(item.amountKobo))}</strong>
                </div>
              ))}
            </div>
            <div className="mt-5 flex items-end justify-between border-t border-white/15 pt-5">
              <div>
                <div className="text-sm text-slate-300">{pricing.daysCount} day{pricing.daysCount === 1 ? "" : "s"}</div>
                <div className="text-sm text-slate-300">{appliedPromo ? "Discounted total" : "Total in NGN"}</div>
              </div>
              <strong className="shrink-0 text-2xl sm:text-3xl">{formatNaira(pricing.totalKobo)}</strong>
            </div>
            {appliedPromo && pricing.promoDiscountKobo > 0 && (
              <p className="mt-2 text-right text-sm font-bold text-emerald-300">
                {appliedPromo.code} saves {formatNaira(pricing.promoDiscountKobo)}
              </p>
            )}
            {selectedVehicle && Number(selectedVehicle.caution_deposit ?? 0) > 0 && (
              <div className="mt-4 rounded-xl border border-white/10 bg-white/5 p-3">
                <div className="flex justify-between gap-3 text-sm">
                  <span className="text-slate-300">Refundable caution deposit</span>
                  <strong>{formatNaira(Math.round(Number(selectedVehicle.caution_deposit) * 100))}</strong>
                </div>
                <p className="mt-2 text-xs leading-5 text-slate-400">
                  Held separately and automatically released 24 hours after a completed trip with no open dispute.
                </p>
              </div>
            )}
          </>
        ) : (
          <p className="mt-5 text-sm text-slate-300">Complete the dates and route to calculate pricing.</p>
        )}
        {error && <p className="mt-4 rounded-lg bg-red-500/15 px-3 py-2 text-sm font-bold text-red-200">{error}</p>}
        <button className="primary-button mt-6 w-full" type="submit" disabled={submitting || !selectedVehicle || !pricing}>
          {submitting ? "Creating Booking..." : "Continue to Secure Checkout"}
        </button>
      </aside>
    </form>
  );
}
