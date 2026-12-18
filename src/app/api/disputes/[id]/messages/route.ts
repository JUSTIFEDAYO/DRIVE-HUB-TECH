import { NextResponse } from "next/server";
import { createSupabaseAdminClient, createSupabaseServerClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_FILE_BYTES = 25 * 1024 * 1024; // 25 MB

async function authenticateDisputeUser(request: Request, disputeId: string) {
  const authHeader = request.headers.get("authorization") ?? "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  if (!token) {
    return { ok: false as const, status: 401, error: "Missing authorization token." };
  }

  const supabase = createSupabaseServerClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser(token);

  if (authError || !user) {
    return { ok: false as const, status: 401, error: "Invalid or expired session." };
  }

  const admin = createSupabaseAdminClient();
  const [{ data: profile }, { data: dispute }] = await Promise.all([
    admin.from("profiles").select("id, email, role").eq("id", user.id).maybeSingle(),
    admin.from("disputes").select("id, opened_by, against_user_id").eq("id", disputeId).maybeSingle(),
  ]);

  if (!profile) {
    return { ok: false as const, status: 403, error: "Profile not found." };
  }
  if (!dispute) {
    return { ok: false as const, status: 404, error: "Dispute not found." };
  }

  const isAdmin = profile.role === "admin";
  const isParticipant = dispute.opened_by === user.id || dispute.against_user_id === user.id;

  if (!isAdmin && !isParticipant) {
    return { ok: false as const, status: 403, error: "You do not have access to this dispute." };
  }

  return { ok: true as const, admin, userId: user.id, role: profile.role };
}

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const auth = await authenticateDisputeUser(request, id);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { data: messages, error } = await auth.admin
    .from("dispute_messages")
    .select("*")
    .eq("dispute_id", id)
    .order("created_at", { ascending: true });

  if (error) {
    return NextResponse.json({ error: "Could not load dispute messages." }, { status: 500 });
  }

  return NextResponse.json({ messages: messages ?? [] });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const auth = await authenticateDisputeUser(request, id);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const formData = await request.formData();
  const bodyText = String(formData.get("body") ?? formData.get("message") ?? "").trim();
  const file = formData.get("file");

  if (!bodyText) {
    return NextResponse.json({ error: "Message body is required." }, { status: 400 });
  }

  let attachmentUrl: string | null = null;
  let attachmentName: string | null = null;
  let attachmentType: string | null = null;

  if (file instanceof File && file.size > 0) {
    if (file.size > MAX_FILE_BYTES) {
      return NextResponse.json(
        { error: "Attachment exceeds the 25 MB size limit." },
        { status: 400 },
      );
    }

    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
    const storagePath = `${id}/${Date.now()}-${safeName}`;
    const buffer = Buffer.from(await file.arrayBuffer());

    const { error: uploadError } = await auth.admin.storage
      .from("dispute-attachments")
      .upload(storagePath, buffer, {
        contentType: file.type || "application/octet-stream",
        upsert: false,
      });

    if (uploadError) {
      return NextResponse.json(
        { error: `Attachment upload failed: ${uploadError.message}` },
        { status: 500 },
      );
    }

    const { data: publicUrlData } = auth.admin.storage
      .from("dispute-attachments")
      .getPublicUrl(storagePath);

    attachmentUrl = publicUrlData.publicUrl;
    attachmentName = file.name;
    attachmentType = file.type || "application/octet-stream";
  }

  const { data: created, error: insertError } = await auth.admin
    .from("dispute_messages")
    .insert({
      dispute_id: id,
      sender_id: auth.userId,
      sender_role: auth.role,
      message: bodyText,
      evidence_url: attachmentUrl,
      attachment_url: attachmentUrl,
      attachment_name: attachmentName,
      attachment_type: attachmentType,
    })
    .select("*")
    .single();

  if (insertError || !created) {
    return NextResponse.json(
      { error: insertError?.message ?? "Could not send dispute message." },
      { status: 500 },
    );
  }

  return NextResponse.json({ message: created }, { status: 201 });
}
