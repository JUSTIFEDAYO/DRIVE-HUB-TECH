import { NextResponse } from "next/server";
import { getStorageObjectPath, isRecord, isUuid, requireAdmin } from "@/app/api/admin/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  try {
    const { data: disputes, error } = await auth.admin
      .from("disputes")
      .select("*")
      .order("created_at", { ascending: false });
    if (error) {
      return NextResponse.json({ error: "Could not load disputes." }, { status: 500 });
    }

    const rows = disputes ?? [];
    const bookingIds = [...new Set(rows.map((item) => item.booking_id))];
    const participantIds = [
      ...new Set(rows.flatMap((item) => [item.opened_by, item.against_user_id])),
    ];
    const [bookingsResult, profilesResult, messagesResult] = await Promise.all([
      bookingIds.length
        ? auth.admin.from("bookings").select("*").in("id", bookingIds)
        : Promise.resolve({ data: [], error: null }),
      participantIds.length
        ? auth.admin
            .from("profiles")
            .select("id, email, role, business_name")
            .in("id", participantIds)
        : Promise.resolve({ data: [], error: null }),
      rows.length
        ? auth.admin
            .from("dispute_messages")
            .select("*")
            .in("dispute_id", rows.map((item) => item.id))
            .order("created_at", { ascending: true })
        : Promise.resolve({ data: [], error: null }),
    ]);

    if (bookingsResult.error || profilesResult.error || messagesResult.error) {
      return NextResponse.json({ error: "Could not load dispute details." }, { status: 500 });
    }

    const bookings = bookingsResult.data ?? [];
    const profiles = profilesResult.data ?? [];
    const messages = messagesResult.data ?? [];
    const disputesWithDetails = await Promise.all(
      rows.map(async (dispute) => ({
        ...dispute,
        booking: bookings.find((booking) => booking.id === dispute.booking_id) ?? null,
        openedBy: profiles.find((profile) => profile.id === dispute.opened_by) ?? null,
        againstUser: profiles.find((profile) => profile.id === dispute.against_user_id) ?? null,
        messages: await Promise.all(
          messages
            .filter((message) => message.dispute_id === dispute.id)
            .map(async (message) => {
              let evidenceSignedUrl: string | null = null;
              if (message.evidence_url) {
                if (/^https?:\/\//i.test(message.evidence_url)) {
                  evidenceSignedUrl = message.evidence_url;
                } else {
                  const path = getStorageObjectPath(message.evidence_url, "kyc-docs");
                  if (path?.startsWith(`${message.sender_id}/disputes/`)) {
                    const { data } = await auth.admin
                      .storage.from("kyc-docs")
                      .createSignedUrl(path, 300);
                    evidenceSignedUrl = data?.signedUrl ?? null;
                  }
                }
              }
              return { ...message, evidenceSignedUrl };
            }),
        ),
      })),
    );

    return NextResponse.json({ disputes: disputesWithDetails });
  } catch {
    return NextResponse.json({ error: "Could not load disputes." }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }

  if (
    !isRecord(body) ||
    !isUuid(body.disputeId) ||
    !["resolved_refund", "resolved_release"].includes(String(body.resolution))
  ) {
    return NextResponse.json({ error: "A valid dispute and resolution are required." }, { status: 400 });
  }
  const resolutionNote =
    typeof body.resolutionNote === "string" ? body.resolutionNote.trim() : "";
  if (resolutionNote.length < 5) {
    return NextResponse.json({ error: "A resolution note of at least five characters is required." }, { status: 400 });
  }

  try {
    const { data: dispute, error: disputeError } = await auth.admin
      .from("disputes")
      .select("*")
      .eq("id", body.disputeId)
      .maybeSingle();
    if (disputeError) {
      return NextResponse.json({ error: "Could not load the dispute." }, { status: 500 });
    }
    if (!dispute) return NextResponse.json({ error: "Dispute was not found." }, { status: 404 });
    if (dispute.status === "resolved_refund" || dispute.status === "resolved_release") {
      return NextResponse.json({ error: "This dispute has already been resolved." }, { status: 409 });
    }
    if (dispute.status !== "open" && dispute.status !== "under_review") {
      return NextResponse.json({ error: "This dispute cannot be resolved from its current status." }, { status: 409 });
    }

    if (body.resolution === "resolved_refund") {
      const { data: booking, error: bookingError } = await auth.admin
        .from("bookings")
        .select("id, total_kobo, payment_status, booking_reference, paystack_reference")
        .eq("id", dispute.booking_id)
        .maybeSingle();
      if (bookingError) {
        return NextResponse.json({ error: "Could not load the disputed booking." }, { status: 500 });
      }
      if (!booking || booking.payment_status !== "paid") {
        return NextResponse.json({ error: "Only paid bookings can be refunded." }, { status: 409 });
      }
      if (!Number.isSafeInteger(booking.total_kobo) || booking.total_kobo <= 0) {
        return NextResponse.json({ error: "The booking has no valid amount to refund." }, { status: 409 });
      }

      const reference = booking.paystack_reference || booking.booking_reference;
      const secret = process.env.PAYSTACK_SECRET_KEY;
      if (!secret) {
        return NextResponse.json({ error: "PAYSTACK_SECRET_KEY is not configured." }, { status: 500 });
      }
      const refundResponse = await fetch("https://api.paystack.co/refund", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${secret}`,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({ transaction: reference, amount: booking.total_kobo }),
        cache: "no-store",
      });
      const refundData: unknown = await refundResponse.json().catch(() => null);
      if (!refundResponse.ok || !isRecord(refundData) || refundData.status !== true) {
        const detail =
          isRecord(refundData) && typeof refundData.message === "string"
            ? refundData.message
            : "Paystack refund request failed.";
        return NextResponse.json({ error: detail }, { status: 502 });
      }

      const { data: updatedBooking, error: paymentUpdateError } = await auth.admin
        .from("bookings")
        .update({ payment_status: "refunded" })
        .eq("id", booking.id)
        .eq("payment_status", "paid")
        .select("id")
        .maybeSingle();
      if (paymentUpdateError || !updatedBooking) {
        return NextResponse.json(
          { error: "Paystack accepted the refund, but the booking payment status could not be updated. Reconcile this refund before retrying." },
          { status: 500 },
        );
      }
    } else {
      const { data: booking, error: bookingError } = await auth.admin
        .from("bookings")
        .select("id, vehicle_id, total_kobo")
        .eq("id", dispute.booking_id)
        .maybeSingle();
      if (bookingError) {
        return NextResponse.json({ error: "Could not load the disputed booking." }, { status: 500 });
      }
      if (!booking || !Number.isSafeInteger(booking.total_kobo) || booking.total_kobo <= 0) {
        return NextResponse.json({ error: "The booking has no valid amount to release." }, { status: 409 });
      }

      const { data: vehicle, error: vehicleError } = await auth.admin
        .from("vehicles")
        .select("partner_id")
        .eq("id", booking.vehicle_id)
        .maybeSingle();
      if (vehicleError) {
        return NextResponse.json({ error: "Could not find the booking's fleet partner." }, { status: 500 });
      }
      if (!vehicle) return NextResponse.json({ error: "The booking's vehicle was not found." }, { status: 404 });

      const releaseAmount = booking.total_kobo / 100;
      const { data: wallet, error: walletError } = await auth.admin
        .from("partner_wallets")
        .select("available_balance, pending_balance")
        .eq("partner_id", vehicle.partner_id)
        .maybeSingle();
      if (walletError) {
        return NextResponse.json({ error: "Could not load the partner wallet." }, { status: 500 });
      }
      if (!wallet || wallet.pending_balance < releaseAmount) {
        return NextResponse.json({ error: "The partner wallet does not contain enough pending funds for this release." }, { status: 409 });
      }

      const newAvailable = Number((wallet.available_balance + releaseAmount).toFixed(2));
      const newPending = Number((wallet.pending_balance - releaseAmount).toFixed(2));
      const { data: updatedWallet, error: walletUpdateError } = await auth.admin
        .from("partner_wallets")
        .update({
          available_balance: newAvailable,
          pending_balance: newPending,
          updated_at: new Date().toISOString(),
        })
        .eq("partner_id", vehicle.partner_id)
        .eq("available_balance", wallet.available_balance)
        .eq("pending_balance", wallet.pending_balance)
        .select("partner_id")
        .maybeSingle();

      if (walletUpdateError) {
        return NextResponse.json({ error: "Could not release the pending partner funds." }, { status: 500 });
      }
      if (!updatedWallet) {
        return NextResponse.json({ error: "Partner wallet changed during resolution. Reload and retry." }, { status: 409 });
      }

      const { data: updatedDispute, error: disputeUpdateError } = await auth.admin
        .from("disputes")
        .update({ status: "resolved_release", resolution_note: resolutionNote })
        .eq("id", dispute.id)
        .in("status", ["open", "under_review"])
        .select("id")
        .maybeSingle();
      if (disputeUpdateError || !updatedDispute) {
        const { data: rolledBack } = await auth.admin
          .from("partner_wallets")
          .update({
            available_balance: wallet.available_balance,
            pending_balance: wallet.pending_balance,
            updated_at: new Date().toISOString(),
          })
          .eq("partner_id", vehicle.partner_id)
          .eq("available_balance", newAvailable)
          .eq("pending_balance", newPending)
          .select("partner_id")
          .maybeSingle();
        return NextResponse.json(
          {
            error: rolledBack
              ? "Could not resolve the dispute; wallet changes were rolled back."
              : "Could not resolve the dispute, and wallet rollback was blocked by a concurrent change. Reconcile the partner wallet.",
          },
          { status: 500 },
        );
      }
      return NextResponse.json({ success: true, resolution: body.resolution });
    }

    const { data: updatedDispute, error: updateError } = await auth.admin
      .from("disputes")
      .update({ status: "resolved_refund", resolution_note: resolutionNote })
      .eq("id", dispute.id)
      .in("status", ["open", "under_review"])
      .select("id")
      .maybeSingle();
    if (updateError || !updatedDispute) {
      return NextResponse.json(
        { error: "Refund was processed, but the dispute record could not be resolved. Reconcile this case before retrying." },
        { status: 500 },
      );
    }
    return NextResponse.json({ success: true, resolution: body.resolution });
  } catch {
    return NextResponse.json({ error: "Could not resolve the dispute." }, { status: 500 });
  }
}
