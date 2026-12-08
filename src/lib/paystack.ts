import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

export interface PaystackTransaction {
  status?: string;
  currency?: string;
  amount?: number;
  reference?: string;
}

export interface PaystackVerifyResponse {
  status: boolean;
  message?: string;
  data?: PaystackTransaction;
}

export interface PaystackWebhookRpcResult {
  data: string | null;
  error: { code?: string; message: string } | null;
}

export function getPaystackWebhookSecret(): string | null {
  return process.env.PAYSTACK_WEBHOOK_SECRET || process.env.PAYSTACK_SECRET_KEY || null;
}

export function verifyPaystackWebhookSignature(
  rawBody: string,
  signature: string | null,
  secret: string,
): boolean {
  if (!signature || !/^[a-f\d]{128}$/i.test(signature) || !secret) {
    return false;
  }

  const expected = createHmac("sha512", secret).update(rawBody, "utf8").digest();
  const received = Buffer.from(signature, "hex");
  return received.length === expected.length && timingSafeEqual(received, expected);
}

export function isValidPaystackPayment(
  transaction: PaystackTransaction | undefined,
  expectedAmountKobo: number,
  expectedReference?: string,
): boolean {
  return (
    transaction?.status === "success" &&
    transaction.currency === "NGN" &&
    Number.isSafeInteger(transaction.amount) &&
    transaction.amount === expectedAmountKobo &&
    Number.isSafeInteger(expectedAmountKobo) &&
    expectedAmountKobo > 0 &&
    (expectedReference === undefined || transaction.reference === expectedReference)
  );
}

export async function verifyPaystackTransaction(
  reference: string,
): Promise<PaystackVerifyResponse> {
  const secret = process.env.PAYSTACK_SECRET_KEY;
  if (!secret) {
    throw new Error("PAYSTACK_SECRET_KEY is not configured.");
  }

  const response = await fetch(
    `https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,
    {
      method: "GET",
      headers: { Authorization: `Bearer ${secret}`, Accept: "application/json" },
      cache: "no-store",
    },
  );

  if (!response.ok) {
    throw new Error(`Paystack verification request failed with status ${response.status}.`);
  }

  return (await response.json()) as PaystackVerifyResponse;
}

/** Interprets the result of the database's atomic unique-event RPC. */
export async function processPaystackWebhookOnce(
  processEvent: () => PromiseLike<PaystackWebhookRpcResult>,
): Promise<"processed" | "duplicate"> {
  const { data, error } = await processEvent();
  if (error) {
    throw new Error(error.message || "Paystack webhook processing failed.");
  }
  if (data === "duplicate") {
    return "duplicate";
  }
  if (data === "processed") {
    return "processed";
  }

  throw new Error("Paystack webhook processing returned an unknown result.");
}
