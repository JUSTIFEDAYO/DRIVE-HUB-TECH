"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { AuthForm } from "@/app/(auth)/login/AuthForm";
import { AuthPageFrame } from "@/app/(auth)/login/AuthPageFrame";
import { createAuthBrowserClient } from "@/app/(auth)/login/auth-client";

export default function PartnerLoginPage() {
  const router = useRouter();
  const supabase = useMemo(() => createAuthBrowserClient(), []);
  const [checkingSession, setCheckingSession] = useState(true);

  useEffect(() => {
    let active = true;
    let timedOut = false;
    const timeout = window.setTimeout(() => {
      timedOut = true;
      if (active) {
        setCheckingSession(false);
      }
    }, 5_000);
    void (async () => {
      try {
        const { data, error } = await supabase.auth.getSession();
        if (!active || timedOut || error) return;
        const session = data.session;
        if (!session) return;

        const { data: userData, error: userError } = await supabase.auth.getUser(session.access_token);
        if (
          !active ||
          timedOut ||
          userError ||
          !userData.user ||
          userData.user.id !== session.user.id
        ) return;

        const { data: profile, error: profileError } = await supabase
          .from("profiles")
          .select("role")
          .eq("id", userData.user.id)
          .maybeSingle();
        if (!active || timedOut || profileError) return;
        if (profile?.role === "partner") router.replace("/partner/dashboard");
      } catch {
        // A failed or expired session check should leave the sign-in form available.
      } finally {
        window.clearTimeout(timeout);
        if (active && !timedOut) setCheckingSession(false);
      }
    })();
    return () => {
      active = false;
      window.clearTimeout(timeout);
    };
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
      <AuthForm mode="login" audience="partner" />
    </AuthPageFrame>
  );
}
