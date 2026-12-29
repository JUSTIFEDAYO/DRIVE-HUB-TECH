import { NextResponse } from "next/server";
import { isRecord, requireAdmin } from "@/app/api/admin/auth";
import { sendEmailNotification } from "@/lib/notifications";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function databaseFailure(operation: string, error: { message: string; code: string }) {
  console.error(`[admin/broadcast] ${operation} failed:`, error);
  const message = `${error.message} (code ${error.code})`;
  const migrationRequired = ["42P01", "42703", "42501", "PGRST204", "PGRST205"].includes(error.code);
  return migrationRequired
    ? `${message}. Apply supabase/migrations/008_admin_broadcast_and_promo_usage.sql and reload the Supabase API schema.`
    : message;
}

export async function GET(request: Request) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const { data, error } = await auth.admin
    .from("broadcast_messages")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(50);

  if (error) {
    return NextResponse.json(
      { error: `Could not load broadcast history: ${databaseFailure("history query", error)}`, code: error.code },
      { status: 500 },
    );
  }

  return NextResponse.json({ broadcasts: data ?? [] });
}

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
    !["customers", "partners", "both"].includes(String(body.audience)) ||
    typeof body.subject !== "string" ||
    !body.subject.trim() ||
    typeof body.message !== "string" ||
    !body.message.trim()
  ) {
    return NextResponse.json(
      { error: "Audience (customers, partners, or both), subject, and message are required." },
      { status: 400 },
    );
  }

  const audience = String(body.audience) as "customers" | "partners" | "both";
  const subject = body.subject.trim();
  const message = body.message.trim();

  let profilesQuery = auth.admin
    .from("profiles")
    .select("id, email, role")
    .eq("is_suspended", false);

  if (audience === "customers") {
    profilesQuery = profilesQuery.eq("role", "user");
  } else if (audience === "partners") {
    profilesQuery = profilesQuery.eq("role", "partner");
  } else {
    profilesQuery = profilesQuery.in("role", ["user", "partner"]);
  }

  const { data: recipients, error: recipientsError } = await profilesQuery.limit(1000);
  if (recipientsError) {
    console.error("[admin/broadcast] Recipient query failed:", recipientsError);
    return NextResponse.json(
      { error: `Could not load target recipients: ${recipientsError.message} (code ${recipientsError.code})`, code: recipientsError.code },
      { status: 500 },
    );
  }

  const recipientList = (recipients ?? []).filter((r) => Boolean(r.email));

  const { data: broadcast, error: insertError } = await auth.admin
    .from("broadcast_messages")
    .insert({
      admin_id: auth.userId,
      audience,
      subject,
      body: message,
      recipient_count: recipientList.length,
    })
    .select("*")
    .single();

  if (insertError || !broadcast) {
    const detail = insertError
      ? databaseFailure("insert", insertError)
      : "Supabase returned no inserted row. (code NO_ROW_RETURNED)";
    return NextResponse.json(
      { error: `Could not save broadcast message: ${detail}`, code: insertError?.code ?? "NO_ROW_RETURNED" },
      { status: 500 },
    );
  }

  try {
    await Promise.allSettled(
      recipientList.map((r) =>
        sendEmailNotification({
          to: r.email as string,
          subject,
          html: `<p>${message.replace(/\n/g, "<br/>")}</p>`,
        }),
      ),
    );
  } catch (emailErr) {
    console.error("[admin/broadcast] Non-blocking email error:", emailErr);
  }

  return NextResponse.json({ broadcast }, { status: 201 });
}
