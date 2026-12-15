import "server-only";

export interface EmailNotificationPayload {
  to: string;
  subject: string;
  html: string;
}

export interface WhatsAppNotificationPayload {
  to: string;
  message: string;
}

export async function sendEmailNotification(payload: EmailNotificationPayload): Promise<{
  sent: boolean;
  provider: "resend" | "noop";
}> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const fromEmail = process.env.RESEND_FROM_EMAIL?.trim() || "DriveHub <noreply@drivehub.ng>";

  if (!apiKey) {
    console.info("[notifications:noop:email]", { to: payload.to, subject: payload.subject });
    return { sent: false, provider: "noop" };
  }

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [payload.to],
        subject: payload.subject,
        html: payload.html,
      }),
    });

    return { sent: response.ok, provider: "resend" };
  } catch (error) {
    console.error("[notifications:resend:error]", error);
    return { sent: false, provider: "resend" };
  }
}

export async function sendWhatsAppNotification(payload: WhatsAppNotificationPayload): Promise<{
  sent: boolean;
  provider: "termii" | "noop";
}> {
  const apiKey = process.env.TERMII_API_KEY?.trim();
  const senderId = process.env.TERMII_SENDER_ID?.trim() || "DriveHub";

  if (!apiKey) {
    console.info("[notifications:noop:whatsapp]", { to: payload.to, message: payload.message });
    return { sent: false, provider: "noop" };
  }

  try {
    const response = await fetch("https://api.ng.termii.com/api/sms/send", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        to: payload.to,
        from: senderId,
        sms: payload.message,
        type: "plain",
        channel: "whatsapp",
        api_key: apiKey,
      }),
    });

    return { sent: response.ok, provider: "termii" };
  } catch (error) {
    console.error("[notifications:termii:error]", error);
    return { sent: false, provider: "termii" };
  }
}
