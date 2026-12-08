"use client";

import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";

/** A browser client using only the public Supabase anon key. */
export function createSupabaseBrowserClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    throw new Error("Supabase public environment variables are not configured.");
  }

  return createClient<Database>(url, anonKey);
}
