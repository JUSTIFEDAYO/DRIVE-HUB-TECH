import { NextResponse } from "next/server";
import { requireAdmin } from "@/app/api/admin/auth";
import { signPartnerSupportAttachments, uploadPartnerSupportAttachment } from "@/lib/partner-support";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const { data: messages, error } = await auth.admin
    .from("partner_support_messages")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(2000);
  if (error) {
    console.error("[admin/partner-support] Message query failed:", error.message);
    return NextResponse.json({ error: "Could not load partner support messages." }, { status: 500 });
  }

  const orderedMessages = [...(messages ?? [])].reverse();
  const signedUrls = await signPartnerSupportAttachments(auth.admin, orderedMessages);
  const partners = [...new Set(orderedMessages.map((message) => message.partner_id))];
  const { data: profiles, error: profileError } = partners.length
    ? await auth.admin.from("profiles").select("id, email, business_name").in("id", partners)
    : { data: [], error: null };
  if (profileError) {
    console.error("[admin/partner-support] Profile query failed:", profileError.message);
  }

  return NextResponse.json({
    messages: orderedMessages.map((message, index) => ({
      ...message,
      attachmentUrl: signedUrls[index],
      partner: profiles?.find((profile) => profile.id === message.partner_id) ?? null,
    })),
  });
}

export async function POST(request: Request) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: "Message form is invalid." }, { status: 400 });
  }
  const partnerId = String(form.get("partnerId") ?? "");
  const message = String(form.get("message") ?? "").trim();
  const file = form.get("attachment");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(partnerId) ||
      !message || message.length > 2000) {
    return NextResponse.json({ error: "A partner and message of 1–2,000 characters are required." }, { status: 400 });
  }
  if (file !== null && !(file instanceof File)) {
    return NextResponse.json({ error: "Attachment is invalid." }, { status: 400 });
  }

  let attachment: { path: string; name: string; type: string } | null = null;
  try {
    if (file instanceof File && file.size > 0) {
      attachment = await uploadPartnerSupportAttachment(auth.admin, partnerId, file);
    }
    const { data, error } = await auth.admin
      .from("partner_support_messages")
      .insert({
        partner_id: partnerId,
        sender_id: auth.userId,
        sender_role: "admin",
        message,
        attachment_path: attachment?.path ?? null,
        attachment_name: attachment?.name ?? null,
        attachment_type: attachment?.type ?? null,
      })
      .select("*")
      .single();
    if (error || !data) {
      if (attachment) await auth.admin.storage.from("partner-support").remove([attachment.path]);
      console.error("[admin/partner-support] Message insert failed:", error?.message ?? "No row returned");
      return NextResponse.json({ error: "Could not send reply." }, { status: 500 });
    }
    return NextResponse.json({ message: data }, { status: 201 });
  } catch (error) {
    console.error("[admin/partner-support] Message submission failed:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not send reply." },
      { status: 400 },
    );
  }
}
