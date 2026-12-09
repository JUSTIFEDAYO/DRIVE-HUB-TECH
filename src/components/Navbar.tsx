"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { ProfileRole } from "@/types/database";
import { createAuthBrowserClient } from "@/app/(auth)/login/auth-client";

type NavUser = {
  email: string;
  role: ProfileRole | null;
};

function dashboardPath(role: ProfileRole) {
  if (role === "admin") return "/admin/dashboard";
  if (role === "partner") return "/partner/dashboard";
  return "/dashboard";
}

export function Navbar() {
  const [open, setOpen] = useState(false);
  const [user, setUser] = useState<NavUser | null>(null);
  const [authError, setAuthError] = useState("");

  useEffect(() => {
    let active = true;
    let supabase: ReturnType<typeof createAuthBrowserClient>;

    try {
      supabase = createAuthBrowserClient();
    } catch {
      return;
    }

    async function syncUser(userId: string | null, email: string | null) {
      if (!userId || !email) {
        if (active) setUser(null);
        return;
      }

      const { data: profile, error } = await supabase
        .from("profiles")
        .select("role")
        .eq("id", userId)
        .maybeSingle();

      if (active) {
        setUser({
          email,
          role: !error && profile ? (profile.role as ProfileRole) : null,
        });
      }
    }

    void supabase.auth.getSession().then(({ data }) => {
      void syncUser(data.session?.user.id ?? null, data.session?.user.email ?? null);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      void syncUser(session?.user.id ?? null, session?.user.email ?? null);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  async function signOut() {
    try {
      const supabase = createAuthBrowserClient();
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
      setUser(null);
      setAuthError("");
      setOpen(false);
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : "Could not sign out.");
    }
  }

  return (
    <nav className="sticky top-0 z-50 border-b border-white/10 bg-[#0F172A] text-white">
      <div className="container-shell flex min-h-[76px] items-center justify-between gap-3">
        <Link href="/" className="shrink-0 whitespace-nowrap text-xl font-black tracking-tight" aria-label="DriveHub home">
          DRIVE<span className="text-[#F59E0B]">HUB</span>
        </Link>
        <button
          type="button"
          className="shrink-0 rounded-lg border border-white/20 px-3 py-2 xl:hidden"
          aria-expanded={open}
          aria-label="Toggle navigation"
          onClick={() => setOpen((value) => !value)}
        >
          Menu
        </button>
        <div className={`${open ? "flex" : "hidden"} absolute left-0 top-full w-full flex-col gap-5 border-t border-white/10 bg-[#0F172A] px-5 py-5 xl:static xl:flex xl:w-auto xl:flex-row xl:flex-wrap xl:items-center xl:gap-5 xl:border-0 xl:p-0`}>
          <Link className="whitespace-nowrap font-bold text-slate-200 hover:text-[#F59E0B]" href="/#services">Services</Link>
          <Link className="whitespace-nowrap font-bold text-slate-200 hover:text-[#F59E0B]" href="/#fleet">Fleet</Link>
          <Link className="whitespace-nowrap font-bold text-slate-200 hover:text-[#F59E0B]" href="/book">Book Now</Link>
          <Link className="whitespace-nowrap font-bold text-slate-200 hover:text-[#F59E0B]" href="/#partners">Partner With Us</Link>
          <div className="flex flex-col gap-4 border-t border-white/10 pt-4 xl:flex-row xl:items-center xl:border-l xl:border-t-0 xl:pl-5 xl:pt-0">
            {user ? (
              <>
                <Link
                  className="whitespace-nowrap font-bold text-slate-200 hover:text-[#F59E0B]"
                  href={user.role ? dashboardPath(user.role) : "/dashboard"}
                  onClick={() => setOpen(false)}
                >
                  Dashboard
                </Link>
                <button
                  className="whitespace-nowrap text-left font-bold text-slate-300 hover:text-[#F59E0B]"
                  type="button"
                  onClick={signOut}
                >
                  Sign Out
                </button>
              </>
            ) : (
              <>
                <details className="relative">
                  <summary className="cursor-pointer list-none whitespace-nowrap font-bold text-slate-200 hover:text-[#F59E0B]">
                    Log In <span aria-hidden="true">⌄</span>
                  </summary>
                  <div className="mt-3 flex flex-col gap-3 rounded-xl border border-white/10 bg-[#172338] p-4 xl:absolute xl:right-0 xl:top-full xl:z-10 xl:mt-4 xl:min-w-48 xl:shadow-xl">
                    <Link href="/login" onClick={() => setOpen(false)}>Customer Login</Link>
                    <Link href="/partner/login" onClick={() => setOpen(false)}>Partner Login</Link>
                    <Link href="/admin/login" onClick={() => setOpen(false)}>Admin Portal</Link>
                  </div>
                </details>
                <Link
                  className="inline-flex min-h-10 items-center justify-center rounded-lg bg-[#F59E0B] px-4 font-black text-[#0F172A]"
                  href="/register"
                  onClick={() => setOpen(false)}
                >
                  Sign Up
                </Link>
              </>
            )}
          </div>
          {authError && (
            <p className="max-w-xs text-sm font-semibold text-red-200" role="alert">
              {authError}
            </p>
          )}
        </div>
      </div>
    </nav>
  );
}
