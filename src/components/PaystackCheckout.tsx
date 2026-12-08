"use client";

import { FormEvent, useState } from "react";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function PaystackCheckout({ bookingId }: { bookingId: string }) {
  const [isPaying, setIsPaying] = useState(false);
  const [error, setError] = useState("");

  async function pay(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsPaying(true);
    setError("");

    try {
      const response = await fetch("/api/paystack/initialize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bookingId }),
      });
      const result: unknown = await response.json();

      if (!response.ok) {
        const message =
          isRecord(result) && typeof result.error === "string"
            ? result.error
            : "Paystack initialization failed.";
        throw new Error(message);
      }

      if (!isRecord(result) || typeof result.authorization_url !== "string") {
        throw new Error("Paystack did not return a checkout URL.");
      }

      window.location.href = result.authorization_url;
    } catch (paymentError) {
      setError(
        paymentError instanceof Error
          ? paymentError.message
          : "Paystack initialization failed.",
      );
      setIsPaying(false);
    }
  }

  return (
    <form onSubmit={pay}>
      {error && (
        <p className="mb-4 rounded-lg bg-red-50 px-4 py-3 text-sm font-bold text-red-700" role="alert">
          {error}
        </p>
      )}
      <button className="primary-button w-full" type="submit" disabled={isPaying}>
        {isPaying ? "Processing Payment..." : "Pay Securely with Paystack"}
      </button>
    </form>
  );
}
