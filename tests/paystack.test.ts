import { createHmac } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import {
  getPaystackWebhookSecret,
  isValidPaystackPayment,
  processPaystackWebhookOnce,
  verifyPaystackWebhookSignature,
} from "@/lib/paystack";

afterEach(() => {
  delete process.env.PAYSTACK_WEBHOOK_SECRET;
  delete process.env.PAYSTACK_SECRET_KEY;
});

describe("Paystack helpers", () => {
  it("validates HMAC-SHA512 signatures and rejects tampering", () => {
    const secret = "webhook-test-secret";
    const rawBody = JSON.stringify({ event: "charge.success", data: { reference: "drivehub_test" } });
    const signature = createHmac("sha512", secret).update(rawBody).digest("hex");
    expect(verifyPaystackWebhookSignature(rawBody, signature, secret)).toBe(true);
    expect(verifyPaystackWebhookSignature(`${rawBody} `, signature, secret)).toBe(false);
    expect(verifyPaystackWebhookSignature(rawBody, "bad-signature", secret)).toBe(false);
  });

  it("uses the API secret as a webhook-secret fallback", () => {
    process.env.PAYSTACK_SECRET_KEY = "api-secret";
    expect(getPaystackWebhookSecret()).toBe("api-secret");
    process.env.PAYSTACK_WEBHOOK_SECRET = "webhook-secret";
    expect(getPaystackWebhookSecret()).toBe("webhook-secret");
  });

  it("rejects a transaction with an amount mismatch", () => {
    expect(isValidPaystackPayment(
      { status: "success", currency: "NGN", amount: 9_999, reference: "drivehub_test" },
      10_000,
      "drivehub_test",
    )).toBe(false);
  });

  it("fulfills a duplicate webhook event only once", async () => {
    const claimed = new Set<string>();
    let fulfillmentCount = 0;
    const fakeRpc = async (eventId: string) => {
      if (claimed.has(eventId)) return { data: "duplicate", error: null };
      claimed.add(eventId);
      fulfillmentCount += 1;
      return { data: "processed", error: null };
    };
    expect(await processPaystackWebhookOnce(() => fakeRpc("charge.success:ref-1"))).toBe("processed");
    expect(await processPaystackWebhookOnce(() => fakeRpc("charge.success:ref-1"))).toBe("duplicate");
    expect(fulfillmentCount).toBe(1);
  });
});
