import { notFound } from "next/navigation";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import type { BookingRow, VehicleRow } from "@/types/database";
import { formatNaira, formatZone } from "@/components/format";
import { PaymentReturnVerification } from "@/components/PaymentReturnVerification";
import { ReceiptActions } from "@/components/ReceiptActions";

export const dynamic = "force-dynamic";

export default async function BookingConfirmationPage({
  params,
  searchParams,
}: {
  params: Promise<{ bookingId: string }>;
  searchParams: Promise<{ reference?: string | string[] }>;
}) {
  const [{ bookingId }, query] = await Promise.all([params, searchParams]);
  const paystackReference = Array.isArray(query.reference)
    ? query.reference[0] ?? ""
    : query.reference ?? "";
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

  const addons = Array.isArray(booking.addons)
    ? booking.addons.map(String)
    : [];
  const paymentPaid = booking.payment_status === "paid";
  const bookingStatusLabel = {
    pending: "Payment pending",
    confirmed: "Booking confirmed",
    in_progress: "Rental in progress",
    completed: "Rental completed",
    cancelled: "Booking cancelled",
  }[booking.status];

  return (
    <section className="min-h-[70vh] bg-[#F8FAFC] px-0 pt-8 pb-16 sm:pt-12">
      <div className="container-shell max-w-[900px]">
        <div className="min-w-0 max-w-full overflow-hidden rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8 md:p-10">
          <div className="flex flex-wrap items-start justify-between gap-5">
            <div className="min-w-0 max-w-full overflow-hidden">
              <p className="section-kicker">{bookingStatusLabel}</p>
              <h1 className="mt-2 max-w-full break-all font-mono text-base font-bold leading-snug tracking-tight sm:text-xl md:text-2xl">
                {booking.booking_reference}
              </h1>
            </div>
            <PaymentReturnVerification
              bookingId={booking.id}
              reference={paystackReference}
              initialStatus={booking.payment_status}
            />
          </div>

          <div className="mt-8 grid min-w-0 grid-cols-1 gap-5 border-y border-slate-200 py-7 sm:grid-cols-2">
            <div>
              <p className="text-xs font-bold uppercase text-slate-500">Vehicle</p>
              <p className="mt-1 text-lg font-black">{vehicle?.name ?? "Selected vehicle"}</p>
            </div>
            <div>
              <p className="text-xs font-bold uppercase text-slate-500">Plate number</p>
              <p className="mt-1 text-lg font-black">{vehicle?.plate_number ?? "Confirmed with fleet desk"}</p>
            </div>
            <div>
              <p className="text-xs font-bold uppercase text-slate-500">Route</p>
              <p className="mt-1 font-black">{formatZone(booking.pickup_zone)} → {formatZone(booking.dropoff_zone)}</p>
            </div>
            <div>
              <p className="text-xs font-bold uppercase text-slate-500">Dates</p>
              <p className="mt-1 font-black">{booking.start_date} → {booking.end_date}</p>
            </div>
          </div>

          <div className="mt-8">
            <h2 className="text-xl font-black">Receipt summary</h2>
            <div className="mt-4 space-y-3 text-sm">
              <div className="flex justify-between gap-4"><span className="min-w-0 text-slate-600">Customer</span><strong className="min-w-0 break-words text-right">{booking.customer_name}</strong></div>
              <div className="flex justify-between gap-4"><span className="min-w-0 text-slate-600">Duration</span><strong className="shrink-0">{booking.days_count} day{booking.days_count === 1 ? "" : "s"}</strong></div>
              <div className="flex justify-between gap-4"><span className="min-w-0 text-slate-600">Base rental</span><strong className="shrink-0">{formatNaira(Number(booking.subtotal_kobo))}</strong></div>
              {Number(booking.intercity_surcharge_kobo) > 0 && (
                <div className="flex justify-between gap-4"><span className="min-w-0 break-words text-slate-600">Akure–Ondo inter-city surcharge</span><strong className="shrink-0">{formatNaira(Number(booking.intercity_surcharge_kobo))}</strong></div>
              )}
              {Number(booking.addons_total_kobo) > 0 && (
                <div className="flex justify-between gap-4"><span className="min-w-0 break-words text-slate-600">Add-ons ({addons.join(", ")})</span><strong className="shrink-0">{formatNaira(Number(booking.addons_total_kobo))}</strong></div>
              )}
              <div className="flex items-end justify-between border-t border-slate-200 pt-4">
                <span className="font-black">{paymentPaid ? "Amount paid" : "Amount due"}</span>
                <strong className="text-3xl text-[#0F172A]">{formatNaira(Number(booking.total_kobo))}</strong>
              </div>
            </div>
          </div>

          <div className="mt-8 flex justify-end">
            <ReceiptActions />
          </div>
        </div>
      </div>
    </section>
  );
}
