import { BookingConfigurator } from "@/components/BookingConfigurator";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { ServiceTierType } from "@/types/pricing";
import type { VehicleRow } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function BookPage({
  searchParams,
}: {
  searchParams: Promise<{ tier?: string; vehicle?: string }>;
}) {
  const params = await searchParams;
  let vehicles: VehicleRow[] = [];
  try {
    const supabase = createSupabaseServerClient();
    const { data } = await supabase
      .from("vehicles")
      .select("*")
      .eq("is_verified", true)
      .eq("is_available", true)
      .order("daily_rate_kobo", { ascending: true });
    vehicles = (data as VehicleRow[] | null) ?? [];
  } catch {
    vehicles = [];
  }

  const tierValues: ServiceTierType[] = ["chauffeur", "self_drive", "escort_convoy"];
  const initialTier = tierValues.includes(params.tier as ServiceTierType)
    ? (params.tier as ServiceTierType)
    : "chauffeur";

  return (
    <section className="bg-[#F8FAFC] pt-8 pb-16 sm:pt-12">
      <div className="container-shell">
        <p className="section-kicker">Secure booking</p>
        <h1 className="mt-2 text-4xl font-black">Configure your mobility.</h1>
        <p className="mt-3 text-slate-600">Akure and Ondo City · Transparent integer-kobo pricing</p>
        <div className="mt-8">
          <BookingConfigurator
            vehicles={vehicles}
            initialVehicleId={params.vehicle ?? ""}
            initialTier={initialTier}
          />
        </div>
      </div>
    </section>
  );
}
