"use client";

import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export function createAuthBrowserClient() {
  return createSupabaseBrowserClient();
}

export function isMissingAuthSessionError(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const candidate = error as { name?: unknown; message?: unknown };
  return candidate.name === "AuthSessionMissingError" ||
    (typeof candidate.message === "string" && /auth session missing/i.test(candidate.message));
}

export async function waitForAuthSession(
  supabase: ReturnType<typeof createAuthBrowserClient>,
  expectedUserId: string,
) {
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const { data, error } = await supabase.auth.getSession();
    if (error && !isMissingAuthSessionError(error)) throw error;
    if (data.session?.user.id === expectedUserId) return data.session;
    await new Promise((resolve) => window.setTimeout(resolve, 50));
  }

  return null;
}
