"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { AuthForm } from "@/app/(auth)/login/AuthForm";
import { AuthPageFrame } from "@/app/(auth)/login/AuthPageFrame";
import { createAuthBrowserClient, isMissingAuthSessionError } from "@/app/(auth)/login/auth-client";

export default function PartnerLoginPage() {
  const router = useRouter();
  const supabase = useMemo(() => createAuthBrowserClient(), []);
  const [checkingSession, setCheckingSession] = useState(true);
  const [sessionError, setSessionError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const timeout = window.setTimeout(() => {
      if (active) {
        setSessionError("Session check timed out. You can still sign in below.");
        setCheckingSession(false);
      }
    }, 10_000);
    void (async () => {
      try {
        const { data, error } = await supabase.auth.getSession();
        if (error && !isMissingAuthSessionError(error)) throw error;
        const session = data.session;
        if (session) {
          const { data: profile, error: profileError } = await supabase.from("profiles").select("role").eq("id", session.user.id).maybeSingle();
          if (profileError) throw profileError;
          if (active && profile?.role === "partner") {
            router.replace("/partner/dashboard");
            return;
          }
        }
      } catch (error) {
        if (active) setSessionError(error instanceof Error ? error.message : "Could not check your session.");
      } finally {
        if (active) setCheckingSession(false);
      }
    })();
    return () => { active = false; window.clearTimeout(timeout); };
  }, [router, supabase]);

  if (checkingSession) {
    return <AuthPageFrame eyebrow="Partner portal" title="Checking session" description="Checking your partner account."><p className="text-sm text-slate-600">Please wait…</p></AuthPageFrame>;
  }

  return (
    <AuthPageFrame
      eyebrow="Partner portal"
      title="Partner log in"
      description="Sign in with an account that has an administrator-approved partner role."
    >
      {sessionError && <p role="status" className="mb-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{sessionError}</p>}
      <AuthForm mode="login" audience="partner" />
    </AuthPageFrame>
  );
}
