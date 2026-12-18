import type { createSupabaseAdminClient } from "@/lib/supabase/server";

type AdminClient = ReturnType<typeof createSupabaseAdminClient>;

const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;
const ALLOWED_ATTACHMENT_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
]);

export async function uploadPartnerSupportAttachment(
  admin: AdminClient,
  partnerId: string,
  attachment: File,
) {
  if (!ALLOWED_ATTACHMENT_TYPES.has(attachment.type)) {
    throw new Error("Attachments must be a JPEG, PNG, WebP image, or PDF.");
  }
  if (attachment.size <= 0 || attachment.size > MAX_ATTACHMENT_BYTES) {
    throw new Error("Attachments must be between 1 byte and 10 MB.");
  }

  const safeName = attachment.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-120) || "attachment";
  const path = `${partnerId}/${crypto.randomUUID()}-${safeName}`;
  const { error } = await admin.storage.from("partner-support").upload(
    path,
    attachment,
    { contentType: attachment.type, upsert: false },
  );
  if (error) throw new Error(`Could not upload attachment: ${error.message}`);
  return { path, name: safeName, type: attachment.type };
}

export async function signPartnerSupportAttachments(
  admin: AdminClient,
  messages: Array<{ attachment_path: string | null }>,
) {
  return Promise.all(messages.map(async (message) => {
    if (!message.attachment_path) return null;
    const { data, error } = await admin.storage
      .from("partner-support")
      .createSignedUrl(message.attachment_path, 300);
    if (error) {
      console.error("[partner-support] Could not sign attachment:", error.message);
      return null;
    }
    return data.signedUrl;
  }));
}
