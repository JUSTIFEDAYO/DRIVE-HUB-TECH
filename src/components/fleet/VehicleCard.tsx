"use client";

import Image from "next/image";
import Link from "next/link";
import type { VehicleRow } from "@/types/database";
import { formatNaira, formatZone } from "@/components/format";
import { VerificationBadge } from "@/components/VerificationBadge";

function isUsableImageSource(value: string | null | undefined): value is string {
  if (!value) return false;
  if (value.startsWith("/")) return true;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

export function VehicleCard({ vehicle }: { vehicle: VehicleRow }) {
  const image = vehicle.images?.find(isUsableImageSource) ??
    (isUsableImageSource(vehicle.image_url) ? vehicle.image_url : null);

  return (
    <article className="min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="relative grid h-48 place-items-center overflow-hidden bg-[linear-gradient(145deg,#1e293b,#0f172a)] text-white">
        {image ? (
          <Image
            src={image}
            alt={vehicle.name}
            fill
            unoptimized
            sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
            className="object-cover"
          />
        ) : (
          <div className="text-center">
            <div className="text-5xl" aria-hidden="true">◆</div>
            <div className="mt-2 text-xs font-black uppercase tracking-widest text-slate-300">
              {vehicle.category.replaceAll("_", " ")}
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
          {vehicle.transmission ? ` · ${vehicle.transmission}` : ""}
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
