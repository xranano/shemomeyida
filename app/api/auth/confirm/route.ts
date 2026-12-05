import { NextResponse } from "next/server";
import { confirmEmail } from "@/lib/auth/confirm";
import { AuthUnavailableError } from "@/lib/auth/ports";
import { cookieSession } from "@/lib/auth/session";
import { appBaseUrl } from "@/lib/shops/registry";

/**
 * GET /api/auth/confirm: the link in the sign-up confirmation email.
 * Always redirects to one of our own fixed pages; nothing from the link picks the destination.
 */
export async function GET(request: Request) {
  let path: string;
  try {
    path = await confirmEmail(new URL(request.url), { confirmer: await cookieSession() });
  } catch (error) {
    if (!(error instanceof AuthUnavailableError)) throw error;
    console.error("[auth] email confirmation unavailable:", error.message);
    path = "/sign-in?error=auth_unavailable";
  }
  const response = NextResponse.redirect(new URL(path, appBaseUrl()));
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
