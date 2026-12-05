import { requireUser } from "@/lib/auth";
import { authUnavailableResponse } from "@/lib/auth/authenticate";
import { dbUserDirectory } from "@/lib/auth/directory";
import { buildMe } from "@/lib/auth/me";
import { AuthUnavailableError } from "@/lib/auth/ports";

// I9a: the signed-in user and how far their setup is (card, mandate, chat-agent secret).
// Send the Supabase access token as `Authorization: Bearer <token>`.
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  const auth = await requireUser(request);
  if (!auth.ok) return auth.response;

  try {
    const me = await buildMe(auth.user, dbUserDirectory());
    // Per-user data: never cache it in a shared cache.
    return Response.json(me, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    if (!(error instanceof AuthUnavailableError)) throw error;
    console.error("[auth/me] summary unavailable:", error.message);
    return authUnavailableResponse();
  }
}
