import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isText(value: unknown, maximumLength: number): value is string {
  return typeof value === "string" && value.trim().length > 0 && value.trim().length <= maximumLength;
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }

  if (
    !isRecord(body) ||
    !isText(body.companyName, 160) ||
    !isText(body.contactName, 120) ||
    !isText(body.phone, 40) ||
    !isText(body.email, 254) ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email.trim()) ||
    (body.city !== "Akure" && body.city !== "Ondo City")
  ) {
    return NextResponse.json({ error: "Partner application details are invalid or incomplete." }, { status: 400 });
  }

  try {
    const normalizedEmail = body.email.trim().toLowerCase();
    const supabase = createSupabaseAdminClient();

    const { data: matchingProfile } = await supabase
      .from("profiles")
      .select("id")
      .eq("email", normalizedEmail)
      .maybeSingle();

    const { data: partner, error } = await supabase
      .from("fleet_partners")
      .insert({
        company_name: body.companyName.trim(),
        contact_name: body.contactName.trim(),
        phone: body.phone.trim(),
        email: normalizedEmail,
        city: body.city,
        profile_id: matchingProfile?.id ?? null,
        is_verified: false,
      })
      .select("id, company_name, city, is_verified, created_at")
      .single();

    if (error?.code === "23505") {
      return NextResponse.json({ error: "A partner application with this email already exists." }, { status: 409 });
    }
    if (error || !partner) {
      return NextResponse.json({ error: "Could not submit the partner application." }, { status: 500 });
    }

    if (matchingProfile?.id) {
      await supabase
        .from("profiles")
        .update({
          role: "partner",
          business_name: body.companyName.trim(),
          verification_status: "unverified",
        })
        .eq("id", matchingProfile.id);
    }

    return NextResponse.json({ partner }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Could not submit the partner application." }, { status: 500 });
  }
}
