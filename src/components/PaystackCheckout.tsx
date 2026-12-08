"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

declare global {
  interface Window {
    PaystackPop?: {
      setup: (options: {
        key: string;
        email: string;
        amount: number;
        ref: string;
        currency: "NGN";
        callback: (response: { reference: string }) => void;
        onClose: () => void;
      }) => { iframe: { open: () => void } };
    };
  }
}

export function PaystackCheckout({
  bookingId,
  reference,
  email,
  amountKobo,
  publicKey,
}: {
  bookingId: string;
  reference: string;
  email: string;
  amountKobo: number;
  publicKey: string;
}) {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (document.querySelector('script[data-paystack-inline="true"]')) {
      queueMicrotask(() => setReady(Boolean(window.PaystackPop)));
      return;
    }
    const script = document.createElement("script");
    script.src = "https://js.paystack.co/v1/inline.js";
    script.async = true;
    script.dataset.paystackInline = "true";
    script.onload = () => setReady(true);
    script.onerror = () => setError("Could not load Paystack checkout.");
    document.body.appendChild(script);
  }, []);

  async function pay() {
    setError("");
    if (!publicKey) {
      setError("Paystack public key is not configured.");
      return;
    }
    if (!window.PaystackPop) {
      setError("Paystack checkout is still loading.");
      return;
    }

    const handler = window.PaystackPop.setup({
      key: publicKey,
      email,
      amount: amountKobo,
      ref: reference,
      currency: "NGN",
      callback: async (response) => {
        setProcessing(true);
        try {
          const verification = await fetch("/api/paystack/verify", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ bookingId, reference: response.reference }),
          });
          const data = await verification.json();
          if (!verification.ok) throw new Error(data.error ?? "Payment verification failed.");
          router.push(`/bookings/${bookingId}`);
          router.refresh();
        } catch (verificationError) {
          setError(
            verificationError instanceof Error
              ? verificationError.message
              : "Payment verification failed.",
          );
          setProcessing(false);
        }
      },
      onClose: () => setProcessing(false),
    });
    handler.iframe.open();
  }

  return (
    <div>
      {error && <p className="mb-4 rounded-lg bg-red-50 px-4 py-3 text-sm font-bold text-red-700">{error}</p>}
      <button className="primary-button w-full" type="button" onClick={pay} disabled={!ready || processing}>
        {processing ? "Verifying Payment..." : ready ? "Pay Securely with Paystack" : "Loading Secure Checkout..."}
      </button>
    </div>
  );
}
