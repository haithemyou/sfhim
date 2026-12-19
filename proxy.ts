import { NextResponse, type NextRequest } from "next/server";
import { hasSupabasePublicEnv } from "@/lib/supabase/env";
import { updateSession } from "@/lib/supabase/proxy-session";

/**
 * First gate for /admin/*: no valid Supabase session → login page.
 * (The real authorization — "is this user an admin?" — is re-checked in the admin
 * layout, in every server action / route handler, and by Row Level Security.)
 */
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const isLogin = pathname === "/admin/login";

  if (!hasSupabasePublicEnv()) {
    return isLogin ? NextResponse.next() : NextResponse.redirect(new URL("/admin/login", request.url));
  }
  const { response, user } = await updateSession(request);
  if (!user && !isLogin) {
    const url = request.nextUrl.clone();
    url.pathname = "/admin/login";
    url.search = "";
    return NextResponse.redirect(url);
  }
  return response;
}

export const config = { matcher: ["/admin/:path*"] };
