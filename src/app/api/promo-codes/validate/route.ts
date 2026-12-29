import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }

  if (
    !isRecord(body) ||
    typeof body.code !== "string" ||
    !Number.isSafeInteger(body.subtotalKobo) ||
    Number(body.subtotalKobo) < 0
  ) {
    return NextResponse.json({ error: "A promo code and valid booking subtotal are required." }, { status: 400 });
  }

  const code = body.code.trim().toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9_-]{2,31}$/.test(code)) {
    return NextResponse.json({ error: "Enter a valid promo code." }, { status: 400 });
  }

  try {
    const supabase = createSupabaseAdminClient();
    const { data: promos, error } = await supabase
      .from("promo_codes")
      .select("id, code, discount_type, discount_value, max_uses, used_count, expires_at, is_active")
      .limit(5000);

    if (error) {
      console.error("[promo-codes/validate] Promo query failed:", error);
      return NextResponse.json(
        { error: `Promo code validation is unavailable: ${error.message} (code ${error.code}).` },
        { status: 500 },
      );
    }

    const promo = (promos ?? []).find((item) => item.code.trim().toUpperCase() === code);
    if (!promo || !promo.is_active) {
      return NextResponse.json({ error: "This promo code is invalid or inactive." }, { status: 400 });
    }
    if (promo.expires_at && (!Number.isFinite(Date.parse(promo.expires_at)) || Date.parse(promo.expires_at) <= Date.now())) {
      return NextResponse.json({ error: "This promo code has expired." }, { status: 400 });
    }
    if (promo.max_uses !== null && Number(promo.used_count) >= Number(promo.max_uses)) {
      return NextResponse.json({ error: "This promo code has reached its usage limit." }, { status: 400 });
    }

    const subtotalKobo = Number(body.subtotalKobo);
    const rawDiscountKobo = promo.discount_type === "percentage"
      ? Math.floor(subtotalKobo * (Number(promo.discount_value) / 100))
      : Math.round(Number(promo.discount_value) * 100);

    return NextResponse.json({
      promoCode: {
        code: promo.code,
        discountType: promo.discount_type,
        discountValue: Number(promo.discount_value),
      },
      discountKobo: Math.min(rawDiscountKobo, subtotalKobo),
    });
  } catch (error) {
    console.error("[promo-codes/validate] Promo validation failed:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Promo code validation is unavailable." },
      { status: 500 },
    );
  }
}
