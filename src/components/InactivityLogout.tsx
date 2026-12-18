"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type InactivityLogoutProps = {
  timeoutMs?: number;
  warningMs?: number;
  loginPath?: string;
};

const STORAGE_KEY = "drivehub-last-activity";
const THROTTLE_MS = 10_000;

export function InactivityLogout({
  timeoutMs = 15 * 60 * 1000,
  warningMs = 60 * 1000,
  loginPath = "/login",
}: InactivityLogoutProps) {
  const router = useRouter();
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  const signingOutRef = useRef(false);
  const [showWarning, setShowWarning] = useState(false);

  useEffect(() => {
    let lastThrottle = 0;
    const updateActivity = () => {
      const now = Date.now();
      if (now - lastThrottle < THROTTLE_MS) return;
      lastThrottle = now;
      try {
        localStorage.setItem(STORAGE_KEY, String(now));
      } catch {
        // Ignore storage errors
      }
      setShowWarning(false);
    };

    try {
      localStorage.setItem(STORAGE_KEY, String(Date.now()));
    } catch {
      // Ignore storage errors
    }

    const events: Array<keyof WindowEventMap> = [
      "mousemove",
      "mousedown",
      "keydown",
      "scroll",
      "touchstart",
    ];
    events.forEach((ev) => window.addEventListener(ev, updateActivity, { passive: true }));

    const interval = window.setInterval(async () => {
      let lastActivity = Date.now();
      try {
        const stored = Number(localStorage.getItem(STORAGE_KEY));
        if (Number.isFinite(stored) && stored > 0) {
          lastActivity = stored;
        }
      } catch {
        // Ignore storage errors
      }

      const elapsed = Date.now() - lastActivity;
      if (elapsed >= timeoutMs && !signingOutRef.current) {
        signingOutRef.current = true;
        window.clearInterval(interval);
        try {
          await supabase.auth.signOut();
        } catch {
          // Continue to the login page even if sign-out fails.
        }
        router.replace(`${loginPath}?reason=inactivity`);
      } else if (elapsed >= timeoutMs - warningMs) {
        setShowWarning(true);
      } else {
        setShowWarning(false);
      }
    }, 5_000);

    return () => {
      events.forEach((ev) => window.removeEventListener(ev, updateActivity));
      window.clearInterval(interval);
    };
  }, [loginPath, router, supabase, timeoutMs, warningMs]);

  if (!showWarning) return null;

  return (
    <div
      role="alert"
      className="fixed bottom-5 left-5 z-50 max-w-sm rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 shadow-xl"
    >
      <p className="font-bold">Session expiring soon</p>
      <p className="mt-1 text-xs">
        You will be signed out in under 1 minute due to inactivity.
      </p>
      <button
        type="button"
        onClick={() => {
          try {
            localStorage.setItem(STORAGE_KEY, String(Date.now()));
          } catch {
            // Ignore
          }
          setShowWarning(false);
        }}
        className="mt-2 rounded-lg bg-[#0F172A] px-3 py-1.5 text-xs font-semibold text-white"
      >
        Stay Signed In
      </button>
    </div>
  );
}
