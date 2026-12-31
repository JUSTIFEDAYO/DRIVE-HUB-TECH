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

  if (!isRecord(body) || !isUuid(body.vehicleId)) {
    return NextResponse.json({ error: "A valid vehicle and verification action are required." }, { status: 400 });
  }

  const action = String(body.action);
  if (["suspend", "unsuspend", "mark_unavailable", "mark_available"].includes(action)) {
    if (action === "mark_available") {
      const { data: current, error: currentError } = await auth.admin
        .from("vehicles")
        .select("id, is_verified, is_suspended")
        .eq("id", body.vehicleId)
        .maybeSingle();
      if (currentError) {
        console.error("[admin/vehicles] Availability pre-check failed:", currentError.message);
        return NextResponse.json({ error: "Could not verify vehicle availability." }, { status: 500 });
      }
      if (!current) return NextResponse.json({ error: "Vehicle was not found." }, { status: 404 });
      if (!current.is_verified || current.is_suspended) {
        return NextResponse.json({ error: "Only verified, unsuspended vehicles can be made available." }, { status: 409 });
      }
    }

    const updates =
      action === "suspend"
        ? { is_suspended: true, is_available: false }
        : action === "unsuspend"
          ? { is_suspended: false }
          : { is_available: action === "mark_available" };
    const { data, error } = await auth.admin
      .from("vehicles")
      .update(updates)
      .eq("id", body.vehicleId)
      .select("id, is_available, is_suspended, is_verified")
      .maybeSingle();
    if (error) {
      console.error(`[admin/vehicles] ${action} failed:`, error.message);
      if (error.message.toLowerCase().includes("is_suspended")) {
        return NextResponse.json(
          { error: "Apply migration 007_partner_support_and_fleet_controls.sql before using vehicle suspension." },
          { status: 409 },
        );
      }
      return NextResponse.json({ error: `Could not ${action.replaceAll("_", " ")} vehicle.` }, { status: 500 });
    }
    if (!data) return NextResponse.json({ error: "Vehicle was not found." }, { status: 404 });
    try {
      await writeAdminAuditLog(auth.admin, auth.userId, `vehicle_${action}`, "vehicle", data.id, {
        isAvailable: data.is_available,
        isSuspended: data.is_suspended,
      });
    } catch (auditError) {
      console.error("[admin/vehicles] Non-blocking audit log error:", auditError);
    }
    return NextResponse.json({ vehicle: data });
  }

  if (!["approve", "reject"].includes(action)) {
    return NextResponse.json({ error: "A valid vehicle verification action is required." }, { status: 400 });
  }

  const rejectionReason =
    typeof body.rejectionReason === "string" ? body.rejectionReason.trim() : "";
  if (action === "reject" && rejectionReason.length < 5) {
    return NextResponse.json({ error: "A rejection reason of at least five characters is required." }, { status: 400 });
  }

  const { data, error } = await auth.admin
    .from("vehicles")
    .update({
      is_verified: action === "approve",
      rejection_reason: action === "approve" ? null : rejectionReason,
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
    await writeAdminAuditLog(auth.admin, auth.userId, `vehicle_${action}`, "vehicle", data.id, {
      isVerified: data.is_verified,
      rejectionReason: action === "reject" ? rejectionReason : null,
    });
  } catch (auditError) {
    console.error("[admin/vehicles] Non-blocking audit log error:", auditError);
  }

  return NextResponse.json({ vehicle: data });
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
  if (!isRecord(body) || !isUuid(body.vehicleId)) {
    return NextResponse.json({ error: "A valid vehicle is required." }, { status: 400 });
  }
  const vehicleId = body.vehicleId;

  const archiveVehicle = async () => {
    const { data, error } = await auth.admin
      .from("vehicles")
      .update({ is_available: false, is_suspended: true })
      .eq("id", vehicleId)
      .select("id")
      .maybeSingle();
    if (error) {
      console.error("[admin/vehicles] Archive failed:", error.message);
      return NextResponse.json({ error: "Could not remove the vehicle from the active fleet." }, { status: 500 });
    }
    if (!data) return NextResponse.json({ error: "Vehicle was not found." }, { status: 404 });
    try {
      await writeAdminAuditLog(auth.admin, auth.userId, "vehicle_archived", "vehicle", data.id, {
        reason: "booking_history_preserved",
      });
    } catch (auditError) {
      console.error("[admin/vehicles] Non-blocking archive audit log error:", auditError);
    }
    return NextResponse.json({ archived: true });
  };

  const { count, error: bookingLookupError } = await auth.admin
    .from("bookings")
    .select("id", { count: "exact", head: true })
    .eq("vehicle_id", vehicleId);
  if (bookingLookupError) {
    console.error("[admin/vehicles] Booking history lookup failed:", bookingLookupError.message);
    return NextResponse.json({ error: "Could not check whether this vehicle has booking history." }, { status: 500 });
  }
  if ((count ?? 0) > 0) return archiveVehicle();

  const { data, error } = await auth.admin
    .from("vehicles")
    .delete()
    .eq("id", vehicleId)
    .select("id")
    .maybeSingle();
  if (error?.code === "23503") return archiveVehicle();
  if (error) {
    console.error("[admin/vehicles] Delete failed:", error.message);
    return NextResponse.json({ error: "Could not delete the vehicle." }, { status: 500 });
  }
  if (!data) return NextResponse.json({ error: "Vehicle was not found." }, { status: 404 });
  try {
    await writeAdminAuditLog(auth.admin, auth.userId, "vehicle_deleted", "vehicle", data.id);
  } catch (auditError) {
    console.error("[admin/vehicles] Non-blocking audit log error:", auditError);
  }
  return NextResponse.json({ deleted: true, archived: false });
}
