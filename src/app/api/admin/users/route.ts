import { NextResponse } from "next/server";
import type { ProfileRole } from "@/types/database";
import { isRecord, isUuid, requireAdmin, writeAdminAuditLog } from "@/app/api/admin/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PROFILE_ROLES: readonly ProfileRole[] = ["user", "partner", "admin"];

export async function GET(request: Request) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const url = new URL(request.url);
  const search = (url.searchParams.get("search") ?? "").trim().toLowerCase();
  const roleFilter = url.searchParams.get("role") ?? "all";
  if (roleFilter !== "all" && !PROFILE_ROLES.includes(roleFilter as ProfileRole)) {
    return NextResponse.json({ error: "Invalid profile role filter." }, { status: 400 });
  }

  const { data, error } = await auth.admin
    .from("profiles")
    .select("id, email, role, verification_status, business_name, is_suspended, rejection_reason, created_at")
    .order("created_at", { ascending: false })
    .limit(1000);

  if (error) return NextResponse.json({ error: "Could not load the account directory." }, { status: 500 });

  const profiles = (data ?? []).filter((profile) => {
    const matchesRole = roleFilter === "all" || profile.role === roleFilter;
    const matchesSearch =
      !search ||
      `${profile.email ?? ""} ${profile.business_name ?? ""} ${profile.id}`
        .toLowerCase()
        .includes(search);
    return profile.role !== "admin" && matchesRole && matchesSearch;
  });

  return NextResponse.json({ profiles });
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

  if (
    !isRecord(body) ||
    !isUuid(body.profileId) ||
    typeof body.isSuspended !== "boolean" ||
    body.profileId === auth.userId
  ) {
    return NextResponse.json({ error: "A valid account and suspension state are required." }, { status: 400 });
  }

  const { data, error } = await auth.admin
    .from("profiles")
    .update({ is_suspended: body.isSuspended })
    .eq("id", body.profileId)
    .select("id, email, role, is_suspended")
    .maybeSingle();

  if (error) return NextResponse.json({ error: "Could not update account suspension." }, { status: 500 });
  if (!data) return NextResponse.json({ error: "Profile was not found." }, { status: 404 });

  await writeAdminAuditLog(auth.admin, auth.userId, "account_suspension_updated", "profile", data.id, {
    isSuspended: data.is_suspended,
  });

  return NextResponse.json({ profile: data });
}
