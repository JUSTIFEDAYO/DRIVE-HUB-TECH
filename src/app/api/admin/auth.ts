import { createSupabaseAdminClient, createSupabaseServerClient } from "@/lib/supabase/server";
import type { Json } from "@/types/database";

export type AdminAuthorization =
  | { ok: true; userId: string; admin: ReturnType<typeof createSupabaseAdminClient> }
  | { ok: false; status: number; error: string };

export type BookingFinancialAmounts = {
  grossAmount: number;
  commissionAmount: number;
  partnerNetAmount: number;
  commissionRate: number;
};

/** Booking totals are stored in kobo; commission and partner net are stored in naira. */
export function getBookingFinancialAmounts(input: {
  totalKobo: number;
  commissionRate: number;
  commissionAmount: number;
  partnerNetAmount: number;
}): BookingFinancialAmounts {
  const totalKobo = Number(input.totalKobo);
  const requestedRate = Number(input.commissionRate);
  const commissionRate =
    Number.isFinite(requestedRate) && requestedRate > 0 && requestedRate <= 1
      ? requestedRate
      : 0.15;

  if (!Number.isSafeInteger(totalKobo) || totalKobo < 0) {
    throw new Error("Booking total is invalid.");
  }

  const storedCommissionKobo = Math.round(Number(input.commissionAmount) * 100);
  const storedPartnerNetKobo = Math.round(Number(input.partnerNetAmount) * 100);
  const expectedCommissionKobo = Math.round(totalKobo * commissionRate);
  if (
    Number.isSafeInteger(storedCommissionKobo) &&
    Number.isSafeInteger(storedPartnerNetKobo) &&
    storedCommissionKobo === expectedCommissionKobo &&
    storedPartnerNetKobo === totalKobo - expectedCommissionKobo
  ) {
    return {
      grossAmount: totalKobo / 100,
      commissionAmount: storedCommissionKobo / 100,
      partnerNetAmount: storedPartnerNetKobo / 100,
      commissionRate,
    };
  }

  const commissionKobo = Math.round(totalKobo * commissionRate);
  return {
    grossAmount: totalKobo / 100,
    commissionAmount: commissionKobo / 100,
    partnerNetAmount: (totalKobo - commissionKobo) / 100,
    commissionRate,
  };
}

export async function writeAdminAuditLog(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  adminId: string,
  action: string,
  targetType: string,
  targetId: string,
  details: Json = {},
): Promise<void> {
  const { error } = await admin.from("admin_audit_logs").insert({
    admin_id: adminId,
    action,
    target_type: targetType,
    target_id: targetId,
    details,
  });

  if (error) {
    console.error("[admin:audit-log:error]", { action, targetType, targetId, error });
    throw new Error("The admin action was applied, but its audit log could not be saved.");
  }
}

export async function requireAdmin(request: Request): Promise<AdminAuthorization> {
  const authorization = request.headers.get("authorization") ?? "";
  const token = authorization.startsWith("Bearer ")
    ? authorization.slice("Bearer ".length).trim()
    : "";
  if (!token) {
    return { ok: false, status: 401, error: "Authentication is required." };
  }

  try {
    const authClient = createSupabaseServerClient();
    const {
      data: { user },
      error: authError,
    } = await authClient.auth.getUser(token);

    if (authError || !user) {
      return { ok: false, status: 401, error: "Your session is invalid or expired." };
    }

    const admin = createSupabaseAdminClient();
    const { data: profile, error: profileError } = await admin
      .from("profiles")
      .select("role, is_suspended")
      .eq("id", user.id)
      .maybeSingle();

    if (profileError) {
      return { ok: false, status: 500, error: "Could not verify administrator access." };
    }
    if (!profile || profile.role !== "admin" || profile.is_suspended) {
      return { ok: false, status: 403, error: "Administrator access is required." };
    }

    return { ok: true, userId: user.id, admin };
  } catch {
    return { ok: false, status: 500, error: "Could not verify administrator access." };
  }
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isUuid(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
  );
}

export function getStorageObjectPath(value: string, bucket: string): string | null {
  if (/^https?:\/\//i.test(value)) {
    try {
      const url = new URL(value);
      const markers = [
        `/storage/v1/object/public/${bucket}/`,
        `/storage/v1/object/sign/${bucket}/`,
        `/storage/v1/object/authenticated/${bucket}/`,
      ];
      const marker = markers.find((candidate) => url.pathname.includes(candidate));
      if (!marker) return null;
      return decodeURIComponent(url.pathname.slice(url.pathname.indexOf(marker) + marker.length));
    } catch {
      return null;
    }
  }

  const prefix = `${bucket}/`;
  return value.startsWith(prefix) ? value.slice(prefix.length) : value;
}
