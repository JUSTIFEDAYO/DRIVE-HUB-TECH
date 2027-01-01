"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createAuthBrowserClient } from "@/app/(auth)/login/auth-client";
import { InactivityLogout } from "@/components/InactivityLogout";
import { FleetSection } from "@/components/fleet/FleetSection";
import { BroadcastFeed } from "@/components/BroadcastFeed";
import { KpiMetricCard } from "@/components/dashboard/DashboardWidgets";
import type {
  BookingRow,
  BroadcastMessageRow,
  DisputeMessageRow,
  DisputeRow,
  ProfileRow,
  ReviewRow,
  VehicleRow,
} from "@/types/database";

type MessageView = DisputeMessageRow & { signedEvidenceUrl: string | null };
type BookingView = BookingRow & {
  viewerId: string;
  vehicle: Pick<VehicleRow, "id" | "name" | "plate_number" | "caution_deposit"> | null;
  partnerProfileId: string | null;
  dispute: DisputeRow | null;
  messages: MessageView[];
  review: ReviewRow | null;
};

const EMPTY_VEHICLES: VehicleRow[] = [];

function formatKobo(amount: number) {
  return `₦${(amount / 100).toLocaleString("en-NG", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;
}

function formatNaira(amount: number) {
  return `₦${amount.toLocaleString("en-NG", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;
}

function statusStyle(status: string) {
  if (status === "paid" || status === "confirmed" || status === "completed") {
    return "bg-emerald-50 text-emerald-700 ring-emerald-200";
  }
  if (status === "failed" || status === "cancelled" || status === "refunded") {
    return "bg-rose-50 text-rose-700 ring-rose-200";
  }
  return "bg-amber-50 text-amber-800 ring-amber-200";
}

export default function DashboardClient() {
  const router = useRouter();
  const [bookings, setBookings] = useState<BookingView[]>([]);
  const [broadcasts, setBroadcasts] = useState<BroadcastMessageRow[]>([]);
  const [broadcastError, setBroadcastError] = useState("");
  const [profile, setProfile] = useState<ProfileRow | null>(null);
  const [userId, setUserId] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [kycBusy, setKycBusy] = useState(false);
  const [kycMessage, setKycMessage] = useState("");
  const [showKyc, setShowKyc] = useState(false);

  const loadDashboard = useCallback(async () => {
    setError("");
    setBroadcastError("");
    try {
      const supabase = createAuthBrowserClient();
      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();
      if (authError) throw new Error(authError.message);
      if (!user) {
        setUserId("");
        router.replace("/login?next=%2Fdashboard");
        return;
      }

      setUserId(user.id);
      const [{ data: profileRow, error: profileError }, { data: owned, error: ownedError }, broadcastResult] =
        await Promise.all([
          supabase.from("profiles").select("*").eq("id", user.id).maybeSingle(),
          supabase.from("bookings").select("*").eq("customer_id", user.id),
          supabase
            .from("broadcast_messages")
            .select("id, admin_id, audience, subject, body, recipient_count, created_at, expires_at")
            .in("audience", ["customers", "both", "all"])
            .or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`)
            .order("created_at", { ascending: false })
            .limit(20),
        ]);
      if (broadcastResult.error) {
        console.error("[customer/dashboard] Broadcast query failed:", broadcastResult.error.message);
        setBroadcasts([]);
        setBroadcastError("DriveHub updates could not be loaded.");
      } else {
        setBroadcasts((broadcastResult.data as BroadcastMessageRow[] | null) ?? []);
      }
      if (profileError) throw new Error(`Could not load your profile: ${profileError.message}`);
      if (ownedError) throw new Error(`Could not load your bookings: ${ownedError.message}`);

      let emailBookings: BookingRow[] = [];
      if (user.email) {
        const { data, error: emailError } = await supabase
          .from("bookings")
          .select("*")
          .ilike("customer_email", user.email);
        if (emailError) throw new Error(`Could not load bookings linked to your email: ${emailError.message}`);
        emailBookings = data ?? [];
      }

      const bookingRows = [
        ...new Map(
          [...(owned ?? []), ...emailBookings].map((booking) => [booking.id, booking]),
        ).values(),
      ].sort((a, b) => b.created_at.localeCompare(a.created_at));
      setProfile(profileRow);

      if (bookingRows.length === 0) {
        setBookings([]);
        return;
      }

      const bookingIds = bookingRows.map((booking) => booking.id);
      const vehicleIds = [...new Set(bookingRows.map((booking) => booking.vehicle_id))];
      const [vehicleResult, disputeResult, reviewResult] = await Promise.all([
        supabase.from("vehicles").select("*").in("id", vehicleIds),
        supabase.from("disputes").select("*").in("booking_id", bookingIds).order("created_at", { ascending: false }),
        supabase.from("reviews").select("*").in("booking_id", bookingIds),
      ]);
      if (vehicleResult.error) throw new Error(`Could not load vehicle details: ${vehicleResult.error.message}`);
      if (disputeResult.error) throw new Error(`Could not load dispute details: ${disputeResult.error.message}`);
      if (reviewResult.error) throw new Error(`Could not load reviews: ${reviewResult.error.message}`);

      const vehicles = vehicleResult.data ?? [];
      const partnerIds = [...new Set(vehicles.map((vehicle) => vehicle.partner_id))];
      const partnerResult = partnerIds.length
        ? await supabase.from("fleet_partners").select("id, profile_id").in("id", partnerIds)
        : { data: [], error: null };
      if (partnerResult.error) throw new Error(`Could not load vehicle partner details: ${partnerResult.error.message}`);

      const disputes = disputeResult.data ?? [];
      const reviews = reviewResult.data ?? [];
      const disputeIds = [...new Set(disputes.map((dispute) => dispute.id))];
      const messageResult = disputeIds.length
        ? await supabase
            .from("dispute_messages")
            .select("*")
            .in("dispute_id", disputeIds)
            .order("created_at", { ascending: true })
        : { data: [], error: null };
      if (messageResult.error) throw new Error(`Could not load dispute messages: ${messageResult.error.message}`);

      const messages = messageResult.data ?? [];
      const signedMessages = await Promise.all(
        messages.map(async (message) => {
          if (!message.evidence_url) return { ...message, signedEvidenceUrl: null };
          if (/^https?:\/\//i.test(message.evidence_url)) {
            return { ...message, signedEvidenceUrl: message.evidence_url };
          }
          const path = message.evidence_url.startsWith("kyc-docs/")
            ? message.evidence_url.slice("kyc-docs/".length)
            : message.evidence_url;
          const { data, error: signedError } = await supabase.storage
            .from("kyc-docs")
            .createSignedUrl(path, 300);
          if (signedError) throw new Error(`Could not open dispute evidence: ${signedError.message}`);
          return { ...message, signedEvidenceUrl: data.signedUrl };
        }),
      );

      setBookings(
        bookingRows.map((booking) => {
          const vehicle = vehicles.find((row) => row.id === booking.vehicle_id);
          const partner = partnerResult.data?.find((row) => row.id === vehicle?.partner_id);
          const dispute = disputes.find((row) => row.booking_id === booking.id) ?? null;
          return {
            ...booking,
            viewerId: user.id,
            vehicle: vehicle
              ? {
                  id: vehicle.id,
                  name: vehicle.name,
                  plate_number: vehicle.plate_number,
                  caution_deposit: vehicle.caution_deposit,
                }
              : null,
            partnerProfileId: partner?.profile_id ?? null,
            dispute,
            messages: dispute
              ? signedMessages.filter((message) => message.dispute_id === dispute.id)
              : [],
            review: reviews.find((review) => review.booking_id === booking.id) ?? null,
          };
        }),
      );
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Could not load your dashboard.");
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    let active = true;
    async function load() {
      await Promise.resolve();
      if (active) await loadDashboard();
    }
    void load();
    return () => {
      active = false;
    };
  }, [loadDashboard]);

  useEffect(() => {
    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") void loadDashboard();
    };
    const refreshAfterBooking = () => void loadDashboard();
    window.addEventListener("focus", refreshWhenVisible);
    window.addEventListener("drivehub:booking-created", refreshAfterBooking);
    document.addEventListener("visibilitychange", refreshWhenVisible);
    const interval = window.setInterval(refreshWhenVisible, 30_000);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", refreshWhenVisible);
      window.removeEventListener("drivehub:booking-created", refreshAfterBooking);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, [loadDashboard]);

  async function uploadKyc(file: File | undefined) {
    if (!file || !userId) return;
    setKycBusy(true);
    setKycMessage("");
    try {
      const supabase = createAuthBrowserClient();
      const extension = file.name.split(".").pop()?.toLowerCase().replace(/[^a-z0-9]/g, "") || "bin";
      const path = `${userId}/${Date.now()}-${crypto.randomUUID()}.${extension}`;
      const { error: uploadError } = await supabase.storage
        .from("kyc-docs")
        .upload(path, file, { contentType: file.type || "application/octet-stream", upsert: false });
      if (uploadError) throw new Error(`Driver's license upload failed: ${uploadError.message}`);

      const update: { kyc_doc_url: string; verification_status?: "pending" } = {
        kyc_doc_url: `kyc-docs/${path}`,
      };
      if (profile?.verification_status !== "verified") update.verification_status = "pending";
      const { error: updateError } = await supabase.from("profiles").update(update).eq("id", userId);
      if (updateError) {
        await supabase.storage.from("kyc-docs").remove([path]);
        throw new Error(`Your profile could not be updated: ${updateError.message}`);
      }
      setKycMessage(
        profile?.verification_status === "verified"
          ? "Your license was uploaded. Your existing verification remains active."
          : "Driver's license uploaded. Self-drive verification is pending review.",
      );
      await loadDashboard();
    } catch (uploadError) {
      setKycMessage(uploadError instanceof Error ? uploadError.message : "Driver's license upload failed.");
    } finally {
      setKycBusy(false);
    }
  }

  async function uploadEvidence(file: File) {
    const extension = file.name.split(".").pop()?.toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
    const path = `${userId}/disputes/${Date.now()}-${crypto.randomUUID()}.${extension}`;
    const { error: uploadError } = await createAuthBrowserClient()
      .storage.from("kyc-docs")
      .upload(path, file, { contentType: file.type || "application/octet-stream" });
    if (uploadError) throw new Error(`Evidence upload failed: ${uploadError.message}`);
    return path;
  }

  async function openDispute(booking: BookingView, reason: string, evidence?: File) {
    if (!booking.partnerProfileId) {
      throw new Error("This booking's fleet partner is not linked to a profile. Please contact support.");
    }
    const supabase = createAuthBrowserClient();
    const { data: dispute, error: disputeError } = await supabase
      .from("disputes")
      .insert({
        booking_id: booking.id,
        opened_by: userId,
        against_user_id: booking.partnerProfileId,
        reason,
        status: "open",
      })
      .select("*")
      .single();
    if (disputeError || !dispute) {
      throw new Error(`Could not open dispute: ${disputeError?.message ?? "No dispute record returned."}`);
    }

    let evidencePath: string | null = null;
    try {
      if (evidence) evidencePath = await uploadEvidence(evidence);
      const { error: messageError } = await supabase.from("dispute_messages").insert({
        dispute_id: dispute.id,
        sender_id: userId,
        message: reason,
        evidence_url: evidencePath,
      });
      if (messageError) throw new Error(`Dispute opened, but the first message failed: ${messageError.message}`);
    } catch (submitError) {
      if (evidencePath) await supabase.storage.from("kyc-docs").remove([evidencePath]);
      await loadDashboard();
      throw submitError;
    }
    await loadDashboard();
  }

  async function sendDisputeMessage(booking: BookingView, message: string, evidence?: File) {
    if (!booking.dispute) throw new Error("No open dispute was found for this booking.");
    const supabase = createAuthBrowserClient();
    const evidencePath = evidence ? await uploadEvidence(evidence) : null;
    const { error: messageError } = await supabase.from("dispute_messages").insert({
      dispute_id: booking.dispute.id,
      sender_id: userId,
      message,
      evidence_url: evidencePath,
    });
    if (messageError) {
      if (evidencePath) await supabase.storage.from("kyc-docs").remove([evidencePath]);
      throw new Error(`Could not send your message: ${messageError.message}`);
    }
    await loadDashboard();
  }

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-10 sm:px-6 lg:px-8">
      {userId && profile !== null && profile.role !== "admin" && <InactivityLogout />}
      <div className="mx-auto max-w-6xl">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-sm font-bold uppercase tracking-[0.18em] text-amber-600">DriveHub</p>
            <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">Your dashboard</h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">
              Track your bookings, payment status, self-drive verification, and support conversations.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link href="/book" className="rounded-xl bg-amber-500 px-5 py-3 text-sm font-bold text-slate-950 transition hover:bg-amber-400">
              Book a vehicle
            </Link>
            {profile?.verification_status === "verified" ? (
              <span className="inline-flex items-center rounded-xl bg-emerald-50 px-4 py-3 text-sm font-bold text-emerald-800 ring-1 ring-emerald-200">
                Self-drive verified
              </span>
            ) : (
              <button
                type="button"
                onClick={() => setShowKyc((visible) => !visible)}
                aria-expanded={showKyc}
                aria-controls="self-drive-verification"
                className="rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-bold text-slate-800 hover:bg-slate-50"
              >
                {showKyc ? "Hide verification" : "Self-drive verification"}
              </button>
            )}
            <a href="#customer-support" className="rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-bold text-slate-800 hover:bg-slate-50">
              Dispute / Help & Support
            </a>
          </div>
        </div>

        <section className="mb-8">
          <BroadcastFeed broadcasts={broadcasts} />
          {broadcastError && <p className="mt-2 text-sm font-semibold text-rose-700" role="status">{broadcastError}</p>}
        </section>

        <section className="mb-8">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 className="text-2xl font-bold text-slate-900">Live fleet</h2>
              <p className="mt-1 text-sm text-slate-700">Browse approved vehicles currently listed on DriveHub.</p>
            </div>
            <Link href="/book" className="font-bold text-amber-800 underline hover:text-amber-900">Book a vehicle</Link>
          </div>
          <FleetSection initialVehicles={EMPTY_VEHICLES} totalCount={0} />
        </section>

        {profile?.verification_status !== "verified" && showKyc && (
        <section id="self-drive-verification" className="mb-8 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="max-w-2xl">
              <h2 className="text-lg font-bold text-slate-900">Self-drive verification</h2>
              <p className="mt-1 text-sm leading-6 text-slate-600">
                Upload a clear photo or PDF of your driver&apos;s license. Our team will review it before self-drive bookings are confirmed.
              </p>
            </div>
            <div className="flex shrink-0 flex-col items-start gap-2 sm:items-end">
              <span className={`rounded-full px-3 py-1 text-xs font-bold ring-1 ${statusStyle(profile?.verification_status ?? "unverified")}`}>
                {profile?.verification_status ?? "Loading verification"}
              </span>
              <label className="cursor-pointer rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50">
                {kycBusy ? "Uploading..." : "Upload driver's license"}
                <input
                  type="file"
                  accept="image/*,.pdf"
                  className="sr-only"
                  disabled={kycBusy || loading}
                  onChange={(event) => {
                    void uploadKyc(event.currentTarget.files?.[0]);
                    event.currentTarget.value = "";
                  }}
                />
              </label>
            </div>
          </div>
          {kycMessage && <p className="mt-4 break-words text-sm text-slate-700" role="status">{kycMessage}</p>}
        </section>
        )}

        <section id="customer-support" className="mb-8 scroll-mt-24 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <h2 className="text-xl font-bold text-slate-900">Dispute / Help &amp; Support</h2>
          <p className="mt-1 text-sm leading-6 text-slate-600">
            Choose a booking to send Admin a dispute or support message. Replies appear in that booking&apos;s conversation.
          </p>
          {bookings.length > 0 ? (
            <div className="mt-4 flex flex-wrap gap-2">
              {bookings.map((booking) => (
                <a key={booking.id} href={`#support-${booking.id}`} className="rounded-xl border border-slate-300 px-3 py-2 text-sm font-bold text-slate-800 hover:bg-slate-50">
                  {booking.booking_reference}
                </a>
              ))}
            </div>
          ) : (
            <p className="mt-4 text-sm text-slate-600">Once you have a booking, its support form will appear here.</p>
          )}
        </section>

        <section id="bookings" className="scroll-mt-24">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-2xl font-bold text-slate-900">Your bookings</h2>
            <span className="text-sm text-slate-500">{bookings.length} booking{bookings.length === 1 ? "" : "s"}</span>
          </div>

          {error && (
            <div className="mb-5 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800" role="alert">
              {error}
              <button onClick={() => void loadDashboard()} className="ml-3 font-bold underline">Try again</button>
            </div>
          )}
          {loading && <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-slate-600">Loading your bookings…</div>}
          {!loading && !error && bookings.length === 0 && (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center">
              <p className="font-semibold text-slate-800">No bookings found yet.</p>
              <Link href="/book" className="mt-3 inline-flex font-bold text-amber-700 hover:text-amber-800">Explore available vehicles</Link>
            </div>
          )}

          <div className="space-y-5">
            {bookings.map((booking) => (
              <BookingCard
                key={booking.id}
                booking={booking}
                onOpenDispute={openDispute}
                onSendMessage={sendDisputeMessage}
                onReviewSubmitted={loadDashboard}
              />
            ))}
          </div>
        </section>
      </div>
    </main>
  );
}

function BookingCard({
  booking,
  onOpenDispute,
  onSendMessage,
  onReviewSubmitted,
}: {
  booking: BookingView;
  onOpenDispute: (booking: BookingView, reason: string, evidence?: File) => Promise<void>;
  onSendMessage: (booking: BookingView, message: string, evidence?: File) => Promise<void>;
  onReviewSubmitted: () => Promise<void>;
}) {
  const [reason, setReason] = useState("");
  const [message, setMessage] = useState("");
  const [evidence, setEvidence] = useState<File>();
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState("");
  const [rating, setRating] = useState(5);
  const [reviewComment, setReviewComment] = useState("");
  const [reviewBusy, setReviewBusy] = useState(false);

  async function submitReview(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setReviewBusy(true);
    setFormError("");
    try {
      const supabase = createAuthBrowserClient();
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      if (!token) throw new Error("Please sign in again.");
      const response = await fetch("/api/bookings/reviews", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          bookingId: booking.id,
          rating,
          comment: reviewComment,
        }),
      });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(payload.error ?? "Could not submit review.");
      await onReviewSubmitted();
    } catch (reviewError) {
      setFormError(reviewError instanceof Error ? reviewError.message : "Could not submit review.");
    } finally {
      setReviewBusy(false);
    }
  }

  async function submit(action: "open" | "reply") {
    const text = (action === "open" ? reason : message).trim();
    if (text.length < 5) {
      setFormError("Please enter at least five characters.");
      return;
    }
    setBusy(true);
    setFormError("");
    try {
      if (action === "open") await onOpenDispute(booking, text, evidence);
      else await onSendMessage(booking, text, evidence);
      if (action === "open") setReason("");
      else setMessage("");
      setEvidence(undefined);
    } catch (submitError) {
      setFormError(submitError instanceof Error ? submitError.message : "Your request could not be completed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <article className="min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="border-b border-slate-100 p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Booking reference</p>
            <p className="mt-1 max-w-full break-all font-mono text-base font-bold tracking-tight text-slate-900 sm:text-lg">
              {booking.booking_reference}
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
            <span className={`rounded-full px-3 py-1 text-xs font-bold ring-1 ${statusStyle(booking.payment_status)}`}>
              Payment: {booking.payment_status}
            </span>
            <span className={`rounded-full px-3 py-1 text-xs font-bold ring-1 ${statusStyle(booking.status)}`}>
              {booking.status.replaceAll("_", " ")}
            </span>
            <a
              href={`#support-${booking.id}`}
              className="rounded-full border border-slate-300 px-3 py-1 text-xs font-bold text-slate-800 hover:bg-slate-50"
            >
              Dispute / Support
            </a>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Detail label="Vehicle" value={booking.vehicle?.name ?? "Vehicle details unavailable"} />
          <Detail label="Plate number" value={booking.vehicle?.plate_number ?? "—"} />
          <Detail label="Service" value={booking.service_tier.replaceAll("_", " ")} />
          <Detail label="Route" value={`${booking.pickup_zone.replaceAll("_", " ")} → ${booking.dropoff_zone.replaceAll("_", " ")}`} />
          <Detail label="Trip dates" value={`${booking.start_date} – ${booking.end_date}`} />
          <Detail label="Duration" value={`${booking.days_count} day${booking.days_count === 1 ? "" : "s"}`} />
        </div>

        <div className="mt-5 grid grid-cols-1 gap-3 rounded-xl bg-slate-50 p-4 sm:grid-cols-2">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Rental and add-ons</p>
            <p className="mt-1 font-bold text-slate-900">{formatKobo(booking.total_kobo)}</p>
            <p className="mt-1 text-xs text-slate-500">Rental subtotal {formatKobo(booking.subtotal_kobo)} · add-ons {formatKobo(booking.addons_total_kobo)}</p>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Caution deposit</p>
            <p className="mt-1 font-bold text-slate-900">{booking.vehicle ? formatNaira(booking.vehicle.caution_deposit) : "—"}</p>
            <p className="mt-1 text-xs font-bold capitalize text-slate-600">
              Status: {booking.deposit_status}
            </p>
            {booking.deposit_status === "held" && (
              <p className="mt-1 text-xs text-slate-500">Auto-release 24 hours after a completed trip with no open dispute.</p>
            )}
          </div>
        </div>
      </div>

      <div id={`support-${booking.id}`} className="scroll-mt-24 p-5 sm:p-6">
        {booking.status === "completed" && (
          <div className="mb-5 rounded-xl border border-slate-200 bg-slate-50 p-4">
            {booking.review ? (
              <div>
                <h3 className="font-bold text-slate-900">Your trip review</h3>
                <p className="mt-2 text-lg tracking-widest text-amber-500" aria-label={`${booking.review.rating} out of 5 stars`}>
                  {"★".repeat(booking.review.rating)}{"☆".repeat(5 - booking.review.rating)}
                </p>
                {booking.review.comment && (
                  <p className="mt-2 whitespace-pre-wrap text-sm text-slate-700">{booking.review.comment}</p>
                )}
              </div>
            ) : (
              <form onSubmit={submitReview} className="space-y-3">
                <h3 className="font-bold text-slate-900">Review your completed trip</h3>
                <fieldset>
                  <legend className="sr-only">Rating</legend>
                  <div className="flex gap-1" role="radiogroup" aria-label="Rating out of 5 stars">
                    {[1, 2, 3, 4, 5].map((value) => (
                      <button
                        key={value}
                        type="button"
                        role="radio"
                        aria-checked={rating === value}
                        onClick={() => setRating(value)}
                        className={`text-2xl ${value <= rating ? "text-amber-500" : "text-slate-300"}`}
                        aria-label={`${value} star${value === 1 ? "" : "s"}`}
                      >
                        ★
                      </button>
                    ))}
                  </div>
                </fieldset>
                <label className="block">
                  <span className="sr-only">Review comment</span>
                  <textarea
                    value={reviewComment}
                    onChange={(event) => setReviewComment(event.target.value)}
                    maxLength={2000}
                    rows={3}
                    className="w-full resize-y rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
                    placeholder="Tell us about your trip (optional)"
                  />
                </label>
                {formError && <p className="text-sm font-semibold text-rose-700">{formError}</p>}
                <button
                  type="submit"
                  disabled={reviewBusy}
                  className="rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-60"
                >
                  {reviewBusy ? "Submitting…" : "Submit review"}
                </button>
              </form>
            )}
          </div>
        )}
        {booking.dispute ? (
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-bold text-slate-900">Support conversation</h3>
              <span className={`rounded-full px-3 py-1 text-xs font-bold ring-1 ${statusStyle(booking.dispute.status)}`}>
                {booking.dispute.status.replaceAll("_", " ")}
              </span>
            </div>
            <div className="mt-4 space-y-3">
              {booking.messages.map((item) => (
                <div key={item.id} className="rounded-xl bg-slate-50 p-3">
                  <p className="whitespace-pre-wrap break-words text-sm text-slate-800">{item.message}</p>
                  {item.signedEvidenceUrl && (
                    <a href={item.signedEvidenceUrl} target="_blank" rel="noreferrer" className="mt-2 inline-flex text-sm font-semibold text-amber-700 underline">
                      View attached evidence
                    </a>
                  )}
                  <p className="mt-2 text-xs text-slate-500">
                    {item.sender_id === booking.viewerId ? "You" : item.sender_role === "admin" ? "Admin" : item.sender_role === "partner" ? "Partner" : "Support"} · {new Date(item.created_at).toLocaleString()}
                  </p>
                </div>
              ))}
            </div>
            {(booking.dispute.status === "resolved_refund" || booking.dispute.status === "resolved_release") && (
              <p className="mt-4 text-sm text-slate-600">
                This dispute has been resolved{booking.dispute.resolution_note ? `: ${booking.dispute.resolution_note}` : "."} You can still message Admin about this booking.
              </p>
            )}
            <form className="mt-4 space-y-3" onSubmit={(event) => { event.preventDefault(); void submit("reply"); }}>
              <label className="block text-sm font-semibold text-slate-800" htmlFor={`reply-${booking.id}`}>Message Admin about this booking</label>
              <textarea
                id={`reply-${booking.id}`}
                value={message}
                onChange={(event) => setMessage(event.target.value)}
                rows={3}
                maxLength={2000}
                className="w-full resize-y rounded-xl border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-100"
                placeholder="Share an update or ask Admin a question."
              />
              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="text-sm font-semibold text-slate-700">
                  Attach evidence
                  <input type="file" accept="image/*,.pdf" className="mt-1 block max-w-full text-xs" onChange={(event) => setEvidence(event.currentTarget.files?.[0])} />
                </label>
                <button disabled={busy} className="rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-60">
                  {busy ? "Sending..." : "Send message to Admin"}
                </button>
              </div>
            </form>
          </div>
        ) : (
          <form className="space-y-3" onSubmit={(event) => { event.preventDefault(); void submit("open"); }}>
            <div>
              <h3 className="font-bold text-slate-900">Message Admin about this booking</h3>
              <p className="mt-1 text-sm text-slate-600">Your message opens a support conversation that Admin can view and reply to.</p>
            </div>
            <textarea
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              rows={3}
              maxLength={2000}
              className="w-full resize-y rounded-xl border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-100"
              placeholder="Describe the issue…"
              aria-label="Describe the issue"
            />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="text-sm font-semibold text-slate-700">
                Attach photo or document
                <input type="file" accept="image/*,.pdf" className="mt-1 block max-w-full text-xs" onChange={(event) => setEvidence(event.currentTarget.files?.[0])} />
              </label>
              <button disabled={busy} className="rounded-xl bg-amber-500 px-4 py-2.5 text-sm font-bold text-slate-950 disabled:opacity-60">
                {busy ? "Sending…" : "Send message to Admin"}
              </button>
            </div>
          </form>
        )}
        {formError && <p className="mt-3 break-words text-sm text-rose-700" role="alert">{formError}</p>}
      </div>
    </article>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p>
      <p className="mt-1 break-words text-sm font-semibold capitalize text-slate-800">{value}</p>
    </div>
  );
}
