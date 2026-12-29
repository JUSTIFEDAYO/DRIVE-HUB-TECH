import { NextResponse } from "next/server";
import { isRecord, isUuid, requireAdmin, writeAdminAuditLog } from "@/app/api/admin/auth";
import type { PromoDiscountType } from "@/types/database";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DISCOUNT_TYPES: readonly PromoDiscountType[] = ["percentage", "fixed_ngn"];

export async function GET(request: Request) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const { data, error } = await auth.admin
    .from("promo_codes")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) return NextResponse.json({ error: "Could not load promo codes." }, { status: 500 });
  return NextResponse.json({ promoCodes: data ?? [] });
}

export async function POST(request: Request) {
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
    typeof body.code !== "string" ||
    typeof body.discountType !== "string" ||
    !DISCOUNT_TYPES.includes(body.discountType as PromoDiscountType) ||
    typeof body.discountValue !== "number" ||
    !Number.isFinite(body.discountValue) ||
    body.discountValue <= 0 ||
    (body.discountType === "percentage" && body.discountValue > 100) ||
    (body.maxUses !== null && body.maxUses !== undefined &&
      (!Number.isSafeInteger(body.maxUses) || Number(body.maxUses) < 1)) ||
    (body.expiresAt !== null && body.expiresAt !== undefined &&
      (typeof body.expiresAt !== "string" || !Number.isFinite(Date.parse(body.expiresAt))))
  ) {
    return NextResponse.json({ error: "Promo code details are invalid." }, { status: 400 });
  }

  const code = body.code.trim().toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9_-]{2,31}$/.test(code)) {
    return NextResponse.json({ error: "Code must be 3–32 letters, numbers, underscores, or hyphens." }, { status: 400 });
  }

  const expiresAt = typeof body.expiresAt === "string" ? new Date(body.expiresAt).toISOString() : null;
  const { data, error } = await auth.admin
    .from("promo_codes")
    .insert({
      code,
      discount_type: body.discountType as PromoDiscountType,
      discount_value: body.discountValue,
      max_uses: body.maxUses === null || body.maxUses === undefined ? null : Number(body.maxUses),
      expires_at: expiresAt,
      is_active: true,
    })
    .select("*")
    .single();

  if (error) {
    const duplicate = error.code === "23505";
    return NextResponse.json(
      { error: duplicate ? "That promo code already exists." : "Could not create the promo code." },
      { status: duplicate ? 409 : 500 },
    );
  }

  try {
    await writeAdminAuditLog(auth.admin, auth.userId, "promo_code_created", "promo_code", data.id, {
      code: data.code,
      discountType: data.discount_type,
      discountValue: data.discount_value,
      maxUses: data.max_uses,
      expiresAt: data.expires_at,
    });
  } catch (auditError) {
    console.error("Promo code was created but its audit log failed:", auditError);
  }

  return NextResponse.json({ promoCode: data }, { status: 201 });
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

  if (!isRecord(body) || !isUuid(body.promoCodeId) || typeof body.isActive !== "boolean") {
    return NextResponse.json({ error: "A promo code and active state are required." }, { status: 400 });
  }

  const { data, error } = await auth.admin
    .from("promo_codes")
    .update({ is_active: body.isActive })
    .eq("id", body.promoCodeId)
    .select("*")
    .maybeSingle();

  if (error) return NextResponse.json({ error: "Could not update promo code status." }, { status: 500 });
  if (!data) return NextResponse.json({ error: "Promo code was not found." }, { status: 404 });

  try {
    await writeAdminAuditLog(auth.admin, auth.userId, body.isActive ? "promo_code_activated" : "promo_code_deactivated", "promo_code", data.id, {
      code: data.code,
      isActive: data.is_active,
    });
  } catch (auditError) {
    console.error("Promo code status changed but its audit log failed:", auditError);
  }

  return NextResponse.json({ promoCode: data });
}

export async function DELETE(request: Request) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }

  if (!isRecord(body) || !isUuid(body.promoCodeId)) {
    return NextResponse.json({ error: "A valid promo code is required." }, { status: 400 });
  }

  const { data, error } = await auth.admin
    .from("promo_codes")
    .delete()
    .eq("id", body.promoCodeId)
    .select("id, code")
    .maybeSingle();

  if (error) {
    console.error("[admin/promo-codes] Could not delete promo code:", error);
    return NextResponse.json({ error: error.message, code: error.code }, { status: 500 });
  }
  if (!data) return NextResponse.json({ error: "Promo code was not found." }, { status: 404 });

  void writeAdminAuditLog(auth.admin, auth.userId, "promo_code_deleted", "promo_code", data.id, {
    code: data.code,
  }).catch((auditError) => {
    console.error("Promo code was deleted but its audit log failed:", auditError);
  });

  return NextResponse.json({ deletedPromoCodeId: data.id });
}
