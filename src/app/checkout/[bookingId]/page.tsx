import { notFound } from "next/navigation";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import type { BookingRow, VehicleRow } from "@/types/database";
import { formatNaira, formatZone } from "@/components/format";
import { VerificationBadge } from "@/components/VerificationBadge";
import { PaystackCheckout } from "@/components/PaystackCheckout";

export const dynamic = "force-dynamic";

export default async function CheckoutPage({
  params,
}: {
  params: Promise<{ bookingId: string }>;
}) {
  const { bookingId } = await params;
  let booking: BookingRow | null = null;
  let vehicle: VehicleRow | null = null;

  try {
    const supabase = createSupabaseAdminClient();
    const { data: bookingData, error } = await supabase
      .from("bookings")
      .select("*")
      .eq("id", bookingId)
      .maybeSingle();
    if (!error) booking = bookingData as BookingRow | null;

    if (booking) {
      const { data: vehicleData } = await supabase
        .from("vehicles")
        .select("*")
        .eq("id", booking.vehicle_id)
        .maybeSingle();
      vehicle = (vehicleData as VehicleRow | null) ?? null;
    }
  } catch {
    notFound();
  }

  if (!booking) notFound();

  return (
    <section className="min-h-[70vh] bg-[#F8FAFC] pt-8 pb-16 sm:pt-12">
      <div className="container-shell max-w-[1000px]">
        <p className="section-kicker">Secure checkout</p>
        <h1 className="mt-2 text-4xl font-black">Review and pay.</h1>
        <div className="mt-8 grid min-w-0 grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
          <div className="min-w-0 max-w-full overflow-hidden rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 max-w-full overflow-hidden">
                <p className="text-xs font-black uppercase tracking-widest text-slate-500">Booking reference</p>
                <h2 className="mt-1 max-w-full break-all font-mono text-base font-bold leading-snug tracking-tight sm:text-xl md:text-2xl">
                  {booking.booking_reference}
                </h2>
              </div>
              <div className="shrink-0">
                <VerificationBadge label="Pending Payment" />
              </div>
            </div>

            <div className="mt-6 grid grid-cols-1 gap-5 border-t border-slate-100 pt-6 sm:grid-cols-2">
              <div>
                <p className="text-xs font-bold text-slate-500">Vehicle</p>
                <p className="mt-1 font-black">{vehicle?.name ?? "Selected vehicle"}</p>
              </div>
              <div>
                <p className="text-xs font-bold text-slate-500">Customer</p>
                <p className="mt-1 font-black">{booking.customer_name}</p>
              </div>
              <div>
                <p className="text-xs font-bold text-slate-500">Pickup</p>
                <p className="mt-1 font-black">{formatZone(booking.pickup_zone)}</p>
              </div>
              <div>
                <p className="text-xs font-bold text-slate-500">Dropoff</p>
                <p className="mt-1 font-black">{formatZone(booking.dropoff_zone)}</p>
              </div>
              <div>
                <p className="text-xs font-bold text-slate-500">Dates</p>
                <p className="mt-1 font-black">{booking.start_date} → {booking.end_date}</p>
              </div>
              <div>
                <p className="text-xs font-bold text-slate-500">Duration</p>
                <p className="mt-1 font-black">{booking.days_count} day{booking.days_count === 1 ? "" : "s"}</p>
              </div>
            </div>
          </div>

          <aside className="h-fit min-w-0 max-w-full rounded-2xl bg-[#0F172A] p-5 text-white sm:p-6">
            <h2 className="font-black">Itemized summary</h2>
            <div className="mt-5 space-y-3 text-sm">
              <div className="flex justify-between gap-4"><span className="min-w-0 text-slate-300">Base rental</span><strong className="shrink-0">{formatNaira(Number(booking.subtotal_kobo))}</strong></div>
              {Number(booking.intercity_surcharge_kobo) > 0 && (
                <div className="flex justify-between gap-4"><span className="min-w-0 break-words text-slate-300">Inter-city surcharge</span><strong className="shrink-0">{formatNaira(Number(booking.intercity_surcharge_kobo))}</strong></div>
              )}
              {Number(booking.addons_total_kobo) > 0 && (
                <div className="flex justify-between gap-4"><span className="min-w-0 text-slate-300">Add-ons</span><strong className="shrink-0">{formatNaira(Number(booking.addons_total_kobo))}</strong></div>
              )}
              {Number(booking.chauffeur_fee_kobo) > 0 && (
                <div className="flex justify-between gap-4">
                  <span className="min-w-0 break-words text-slate-300">Chauffeur service ({booking.days_count} days)</span>
                  <strong className="shrink-0">{formatNaira(Number(booking.chauffeur_fee_kobo))}</strong>
                </div>
              )}
              {Number(booking.promo_discount_kobo) > 0 && (
                <div className="flex justify-between gap-4">
                  <span className="min-w-0 break-words text-emerald-300">Promo {booking.promo_code ?? ""}</span>
                  <strong className="shrink-0 text-emerald-300">-{formatNaira(Number(booking.promo_discount_kobo))}</strong>
                </div>
              )}
              <div className="flex items-end justify-between border-t border-white/15 pt-4">
                <span className="text-slate-300">Total</span>
                <strong className="text-3xl">{formatNaira(Number(booking.total_kobo))}</strong>
              </div>
              {vehicle && Number(vehicle.caution_deposit ?? 0) > 0 && (
                <div className="mt-4 rounded-xl border border-white/10 bg-white/5 p-3">
                  <div className="flex justify-between gap-3">
                    <span className="text-slate-300">Refundable caution deposit</span>
                    <strong>{formatNaira(Math.round(Number(vehicle.caution_deposit) * 100))}</strong>
                  </div>
                  <p className="mt-2 text-xs leading-5 text-slate-400">
                    The deposit is held separately and is automatically released 24 hours after trip completion, unless an open dispute or damage claim requires further review.
                  </p>
                </div>
              )}
            </div>
            {booking.status === "pending" && booking.payment_status === "unpaid" && booking.paystack_reference ? (
              <div className="mt-6">
                <PaystackCheckout
                  bookingId={booking.id}
                />
              </div>
            ) : booking.payment_status === "paid" ? (
              <p className="mt-6 rounded-lg bg-emerald-500/15 px-4 py-3 text-sm font-bold text-emerald-200">
                Payment has been received for this booking.
              </p>
            ) : (
              <p className="mt-6 rounded-lg bg-amber-500/15 px-4 py-3 text-sm font-bold text-amber-100">
                This booking is not available for payment.
              </p>
            )}
          </aside>
        </div>
      </div>
    </section>
  );
}
