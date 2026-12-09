import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import type { Database, ProfileRole } from "@/types/database";

const protectedRoute = (pathname: string) =>
  pathname.startsWith("/admin/") ||
  pathname === "/admin" ||
  pathname.startsWith("/partner/") ||
  pathname === "/partner" ||
  pathname.startsWith("/dashboard/") ||
  pathname === "/dashboard";

function redirectWithCookies(response: NextResponse, request: NextRequest, pathname: string) {
  const destination = request.nextUrl.clone();
  destination.pathname = pathname;
  destination.search = "";
  const redirect = NextResponse.redirect(destination);
  for (const cookie of response.cookies.getAll()) {
    redirect.cookies.set(cookie);
  }
  return redirect;
}

export async function middleware(request: NextRequest) {
  const pathname = request.nextUrl.pathname;
  if (pathname === "/admin/login" || pathname === "/partner/login") {
    return NextResponse.next({ request });
  }
  if (!protectedRoute(pathname)) {
    return NextResponse.next({ request });
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !supabaseAnonKey) {
    const fallback = pathname.startsWith("/admin/") || pathname === "/admin"
      ? "/admin/login"
      : pathname.startsWith("/partner/") || pathname === "/partner"
        ? "/partner/login"
        : "/login";
    return redirectWithCookies(NextResponse.next({ request }), request, fallback);
  }

  let response = NextResponse.next({ request });
  const supabase = createServerClient<Database>(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        for (const { name, value } of cookiesToSet) {
          request.cookies.set(name, value);
        }
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options);
        }
      },
    },
  });

  const { data: { user }, error: authError } = await supabase.auth.getUser();
  const adminRoute = pathname.startsWith("/admin/") || pathname === "/admin";
  const partnerRoute = pathname.startsWith("/partner/") || pathname === "/partner";
  if (authError || !user) {
    const loginPath = adminRoute ? "/admin/login" : partnerRoute ? "/partner/login" : "/login";
    return redirectWithCookies(response, request, loginPath);
  }

  if (adminRoute || partnerRoute || pathname === "/dashboard" || pathname.startsWith("/dashboard/")) {
    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("role, is_suspended")
      .eq("id", user.id)
      .maybeSingle();

    if (profileError || !profile || profile.is_suspended) {
      return redirectWithCookies(response, request, "/login");
    }

    const role = profile.role as ProfileRole;
    if (adminRoute && role !== "admin") {
      return redirectWithCookies(response, request, "/dashboard");
    }
    if (partnerRoute && role !== "partner") {
      return redirectWithCookies(response, request, "/dashboard");
    }
  }

  return response;
}

export const config = {
  matcher: ["/admin/:path*", "/partner/:path*", "/dashboard/:path*"],
};
