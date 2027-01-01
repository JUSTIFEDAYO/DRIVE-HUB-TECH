"use client";

import { useEffect, useMemo, useState } from "react";
import type { VehicleCategory, VehicleRow } from "@/types/database";
import { createAuthBrowserClient } from "@/app/(auth)/login/auth-client";
import { VehicleCard } from "@/components/fleet/VehicleCard";

const categories: Array<{ value: VehicleCategory | "all"; label: string }> = [
  { value: "all", label: "All categories" },
  { value: "standard_sedan", label: "Standard sedan" },
  { value: "executive_sedan", label: "Executive sedan" },
  { value: "suv", label: "SUV" },
  { value: "luxury_suv", label: "Luxury SUV" },
  { value: "escort_hilux", label: "Escort Hilux" },
];

type TransmissionFilter = "all" | "Automatic" | "Manual";

export function FleetSection({
  initialVehicles,
  totalCount,
}: {
  initialVehicles: VehicleRow[];
  totalCount: number;
}) {
  const [vehicles, setVehicles] = useState(initialVehicles);
  const [isSignedIn, setIsSignedIn] = useState(false);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<VehicleCategory | "all">("all");
  const [transmission, setTransmission] = useState<TransmissionFilter>("all");
  const [location, setLocation] = useState("all");
  const [maximumPrice, setMaximumPrice] = useState("");
  const [loadError, setLoadError] = useState(() =>
    process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
      ? ""
      : "Fleet filtering is unavailable because Supabase is not configured.",
  );

  useEffect(() => {
    let active = true;
    let currentUserId: string | null = null;
    let supabase: ReturnType<typeof createAuthBrowserClient>;
    try {
      supabase = createAuthBrowserClient();
    } catch {
      return;
    }

    async function updateFleet(userId: string | null) {
      if (!active || currentUserId === userId) return;
      currentUserId = userId;

      if (!userId) {
        setIsSignedIn(false);
        setVehicles(initialVehicles);
        setLoadError("");
        return;
      }

      setIsSignedIn(true);
      const { data, error } = await supabase
        .from("vehicles")
        .select("id, partner_id, name, category, allowed_tiers, daily_rate_kobo, plate_number, home_zone, is_verified, is_available, is_suspended, image_url, images, caution_deposit, chauffeur_daily_rate, chauffeur_daily_fee, chauffeur_available, transmission, location, rejection_reason, created_at")
        .eq("is_verified", true)
        .eq("is_available", true)
        .order("created_at", { ascending: false });

      if (!active) return;
      if (error) {
        setLoadError("Could not load the complete verified fleet. Please refresh to try again.");
        return;
      }

      setVehicles((data as VehicleRow[] | null) ?? []);
      setLoadError("");
    }

    void supabase.auth.getSession().then(({ data, error }) => {
      if (error) {
        setLoadError("Could not verify your sign-in status.");
        return;
      }
      void updateFleet(data.session?.user.id ?? null);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      void updateFleet(session?.user.id ?? null);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [initialVehicles]);

  const locations = useMemo(
    () =>
      [...new Set(vehicles.map((vehicle) => vehicle.location?.trim()).filter((value): value is string => Boolean(value)))]
        .sort((left, right) => left.localeCompare(right)),
    [vehicles],
  );

  const filteredVehicles = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase();
    const maxKobo = maximumPrice ? Number(maximumPrice) * 100 : null;

    return vehicles.filter((vehicle) => {
      const matchesSearch =
        !normalizedSearch || vehicle.name.toLowerCase().includes(normalizedSearch);
      const matchesCategory = category === "all" || vehicle.category === category;
      const matchesTransmission =
        transmission === "all" ||
        vehicle.transmission?.toLowerCase() === transmission.toLowerCase();
      const matchesLocation =
        location === "all" || vehicle.location === location;
      const matchesPrice =
        maxKobo === null ||
        (Number.isFinite(maxKobo) && Number(vehicle.daily_rate_kobo) <= maxKobo);

      return (
        matchesSearch &&
        matchesCategory &&
        matchesTransmission &&
        matchesLocation &&
        matchesPrice
      );
    });
  }, [vehicles, search, category, transmission, location, maximumPrice]);

  const visibleVehicles = isSignedIn
    ? filteredVehicles
    : filteredVehicles.slice(0, 6);

  return (
    <div>
      <div className="grid min-w-0 grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        <div className="min-w-0">
          <label className="field-label" htmlFor="fleet-search">Search make / model</label>
          <input
            className="field"
            id="fleet-search"
            type="search"
            placeholder="e.g. Toyota Camry"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        <div className="min-w-0">
          <label className="field-label" htmlFor="fleet-category">Category</label>
          <select
            className="field"
            id="fleet-category"
            value={category}
            onChange={(event) => setCategory(event.target.value as VehicleCategory | "all")}
          >
            {categories.map((option) => (
              <option key={option.value} value={option.value}>{option.label}</option>
            ))}
          </select>
        </div>
        <div className="min-w-0">
          <label className="field-label" htmlFor="fleet-transmission">Transmission</label>
          <select
            className="field"
            id="fleet-transmission"
            value={transmission}
            onChange={(event) => setTransmission(event.target.value as TransmissionFilter)}
          >
            <option value="all">All transmissions</option>
            <option value="Automatic">Automatic</option>
            <option value="Manual">Manual</option>
          </select>
        </div>
        <div className="min-w-0">
          <label className="field-label" htmlFor="fleet-location">Location</label>
          <select
            className="field"
            id="fleet-location"
            value={location}
            onChange={(event) => setLocation(event.target.value)}
          >
            <option value="all">All locations</option>
            {locations.map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
        </div>
        <div className="min-w-0">
          <label className="field-label" htmlFor="fleet-max-price">Max daily price (₦)</label>
          <input
            className="field"
            id="fleet-max-price"
            type="number"
            min="0"
            inputMode="numeric"
            placeholder="No limit"
            value={maximumPrice}
            onChange={(event) => setMaximumPrice(event.target.value)}
          />
        </div>
      </div>

      {loadError && (
        <p className="mt-4 rounded-lg bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-900" role="status">
          {loadError}
        </p>
      )}

      {visibleVehicles.length === 0 ? (
        <p className="mt-6 rounded-xl border border-slate-200 bg-white p-8 text-slate-600">
          No verified vehicles match those filters.
        </p>
      ) : (
        <div className="mt-6 grid min-w-0 grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {visibleVehicles.map((vehicle) => (
            <VehicleCard key={vehicle.id} vehicle={vehicle} />
          ))}
        </div>
      )}

      {!isSignedIn && (
        <div className="mt-8 flex flex-col items-start justify-between gap-5 rounded-2xl bg-[#0F172A] p-6 text-white sm:flex-row sm:items-center sm:p-8">
          <div>
            <h3 className="text-xl font-black">
              Sign up or log in to unlock all {totalCount} verified vehicles in our fleet
            </h3>
            <p className="mt-2 text-sm leading-6 text-slate-300">
              Create an account to see the full verified fleet and find a vehicle that fits your trip.
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap gap-3">
            <a className="primary-button" href="/register">Sign Up</a>
            <a className="inline-flex min-h-[48px] items-center rounded-lg border border-white/25 px-5 font-black text-white" href="/login">Log In</a>
          </div>
        </div>
      )}
    </div>
  );
}
