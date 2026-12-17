import { NextResponse } from "next/server";
import type { FleetPartnerRow, ProfileRow } from "@/types/database";
import { getStorageObjectPath, isRecord, isUuid, requireAdmin, writeAdminAuditLog } from "@/app/api/admin/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type PartnerApplication = {
  profile: Pick<
    ProfileRow,
    "id" | "email" | "role" | "verification_status" | "kyc_doc_url" | "business_name" | "rejection_reason" | "created_at"
  > | null;
  fleetPartner: FleetPartnerRow | null;
  kycSignedUrl: string | null;
};

export async function GET(request: Request) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  try {
    const [profilesResult, partnersResult] = await Promise.all([
      auth.admin
        .from("profiles")
        .select("id, email, role, verification_status, kyc_doc_url, business_name, rejection_reason, created_at, is_suspended")
        .order("created_at", { ascending: false }),
      auth.admin
        .from("fleet_partners")
        .select("*")
        .order("created_at", { ascending: false }),
    ]);

    if (profilesResult.error || partnersResult.error) {
      return NextResponse.json({ error: "Could not load partner applications." }, { status: 500 });
    }

    const profiles = profilesResult.data ?? [];
    const allPartners = (partnersResult.data ?? []) as FleetPartnerRow[];
    const unverifiedPartners = allPartners.filter((partner) => !partner.is_verified);
    const relevantProfiles = profiles.filter((profile) => {
      const hasFleetApplication = unverifiedPartners.some(
        (partner) =>
          partner.profile_id === profile.id ||
          (profile.email && partner.email.toLowerCase() === profile.email.toLowerCase()),
      );
      const hasPartnerProfile =
        profile.verification_status !== "verified" && Boolean(profile.business_name?.trim());
      const hasApplication = hasFleetApplication || hasPartnerProfile;
      return profile.role !== "admin" && hasApplication;
    });

    const applications: PartnerApplication[] = await Promise.all(
      relevantProfiles.map(async (profile) => {
        const fleetPartner =
          allPartners.find((partner) => partner.profile_id === profile.id) ??
          allPartners.find(
            (partner) =>
              profile.email && partner.email.toLowerCase() === profile.email.toLowerCase(),
          ) ??
          null;
        const kycPath = profile.kyc_doc_url
          ? getStorageObjectPath(profile.kyc_doc_url, "kyc-docs")
          : null;
        const signedResult = kycPath?.startsWith(`${profile.id}/`)
          ? await auth.admin.storage
              .from("kyc-docs")
              .createSignedUrl(kycPath, 300)
          : null;

        return {
          profile,
          fleetPartner,
          kycSignedUrl: signedResult?.data?.signedUrl ?? null,
        };
      }),
    );

    const unlinkedApplications = unverifiedPartners
      .filter(
        (partner) =>
          !profiles.some(
            (profile) =>
              profile.id === partner.profile_id ||
              (profile.email && partner.email.toLowerCase() === profile.email.toLowerCase()),
          ),
      )
      .map((fleetPartner) => ({ profile: null, fleetPartner, kycSignedUrl: null }));

    return NextResponse.json({ applications: [...applications, ...unlinkedApplications] });
  } catch {
    return NextResponse.json({ error: "Could not load partner applications." }, { status: 500 });
  }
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

  if (!isRecord(body) || !isUuid(body.profileId) || !["approve", "reject"].includes(String(body.action))) {
    return NextResponse.json({ error: "A valid profile and application action are required." }, { status: 400 });
  }

  const profileId = body.profileId;
  const action = body.action;
  const rejectionReason =
    typeof body.rejectionReason === "string" ? body.rejectionReason.trim() : "";

  if (action === "reject" && rejectionReason.length < 5) {
    return NextResponse.json({ error: "A rejection reason of at least five characters is required." }, { status: 400 });
  }

  try {
    const { data: profile, error: profileError } = await auth.admin
      .from("profiles")
      .select("*")
      .eq("id", profileId)
      .maybeSingle();
    if (profileError) {
      return NextResponse.json({ error: "Could not load the partner profile." }, { status: 500 });
    }
    if (!profile || profile.role === "admin") {
      return NextResponse.json({ error: "Partner profile was not found." }, { status: 404 });
    }

    const { data: linkedPartner, error: linkedError } = await auth.admin
      .from("fleet_partners")
      .select("*")
      .eq("profile_id", profileId)
      .maybeSingle();
    if (linkedError) {
      return NextResponse.json({ error: "Could not load the fleet partner record." }, { status: 500 });
    }

    let application = linkedPartner as FleetPartnerRow | null;
    if (!application && profile.email) {
      const { data, error } = await auth.admin
        .from("fleet_partners")
        .select("*")
        .eq("email", profile.email)
        .maybeSingle();
      if (error) {
        return NextResponse.json({ error: "Could not load the fleet partner application." }, { status: 500 });
      }
      application = data as FleetPartnerRow | null;
    }

    if (!application && !profile.business_name?.trim()) {
      return NextResponse.json(
        { error: "Only profiles with a partner application or business name can be processed in the partner queue." },
        { status: 409 },
      );
    }

    if (action === "reject") {
      const { error } = await auth.admin
        .from("profiles")
        .update({
          role: "user",
          verification_status: "rejected",
          rejection_reason: rejectionReason,
        })
        .eq("id", profileId);
      if (error) {
        return NextResponse.json({ error: "Could not reject the partner application." }, { status: 500 });
      }
      if (application) {
        const { error: partnerError } = await auth.admin
          .from("fleet_partners")
          .update({ profile_id: profileId, is_verified: false })
          .eq("id", application.id);
        if (partnerError) {
          return NextResponse.json({ error: "Profile was rejected, but the fleet application could not be updated." }, { status: 500 });
        }
      }
      await writeAdminAuditLog(auth.admin, auth.userId, "partner_application_rejected", "profile", profileId, {
        fleetPartnerId: application?.id ?? null,
        rejectionReason,
      });
      return NextResponse.json({ success: true });
    }

    if (application?.profile_id && application.profile_id !== profileId) {
      return NextResponse.json({ error: "This fleet application is already linked to another profile." }, { status: 409 });
    }

    let createdPartnerId: string | null = null;
    if (!application) {
      const companyName =
        typeof body.companyName === "string" ? body.companyName.trim() : profile.business_name ?? "";
      const contactName =
        typeof body.contactName === "string" ? body.contactName.trim() : "";
      const phone = typeof body.phone === "string" ? body.phone.trim() : "";
      const city = body.city === "Ondo City" ? "Ondo City" : body.city === "Akure" ? "Akure" : "";

      if (!profile.email || !companyName || !contactName || !phone || !city) {
        return NextResponse.json(
          { error: "Company name, contact name, phone, and operating city are required to create the fleet partner record." },
          { status: 400 },
        );
      }

      const { data, error } = await auth.admin
        .from("fleet_partners")
        .insert({
          profile_id: profileId,
          company_name: companyName,
          contact_name: contactName,
          phone,
          email: profile.email,
          city,
          is_verified: false,
        })
        .select("*")
        .single();
      if (error || !data) {
        return NextResponse.json({ error: "Could not create the fleet partner record." }, { status: 500 });
      }
      application = data as FleetPartnerRow;
      createdPartnerId = application.id;
    } else if (application.profile_id !== profileId) {
      const { error } = await auth.admin
        .from("fleet_partners")
        .update({ profile_id: profileId })
        .eq("id", application.id);
      if (error) {
        return NextResponse.json({ error: "Could not link the fleet application to this profile." }, { status: 500 });
      }
    }

    const { error: profileUpdateError } = await auth.admin
      .from("profiles")
      .update({
        role: "partner",
        verification_status: "verified",
        rejection_reason: null,
      })
      .eq("id", profileId);
    if (profileUpdateError) {
      if (createdPartnerId) {
        await auth.admin.from("fleet_partners").delete().eq("id", createdPartnerId);
      } else if (application?.profile_id !== profileId) {
        await auth.admin
          .from("fleet_partners")
          .update({ profile_id: application?.profile_id ?? null })
          .eq("id", application?.id ?? "");
      }
      return NextResponse.json({ error: "Could not approve the partner profile." }, { status: 500 });
    }

    const { error: partnerVerifyError } = await auth.admin
      .from("fleet_partners")
      .update({ profile_id: profileId, is_verified: true })
      .eq("id", application.id);
    if (partnerVerifyError) {
      await auth.admin
        .from("profiles")
        .update({
          role: profile.role,
          verification_status: profile.verification_status,
          rejection_reason: profile.rejection_reason,
        })
        .eq("id", profileId);
      return NextResponse.json({ error: "Profile approval could not be completed because fleet verification failed." }, { status: 500 });
    }

    try {
      await writeAdminAuditLog(auth.admin, auth.userId, "partner_application_approved", "profile", profileId, {
        fleetPartnerId: application.id,
      });
    } catch (auditError) {
      console.error("[admin/partners] Non-blocking audit log error:", auditError);
    }

    return NextResponse.json({ success: true, profileId, fleetPartnerId: application.id });
  } catch {
    return NextResponse.json({ error: "Could not process the partner application." }, { status: 500 });
  }
}
