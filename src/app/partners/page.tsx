import { PartnerForm } from "@/components/PartnerForm";

export default function PartnersPage() {
  return (
    <section className="min-h-[70vh] bg-[#F8FAFC] pt-8 pb-16 sm:pt-12">
      <div className="container-shell grid grid-cols-1 gap-10 lg:grid-cols-[0.75fr_1.25fr]">
        <div>
          <p className="section-kicker">Fleet Partner Portal</p>
          <h1 className="mt-3 text-4xl font-black text-[#0F172A]">Grow with verified mobility demand.</h1>
          <p className="mt-5 leading-7 text-slate-600">
            Register a local vehicle partner business serving Akure or Ondo City.
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm md:p-8">
          <PartnerForm />
        </div>
      </div>
    </section>
  );
}
