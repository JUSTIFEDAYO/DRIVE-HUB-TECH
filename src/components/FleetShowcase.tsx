"use client";

import { useState } from "react";
import type { VehicleRow } from "@/types/database";
import { formatNaira, formatZone } from "@/components/format";
import { VerificationBadge } from "@/components/VerificationBadge";
import { VehicleMediaGallery } from "@/components/VehicleMediaGallery";
import { getVehicleMediaUrls } from "@/lib/vehicle-media";

const categories = [
  ["all", "All Fleet"],
  ["standard_sedan", "Sedans"],
  ["executive_sedan", "Executive"],
  ["suv", "SUV"],
  ["luxury_suv", "Luxury"],
  ["escort_hilux", "Escort"],
] as const;

export function FleetShowcase({ vehicles }: { vehicles: VehicleRow[] }) {
  const [category, setCategory] = useState<string>("all");
  const shown = category === "all" ? vehicles : vehicles.filter((vehicle) => vehicle.category === category);

  return (
    <div>
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Fleet categories">
        {categories.map(([value, label]) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={category === value}
            onClick={() => setCategory(value)}
            className={`rounded-full px-4 py-2 text-sm font-extrabold ${category === value ? "bg-[#F59E0B] text-[#0F172A]" : "border border-slate-300 bg-white text-slate-700"}`}
          >
            {label}
          </button>
        ))}
      </div>
      {shown.length === 0 ? (
        <p className="mt-6 rounded-xl border border-slate-200 bg-white p-8 text-slate-600">
          No available vehicles match this category.
        </p>
      ) : (
        <div className="mt-6 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {shown.map((vehicle) => {
            const mediaUrls = getVehicleMediaUrls(vehicle.images, vehicle.image_url);
            return (
              <article key={vehicle.id} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                <div className="relative min-h-48 overflow-hidden bg-[linear-gradient(145deg,#1e293b,#0f172a)] text-white">
                  {mediaUrls.length > 0 ? (
                    <VehicleMediaGallery mediaUrls={mediaUrls} vehicleName={vehicle.name} />
                  ) : (
                    <div className="grid h-48 place-items-center text-center">
                      <div>
                        <div className="text-5xl" aria-hidden="true">â—†</div>
                        <div className="mt-2 text-xs font-black uppercase tracking-widest text-slate-300">{vehicle.category.replaceAll("_", " ")}</div>
                      </div>
                    </div>
                  )}
                </div>
                <div className="p-5">
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="text-lg font-black">{vehicle.name}</h3>
                    {vehicle.is_verified && <VerificationBadge label="Verified" compact />}
                  </div>
                  <p className="mt-2 text-sm text-slate-500">{formatZone(vehicle.home_zone)}</p>
                  <div className="mt-5 flex items-end justify-between border-t border-slate-100 pt-4">
                    <div>
                      <div className="text-xs text-slate-500">From / day</div>
                      <div className="text-xl font-black text-[#0F172A]">{formatNaira(Number(vehicle.daily_rate_kobo))}</div>
                    </div>
                    <a className="rounded-lg bg-[#F59E0B] px-4 py-2 text-sm font-black text-[#0F172A]" href={`/book?vehicle=${vehicle.id}&tier=${vehicle.allowed_tiers[0]}`}>
                      Quick Book
                    </a>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
