"use client";

import Link from "next/link";
import type { VehicleRow } from "@/types/database";
import { formatNaira, formatZone } from "@/components/format";
import { VerificationBadge } from "@/components/VerificationBadge";
import { VehicleMediaGallery } from "@/components/VehicleMediaGallery";
import { getVehicleMediaUrls } from "@/lib/vehicle-media";

export function VehicleCard({ vehicle }: { vehicle: VehicleRow }) {
  const mediaUrls = getVehicleMediaUrls(vehicle.images, vehicle.image_url);

  return (
    <article className="min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="relative min-h-48 overflow-hidden bg-[linear-gradient(145deg,#1e293b,#0f172a)] text-white">
        {mediaUrls.length > 0 ? (
          <VehicleMediaGallery mediaUrls={mediaUrls} vehicleName={vehicle.name} />
        ) : (
          <div className="grid h-48 place-items-center text-center">
            <div>
              <div className="text-5xl" aria-hidden="true">â—†</div>
              <div className="mt-2 text-xs font-black uppercase tracking-widest text-slate-300">
                {vehicle.category.replaceAll("_", " ")}
              </div>
            </div>
          </div>
        )}
        {vehicle.is_verified && (
          <div className="absolute left-3 top-3">
            <VerificationBadge label="Verified" compact />
          </div>
        )}
      </div>
      <div className="p-5">
        <h3 className="break-words text-lg font-black">{vehicle.name}</h3>
        <p className="mt-2 break-words text-sm text-slate-500">
          {vehicle.location || formatZone(vehicle.home_zone)}
          {vehicle.transmission ? ` Â· ${vehicle.transmission}` : ""}
        </p>
        <div className="mt-5 flex flex-wrap items-end justify-between gap-3 border-t border-slate-100 pt-4">
          <div>
            <div className="text-xs text-slate-500">From / day</div>
            <div className="text-xl font-black text-[#0F172A]">
              {formatNaira(Number(vehicle.daily_rate_kobo))}
            </div>
          </div>
          <Link
            className="rounded-lg bg-[#F59E0B] px-4 py-2 text-sm font-black text-[#0F172A]"
            href={`/book?vehicle=${vehicle.id}&tier=${vehicle.allowed_tiers[0]}`}
          >
            Quick Book
          </Link>
        </div>
      </div>
    </article>
  );
}
