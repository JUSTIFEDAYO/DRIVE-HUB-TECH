"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import type { ProfileRole } from "@/types/database";
import { createAuthBrowserClient, waitForAuthSession } from "@/app/(auth)/login/auth-client";

type AuthAudience = "customer" | "partner" | "admin";
type AccountType = "user" | "partner";

const audienceLabel: Record<AuthAudience, string> = {
  customer: "Customer",
  partner: "Partner",
  admin: "Admin",
};

function dashboardPath(role: ProfileRole) {
  if (role === "admin") return "/admin/dashboard";
  if (role === "partner") return "/partner/dashboard";
  return "/dashboard";
}

export function AuthForm({
  mode,
  audience = "customer",
}: {
  mode: "login" | "register";
  audience?: AuthAudience;
}) {
  const router = useRouter();
  const [accountType, setAccountType] = useState<AccountType>("user");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsSubmitting(true);
    setMessage("");
    setError("");

    const formData = new FormData(event.currentTarget);
    const email = String(formData.get("email") ?? "").trim().toLowerCase();
    const password = String(formData.get("password") ?? "");
    try {
      const supabase = createAuthBrowserClient();
      if (mode === "register") {
        const companyName = String(formData.get("companyName") ?? "").trim();
        const contactName = String(formData.get("contactName") ?? "").trim();
        const phone = String(formData.get("phone") ?? "").trim();
        const city = String(formData.get("city") ?? "");
        const siteUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim() || window.location.origin;
        const emailRedirectTo = `${siteUrl.replace(/\/+$/, "")}/login`;
        const { data, error: signupError } = await supabase.auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo,
            data: {
              requested_role: accountType,
              ...(accountType === "partner" ? { business_name: companyName } : {}),
            },
          },
        });

        if (signupError) throw signupError;

        if (accountType === "partner") {
          if (data.session) {
            const { error: profileUpdateError } = await supabase
              .from("profiles")
              .update({ business_name: companyName })
              .eq("id", data.user?.id ?? "");
            if (profileUpdateError) throw profileUpdateError;
          }

          const applicationResponse = await fetch("/api/partners", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ companyName, contactName, phone, email, city }),
          });
          const applicationData: unknown = await applicationResponse.json();
          if (!applicationResponse.ok) {
            const applicationError =
              typeof applicationData === "object" &&
              applicationData !== null &&
              "error" in applicationData &&
              typeof applicationData.error === "string"
                ? applicationData.error
                : "Your account was created, but the partner application could not be submitted.";
            throw new Error(applicationError);
          }
        }

        if (data.session) {
          setMessage(
            accountType === "partner"
              ? "Partner account created! You can now access your Partner Portal to submit your KYC documents for verification."
              : "Account created. You can now sign in.",
          );
        } else {
          setMessage(
            accountType === "partner"
              ? "Account and partner application created. Check your email to confirm the account. Partner dashboard access requires administrator approval."
              : "Account created. Check your email to confirm your account before signing in.",
          );
        }
        return;
      }

      const { data, error: loginError } = await supabase.auth.signInWithPassword({
        email,
        password,
      });
      if (loginError) throw loginError;
      if (!data.user) throw new Error("Could not load the signed-in account.");

      const persistedSession = await waitForAuthSession(supabase, data.user.id);
      if (!persistedSession) {
        throw new Error("Sign-in succeeded, but the session could not be saved. Please try again.");
      }

      const { data: profile, error: profileError } = await supabase
        .from("profiles")
        .select("role, is_suspended")
        .eq("id", data.user.id)
        .maybeSingle();

      if (profileError) throw profileError;
      if (!profile || profile.is_suspended) {
        await supabase.auth.signOut();
        throw new Error("This account is unavailable. Contact DriveHub support.");
      }

      const role = profile.role as ProfileRole;
      if (
        (audience === "partner" && role !== "partner") ||
        (audience === "admin" && role !== "admin")
      ) {
        await supabase.auth.signOut();
        throw new Error(
          `This account does not have ${audienceLabel[audience].toLowerCase()} portal access.`,
        );
      }

      router.replace(dashboardPath(role));
      router.refresh();
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : "Authentication could not be completed.",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  const isRegister = mode === "register";
  const isPartnerRegistration = isRegister && accountType === "partner";

  return (
    <form onSubmit={submit} className="space-y-5">
      {isRegister && (
        <fieldset>
          <legend className="field-label">I want to create a</legend>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {(["user", "partner"] as const).map((type) => (
              <label
                key={type}
                className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 ${
                  accountType === type
                    ? "border-[#F59E0B] bg-[#F59E0B]/10"
                    : "border-slate-200"
                }`}
              >
                <input
                  type="radio"
                  name="accountType"
                  value={type}
                  checked={accountType === type}
                  onChange={() => setAccountType(type)}
                  className="mt-1"
                />
                <span>
                  <span className="block font-black">
                    {type === "user" ? "Customer account" : "Partner account"}
                  </span>
                  <span className="mt-1 block text-sm text-slate-500">
                    {type === "user"
                      ? "Book and manage your rides."
                      : "Apply to list and manage a fleet."}
                  </span>
                </span>
              </label>
            ))}
          </div>
          {isPartnerRegistration && (
            <p className="mt-3 rounded-lg bg-amber-50 p-3 text-sm leading-6 text-amber-900">
              Partner access requires administrator approval. Your profile role
              cannot be self-assigned.
            </p>
          )}
        </fieldset>
      )}

      {isPartnerRegistration && (
        <>
          <div>
            <label className="field-label" htmlFor="companyName">Business name</label>
            <input className="field" id="companyName" name="companyName" required maxLength={160} />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="field-label" htmlFor="contactName">Contact name</label>
              <input className="field" id="contactName" name="contactName" required maxLength={120} />
            </div>
            <div>
              <label className="field-label" htmlFor="phone">Phone</label>
              <input className="field" id="phone" name="phone" required maxLength={40} />
            </div>
          </div>
          <div>
            <label className="field-label" htmlFor="city">Operating city</label>
            <select className="field" id="city" name="city" defaultValue="" required>
              <option value="" disabled>Select city</option>
              <option value="Akure">Akure</option>
              <option value="Ondo City">Ondo City</option>
            </select>
          </div>
        </>
      )}

      <div>
        <label className="field-label" htmlFor="email">Email address</label>
        <input
          className="field"
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          required
        />
      </div>
      <div>
        <label className="field-label" htmlFor="password">Password</label>
        <input
          className="field"
          id="password"
          name="password"
          type="password"
          autoComplete={isRegister ? "new-password" : "current-password"}
          minLength={isRegister ? 8 : undefined}
          required
        />
      </div>

      {error && (
        <p className="rounded-lg bg-red-50 px-4 py-3 text-sm font-bold text-red-700" role="alert">
          {error}
        </p>
      )}
      {message && (
        <p className="rounded-lg bg-emerald-50 px-4 py-3 text-sm font-bold text-emerald-800" role="status">
          {message}
        </p>
      )}

      <button className="primary-button w-full" type="submit" disabled={isSubmitting}>
        {isSubmitting
          ? "Please wait..."
          : isRegister
            ? isPartnerRegistration ? "Create Account & Apply" : "Create Account"
            : `Log In${audience === "customer" ? "" : ` as ${audienceLabel[audience]}`}`}
      </button>

      <p className="text-center text-sm text-slate-600">
        {isRegister ? "Already have an account? " : "New to DriveHub? "}
        <Link
          className="font-black text-[#0F172A] underline decoration-[#F59E0B] underline-offset-4"
          href={isRegister ? "/login" : "/register"}
        >
          {isRegister ? "Log in" : "Create an account"}
        </Link>
      </p>
    </form>
  );
}
