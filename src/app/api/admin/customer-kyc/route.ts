import { NextResponse } from "next/server";
import { getStorageObjectPath, isRecord, isUuid, requireAdmin, writeAdminAuditLog } from "@/app/api/admin/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const { data: profiles, error } = await auth.admin
    .from("profiles")
    .select("id, email, role, verification_status, kyc_doc_url, rejection_reason, created_at")
    .eq("role", "user")
    .eq("verification_status", "pending")
    .not("kyc_doc_url", "is", null)
    .order("created_at", { ascending: false });

  if (error) {
    return NextResponse.json({ error: "Could not load customer license reviews." }, { status: 500 });
  }

  const applicants = await Promise.all(
    (profiles ?? []).map(async (profile) => {
      const path = profile.kyc_doc_url
        ? getStorageObjectPath(profile.kyc_doc_url, "kyc-docs")
        : null;
      const signedResult = path?.startsWith(`${profile.id}/`)
        ? await auth.admin.storage.from("kyc-docs").createSignedUrl(path, 300)
        : null;

      return {
        profile,
        documentUrl: signedResult?.data?.signedUrl ?? null,
      };
    }),
  );

  return NextResponse.json({ applicants });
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
    !["approve", "reject"].includes(String(body.action))
  ) {
    return NextResponse.json({ error: "A valid customer profile and review action are required." }, { status: 400 });
  }

  const rejectionReason =
    typeof body.rejectionReason === "string" ? body.rejectionReason.trim() : "";
  if (body.action === "reject" && rejectionReason.length < 5) {
    return NextResponse.json(
      { error: "A rejection reason of at least five characters is required." },
      { status: 400 },
    );
  }

  const { data: profile, error } = await auth.admin
    .from("profiles")
    .update({
      verification_status: body.action === "approve" ? "verified" : "rejected",
      rejection_reason: body.action === "approve" ? null : rejectionReason,
    })
    .eq("id", body.profileId)
    .eq("role", "user")
    .eq("verification_status", "pending")
    .not("kyc_doc_url", "is", null)
    .select("id, email, role, verification_status, rejection_reason")
    .maybeSingle();

  if (error) {
    return NextResponse.json({ error: "Could not update customer license verification." }, { status: 500 });
  }
  if (!profile) {
    return NextResponse.json(
      { error: "The customer review is no longer pending or the profile is not a customer." },
      { status: 409 },
    );
  }

  try {
    await writeAdminAuditLog(auth.admin, auth.userId, `customer_license_${body.action}`, "profile", profile.id, {
      verificationStatus: profile.verification_status,
      rejectionReason: body.action === "reject" ? rejectionReason : null,
    });
  } catch (auditError) {
    console.error("[admin/customer-kyc] Non-blocking audit log error:", auditError);
  }

  return NextResponse.json({ profile });
}
