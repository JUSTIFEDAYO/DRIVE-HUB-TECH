import { createSupabaseAdminClient, createSupabaseServerClient } from "@/lib/supabase/server";
import type { ProfileRow } from "@/types/database";

export type AuthenticatedPartner = {
  userId: string;
  email: string;
  profile: ProfileRow;
};

export async function requirePartnerAuth(
  request: Request,
): Promise<{ ok: true; partner: AuthenticatedPartner } | { ok: false; status: number; error: string }> {
  const authHeader = request.headers.get("authorization") ?? "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";

  if (!token) {
    return { ok: false, status: 401, error: "Missing authorization token." };
  }

  const supabase = createSupabaseServerClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser(token);

  if (authError || !user) {
    return { ok: false, status: 401, error: "Invalid or expired session." };
  }

  const admin = createSupabaseAdminClient();
  const { data: profile, error: profileError } = await admin
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .single();

  if (profileError || !profile) {
    return { ok: false, status: 403, error: "Partner profile not found." };
  }

  if (profile.role !== "partner") {
    return { ok: false, status: 403, error: "Access restricted to partner accounts." };
  }

  if (profile.is_suspended) {
    return { ok: false, status: 403, error: "This partner account is suspended." };
  }

  return {
    ok: true,
    partner: {
      userId: user.id,
      email: user.email ?? profile.email ?? "",
      profile,
    },
  };
}
