import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

/**
 * Keeps the Supabase session cookie fresh (Ilo, I9b). Server components can read cookies but
 * not write them, so an expired access token is refreshed here, before the page renders.
 *
 * This does NOT protect anything. Every page, action and route still checks the user itself
 * (getSessionUser / getCaller). A redirect here would be one more place to forget a path.
 */
export async function middleware(request: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) return NextResponse.next({ request });

  let response = NextResponse.next({ request });
  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(cookiesToSet, headers) {
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) response.cookies.set(name, value, options);
        // Supabase's no-cache headers, so a CDN never hands one user's cookie to another.
        for (const [key, value] of Object.entries(headers)) response.headers.set(key, value);
      },
    },
  });

  // Refreshes the token when it is close to expiry. The result itself is not used here.
  await supabase.auth.getUser();
  return response;
}

export const config = {
  // Skip static files, images, the shop's public API and machine-to-machine routes that use
  // Bearer or agent secrets (they never rely on the cookie).
  matcher: ["/((?!_next/static|_next/image|favicon.ico|api/shop|api/mcp|api/watcher|\\.well-known|.*\\.(?:svg|png|jpg|jpeg|gif|webp|woff2?)$).*)"],
};
