import { createSupabaseAdminClient, createSupabaseServerClient } from "@/lib/supabase/server";

export type AdminAuthorization =
  | { ok: true; userId: string; admin: ReturnType<typeof createSupabaseAdminClient> }
  | { ok: false; status: number; error: string };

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
