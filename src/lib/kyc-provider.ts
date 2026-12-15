import "server-only";

export type KycDocumentType = "nin" | "drivers_license";

export interface KycVerificationRequest {
  documentType: KycDocumentType;
  documentNumber: string;
  firstName?: string;
  lastName?: string;
}

export interface KycVerificationResult {
  verified: boolean;
  mode: "dojah" | "prembly" | "manual_review";
  status: "verified" | "pending_manual_review" | "failed";
  reference?: string;
  message: string;
}

export async function verifyNigerianKyc(
  input: KycVerificationRequest,
): Promise<KycVerificationResult> {
  const docNumber = input.documentNumber.trim();
  if (!docNumber) {
    return {
      verified: false,
      mode: "manual_review",
      status: "failed",
      message: "Document number is required.",
    };
  }

  const dojahAppId = process.env.DOJAH_APP_ID?.trim();
  const dojahApiKey = process.env.DOJAH_API_KEY?.trim();

  if (dojahAppId && dojahApiKey) {
    const endpoint =
      input.documentType === "nin"
        ? `https://api.dojah.io/api/v1/kyc/nin?nin=${encodeURIComponent(docNumber)}`
        : `https://api.dojah.io/api/v1/kyc/dl?license_number=${encodeURIComponent(docNumber)}`;

    try {
      const response = await fetch(endpoint, {
        headers: {
          AppId: dojahAppId,
          Authorization: dojahApiKey,
        },
        cache: "no-store",
      });

      const payload = (await response.json()) as { entity?: Record<string, unknown>; error?: string };
      if (response.ok && payload.entity) {
        return {
          verified: true,
          mode: "dojah",
          status: "verified",
          message: `${input.documentType.toUpperCase()} verified via Dojah.`,
        };
      }
      return {
        verified: false,
        mode: "dojah",
        status: "failed",
        message: payload.error ?? "Dojah verification failed.",
      };
    } catch {
      return {
        verified: false,
        mode: "manual_review",
        status: "pending_manual_review",
        message: "Dojah unreachable; queued for manual admin review.",
      };
    }
  }

  const premblyApiKey = process.env.PREMBLY_API_KEY?.trim();
  if (premblyApiKey) {
    const endpoint =
      input.documentType === "nin"
        ? "https://api.prembly.com/identitypass/verification/vnin"
        : "https://api.prembly.com/identitypass/verification/drivers_license";

    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "x-api-key": premblyApiKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ number: docNumber }),
        cache: "no-store",
      });

      const payload = (await response.json()) as { status?: boolean; detail?: string };
      if (response.ok && payload.status) {
        return {
          verified: true,
          mode: "prembly",
          status: "verified",
          message: `${input.documentType.toUpperCase()} verified via Prembly.`,
        };
      }
      return {
        verified: false,
        mode: "prembly",
        status: "failed",
        message: payload.detail ?? "Prembly verification failed.",
      };
    } catch {
      return {
        verified: false,
        mode: "manual_review",
        status: "pending_manual_review",
        message: "Prembly unreachable; queued for manual admin review.",
      };
    }
  }

  return {
    verified: false,
    mode: "manual_review",
    status: "pending_manual_review",
    message: "Automated KYC provider not configured; queued for manual admin review.",
  };
}
