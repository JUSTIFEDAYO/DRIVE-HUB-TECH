"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { VerificationBadge } from "@/components/VerificationBadge";
import type { PaymentStatus } from "@/types/database";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function PaymentReturnVerification({
  bookingId,
  reference,
  initialStatus,
}: {
  bookingId: string;
  reference: string;
  initialStatus: PaymentStatus;
}) {
  const router = useRouter();
  const [paymentStatus, setPaymentStatus] = useState(initialStatus);
  const [error, setError] = useState("");

  useEffect(() => {
    if (initialStatus !== "unpaid" || !reference) return;

    let active = true;
    async function verifyPayment() {
      try {
        const response = await fetch("/api/paystack/verify", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ bookingId, reference }),
        });
        const result: unknown = await response.json();
        if (!response.ok) {
          const message =
            isRecord(result) && typeof result.error === "string"
              ? result.error
              : "Payment verification failed.";
          throw new Error(message);
        }
        if (!isRecord(result) || result.paymentStatus !== "paid") {
          throw new Error("Paystack has not confirmed this payment.");
        }

        if (active) {
          setPaymentStatus("paid");
          router.refresh();
        }
      } catch (verificationError) {
        if (active) {
          setError(
            verificationError instanceof Error
              ? verificationError.message
              : "Payment verification failed.",
          );
        }
      }
    }

    void verifyPayment();
    return () => {
      active = false;
    };
  }, [bookingId, initialStatus, reference, router]);

  return (
    <div className="flex flex-col items-start gap-2">
      {paymentStatus === "paid" ? (
        <VerificationBadge label="Payment Confirmed" />
      ) : (
        <span className="shrink-0 rounded-full bg-amber-100 px-3 py-1.5 text-xs font-black text-amber-800">
          {paymentStatus === "unpaid" ? "Payment Pending" : `Payment ${paymentStatus}`}
        </span>
      )}
      {error && <p className="max-w-sm text-sm font-semibold text-red-700" role="alert">{error}</p>}
    </div>
  );
}
