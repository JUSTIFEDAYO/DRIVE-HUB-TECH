import { NextResponse } from "next/server";
import { requirePartnerAuth } from "@/app/api/partner/auth-helper";
import { signPartnerSupportAttachments, uploadPartnerSupportAttachment } from "@/lib/partner-support";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requirePartnerAuth(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const admin = createSupabaseAdminClient();
  const { data: messages, error } = await admin
    .from("partner_support_messages")
    .select("*")
    .eq("partner_id", auth.partner.userId)
    .order("created_at", { ascending: false })
    .limit(500);
  if (error) {
    console.error("[partner/support] Message query failed:", error.message);
    return NextResponse.json({ error: "Could not load support messages." }, { status: 500 });
  }

  const orderedMessages = [...(messages ?? [])].reverse();
  const signedUrls = await signPartnerSupportAttachments(admin, orderedMessages);
  return NextResponse.json({
    messages: orderedMessages.map((message, index) => ({
      ...message,
      attachmentUrl: signedUrls[index],
    })),
  });
}

export async function POST(request: Request) {
  const auth = await requirePartnerAuth(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: "Message form is invalid." }, { status: 400 });
  }

  const message = String(form.get("message") ?? "").trim();
  const file = form.get("attachment");
  if (!message || message.length > 2000) {
    return NextResponse.json({ error: "Message must be between 1 and 2,000 characters." }, { status: 400 });
  }
  if (file !== null && !(file instanceof File)) {
    return NextResponse.json({ error: "Attachment is invalid." }, { status: 400 });
  }

  const admin = createSupabaseAdminClient();
  let attachment: { path: string; name: string; type: string } | null = null;
  try {
    if (file instanceof File && file.size > 0) {
      attachment = await uploadPartnerSupportAttachment(admin, auth.partner.userId, file);
    }
    const { data, error } = await admin
      .from("partner_support_messages")
      .insert({
        partner_id: auth.partner.userId,
        sender_id: auth.partner.userId,
        sender_role: "partner",
        message,
        attachment_path: attachment?.path ?? null,
        attachment_name: attachment?.name ?? null,
        attachment_type: attachment?.type ?? null,
      })
      .select("*")
      .single();
    if (error || !data) {
      if (attachment) await admin.storage.from("partner-support").remove([attachment.path]);
      console.error("[partner/support] Message insert failed:", error?.message ?? "No row returned");
      return NextResponse.json({ error: "Could not send support message." }, { status: 500 });
    }
    return NextResponse.json({ message: data }, { status: 201 });
  } catch (error) {
    console.error("[partner/support] Message submission failed:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not send support message." },
      { status: 400 },
    );
  }
}
