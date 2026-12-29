import Link from "next/link";
import { PartnerForm } from "@/components/PartnerForm";
import { FleetSection } from "@/components/fleet/FleetSection";
import { VerificationBadge } from "@/components/VerificationBadge";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import type { VehicleRow } from "@/types/database";

export const dynamic = "force-dynamic";

const FALLBACK_HERO_IMAGE =
  "https://images.unsplash.com/photo-1549317661-bd32c8ce0db2?auto=format&fit=crop&w=1200&q=85";

const tiers = [
  {
    tier: "chauffeur",
    title: "Chauffeur-Driven",
    text: "Vetted drivers for airport runs, business travel, and executive daily movement.",
    highlight: "Vetted Chauffeur",
  },
  {
    tier: "self_drive",
    title: "Self-Drive",
    text: "Verified daily and weekly rentals for eligible and responsible drivers.",
    highlight: "10% off 7+ days",
  },
  {
    tier: "escort_convoy",
    title: "Escort & Convoy",
    text: "Coordinated security escort and GPS-monitored VIP convoy across Ondo State.",
    highlight: "Convoy Protocol",
  },
] as const;

export default async function HomePage() {
  let vehicles: VehicleRow[] = [];
  let verifiedVehicleCount = 0;
  try {
    const supabase = createSupabaseServerClient();
    const { data } = await supabase
      .from("vehicles")
      .select("*")
      .eq("is_verified", true)
      .eq("is_available", true)
      .order("created_at", { ascending: false });
    vehicles = (data as VehicleRow[] | null) ?? [];
    verifiedVehicleCount = vehicles.length;
  } catch {
    vehicles = [];
  }

  try {
    const supabase = createSupabaseAdminClient();
    const { count, error } = await supabase
      .from("vehicles")
      .select("id", { count: "exact", head: true })
      .eq("is_verified", true)
      .eq("is_available", true);
    if (!error && count !== null) verifiedVehicleCount = count;
  } catch {
    verifiedVehicleCount = vehicles.length;
  }

  const heroImageUrl = vehicles.find((v) => Boolean(v.image_url))?.image_url ?? FALLBACK_HERO_IMAGE;

  return (
    <>
      <section className="relative overflow-hidden bg-[#0F172A] text-white">
        <div className="absolute right-[-10%] top-[-30%] h-[500px] w-[500px] rounded-full bg-[#F59E0B]/10 blur-3xl" />
        <div className="container-shell relative grid min-w-0 grid-cols-1 items-center gap-10 py-16 md:min-h-[620px] md:grid-cols-[minmax(0,1.08fr)_minmax(0,0.92fr)] md:py-20">
          <div>
            <p className="text-sm font-black uppercase tracking-[0.18em] text-[#F59E0B]">
              Akure ↔ Ondo City Mobility
            </p>
            <h1 className="mt-5 max-w-3xl text-4xl font-black leading-[1.05] sm:text-5xl md:text-6xl lg:text-7xl">
              Move with confidence across Ondo State.
            </h1>
            <p className="mt-6 max-w-xl text-lg leading-8 text-slate-300">
              Premium chauffeur, self-drive, and protected convoy services for Alagbaka, Akure
              Airport, Ijapo, Oba Adesida, Yaba, Oka, UNIMED, and inter-city routes.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link className="primary-button" href="/book">
                Book Your Ride
              </Link>
              <Link
                className="inline-flex min-h-[48px] items-center rounded-lg border border-white/25 px-5 font-black text-white transition hover:border-[#F59E0B] hover:text-[#F59E0B]"
                href="#fleet"
              >
                Explore Fleet
              </Link>
            </div>
            <div className="mt-8 flex flex-wrap gap-3">
              <VerificationBadge label="Vetted Chauffeur" />
              <VerificationBadge label="Verified Fleet Partner" />
            </div>
          </div>

          <div className="space-y-4">
            <div className="relative overflow-hidden rounded-3xl border border-white/15 bg-slate-900 shadow-2xl">
              <img
                src={heroImageUrl}
                alt="Executive DriveHub vehicle available across Akure and Ondo City"
                className="h-56 w-full object-cover sm:h-64 lg:h-72"
              />
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0F172A]/80 via-transparent to-transparent" />
              <div className="absolute bottom-4 left-4 right-4 flex items-center justify-between gap-2 text-xs font-bold text-white">
                <span className="rounded-full bg-[#0F172A]/80 px-3 py-1 backdrop-blur">
                  Verified Executive Fleet
                </span>
                <span className="rounded-full bg-[#F59E0B] px-3 py-1 text-[#0F172A]">
                  {verifiedVehicleCount > 0 ? `${verifiedVehicleCount} Ready Now` : "Live Dispatch"}
                </span>
              </div>
            </div>

            <div className="rounded-3xl border border-white/10 bg-white/5 p-4 backdrop-blur-sm">
              <div className="rounded-2xl bg-white p-5 text-[#0F172A]">
                <p className="text-xs font-black uppercase tracking-[0.14em] text-slate-500">
                  Popular route
                </p>
                <div className="mt-3 flex items-center justify-between gap-3">
                  <div>
                    <div className="text-xs text-slate-500">Pickup</div>
                    <div className="mt-1 font-black">Akure Airport</div>
                  </div>
                  <div className="h-px flex-1 bg-[#F59E0B]" />
                  <div className="text-right">
                    <div className="text-xs text-slate-500">Dropoff</div>
                    <div className="mt-1 font-black">Ondo City</div>
                  </div>
                </div>
                <div className="mt-5 grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
                  <div className="rounded-xl bg-slate-100 p-3">
                    <strong>Akure</strong>
                    <br />
                    <span className="text-slate-500">Alagbaka · Ijapo</span>
                  </div>
                  <div className="rounded-xl bg-slate-100 p-3">
                    <strong>Ondo City</strong>
                    <br />
                    <span className="text-slate-500">Yaba · Oka · UNIMED</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section id="fleet" className="scroll-mt-24 bg-[#F8FAFC] py-20">
        <div className="container-shell">
          <div className="flex flex-wrap items-end justify-between gap-5">
            <div>
              <p className="section-kicker">Live fleet</p>
              <h2 className="mt-3 text-4xl font-black">Verified and available now.</h2>
            </div>
            <VerificationBadge label="Verified Fleet Partner" />
          </div>
          <div className="mt-8">
            <FleetSection
              initialVehicles={vehicles}
              totalCount={verifiedVehicleCount}
            />
          </div>
        </div>
      </section>

      <section id="services" className="scroll-mt-24 bg-white py-20">
        <div className="container-shell">
          <p className="section-kicker">Our services</p>
          <h2 className="mt-3 text-4xl font-black">A service tier for every movement.</h2>
          <div className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {tiers.map((item) => (
              <article key={item.tier} className="rounded-2xl border border-slate-200 p-6 shadow-sm">
                <span className="rounded-full bg-[#F59E0B]/15 px-3 py-1 text-xs font-black text-amber-800">
                  {item.highlight}
                </span>
                <h3 className="mt-5 text-2xl font-black">{item.title}</h3>
                <p className="mt-3 min-h-20 leading-7 text-slate-600">{item.text}</p>
                <Link
                  className="mt-5 inline-block font-black text-[#0F172A] underline decoration-[#F59E0B] decoration-2 underline-offset-4"
                  href={`/book?tier=${item.tier}`}
                >
                  Quick Book →
                </Link>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="bg-white py-16">
        <div className="container-shell grid gap-5 md:grid-cols-3">
          {[
            ["01", "Vetted chauffeurs", "Professionally screened drivers for secure executive travel."],
            ["02", "GPS-monitored convoy", "Protected movement protocols and route visibility."],
            ["03", "Transparent NGN pricing", "Live kobo-based pricing with clear daily, route, and add-on costs."],
          ].map(([number, title, text]) => (
            <div key={number} className="rounded-2xl bg-[#0F172A] p-6 text-white">
              <div className="text-sm font-black text-[#F59E0B]">{number}</div>
              <h3 className="mt-4 text-xl font-black">{title}</h3>
              <p className="mt-3 leading-7 text-slate-300">{text}</p>
            </div>
          ))}
        </div>
      </section>

      <section id="partners" className="scroll-mt-24 bg-[#F8FAFC] py-20">
        <div className="container-shell grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
          <div>
            <p className="section-kicker">Fleet partner onboarding</p>
            <h2 className="mt-3 text-4xl font-black">Put your vehicles to work locally.</h2>
            <p className="mt-5 leading-7 text-slate-600">
              Local car owners in Akure and Ondo City can register for fleet partner review.
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm md:p-8">
            <PartnerForm />
          </div>
        </div>
      </section>
    </>
  );
}
