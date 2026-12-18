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
    void (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
        if (active && profile?.role === "partner") {
          router.replace("/partner/dashboard");
          return;
        }
      }
      if (active) setCheckingSession(false);
    })();
    return () => { active = false; };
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
