import { NextResponse } from "next/server";
import { isRecord, isUuid, requireAdmin, writeAdminAuditLog } from "@/app/api/admin/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const { data, error } = await auth.admin
    .from("vehicles")
    .select("*")
    .eq("is_verified", false)
    .order("created_at", { ascending: false });

  if (error) return NextResponse.json({ error: "Could not load the vehicle verification queue." }, { status: 500 });

  const vehicles = (data ?? []).map((vehicle) => ({
    ...vehicle,
    imageUrls: (vehicle.images ?? [])
      .map((image) =>
        image.startsWith("http")
          ? image
          : auth.admin.storage.from("vehicle-images").getPublicUrl(image).data.publicUrl,
      ),
  }));
  return NextResponse.json({ vehicles });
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

  if (!isRecord(body) || !isUuid(body.vehicleId) || !["approve", "reject"].includes(String(body.action))) {
    return NextResponse.json({ error: "A valid vehicle and verification action are required." }, { status: 400 });
  }

  const rejectionReason =
    typeof body.rejectionReason === "string" ? body.rejectionReason.trim() : "";
  if (body.action === "reject" && rejectionReason.length < 5) {
    return NextResponse.json({ error: "A rejection reason of at least five characters is required." }, { status: 400 });
  }

  const { data, error } = await auth.admin
    .from("vehicles")
    .update({
      is_verified: body.action === "approve",
      rejection_reason: body.action === "approve" ? null : rejectionReason,
    })
    .eq("id", body.vehicleId)
    .eq("is_verified", false)
    .select("id, is_verified, rejection_reason")
    .maybeSingle();

  if (error) {
    return NextResponse.json({ error: "Could not update vehicle verification." }, { status: 500 });
  }
  if (!data) {
    return NextResponse.json({ error: "Vehicle is no longer pending verification." }, { status: 409 });
  }

  try {
    await writeAdminAuditLog(auth.admin, auth.userId, `vehicle_${body.action}`, "vehicle", data.id, {
      isVerified: data.is_verified,
      rejectionReason: body.action === "reject" ? rejectionReason : null,
    });
  } catch (auditError) {
    console.error("[admin/vehicles] Non-blocking audit log error:", auditError);
  }

  return NextResponse.json({ vehicle: data });
}
