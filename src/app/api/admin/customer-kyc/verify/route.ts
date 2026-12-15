import { NextResponse } from "next/server";
import { isRecord, isUuid, requireAdmin, writeAdminAuditLog } from "@/app/api/admin/auth";
import { verifyNigerianKyc, type KycDocumentType } from "@/lib/kyc-provider";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DOCUMENT_TYPES: readonly KycDocumentType[] = ["nin", "drivers_license"];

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
    !isUuid(body.profileId) ||
    typeof body.documentType !== "string" ||
    !DOCUMENT_TYPES.includes(body.documentType as KycDocumentType) ||
    typeof body.documentNumber !== "string" ||
    body.documentNumber.trim().length < 4 ||
    body.documentNumber.trim().length > 80
  ) {
    return NextResponse.json(
      { error: "A customer profile, document type, and valid document number are required." },
      { status: 400 },
    );
  }

  const { data: profile, error: profileError } = await auth.admin
    .from("profiles")
    .select("id, role, verification_status, kyc_doc_url")
    .eq("id", body.profileId)
    .maybeSingle();

  if (profileError) {
    return NextResponse.json({ error: "Could not load the customer verification record." }, { status: 500 });
  }
  if (
    !profile ||
    profile.role !== "user" ||
    profile.verification_status !== "pending" ||
    !profile.kyc_doc_url
  ) {
    return NextResponse.json(
      { error: "Automated checks are available only for pending customer KYC reviews." },
      { status: 409 },
    );
  }

  const result = await verifyNigerianKyc({
    documentType: body.documentType as KycDocumentType,
    documentNumber: body.documentNumber,
  });

  await writeAdminAuditLog(auth.admin, auth.userId, "customer_kyc_automated_check", "profile", profile.id, {
    documentType: body.documentType,
    provider: result.mode,
    status: result.status,
    verified: result.verified,
  });

  return NextResponse.json({ result });
}
