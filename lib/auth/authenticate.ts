import type { ApiError } from "@/lib/contracts";
import { getCurrentUser, type CurrentUserDeps, type Principal } from "./currentUser";
import { AuthUnavailableError } from "./ports";

export type AuthenticateResult = { ok: true; user: Principal } | { ok: false; response: Response };

// Georgian copy: to be checked by a native speaker (AGENTS.md: Georgian user-facing text).
const NOT_SIGNED_IN: ApiError = {
  error: "not_signed_in",
  message_ka: "გთხოვთ, შეხვიდეთ სისტემაში.",
};

const AUTH_UNAVAILABLE: ApiError = {
  error: "auth_unavailable",
  message_ka: "შესვლის შემოწმება ახლა ვერ ხერხდება. სცადეთ ცოტა ხანში.",
};

function errorResponse(body: ApiError, status: number): Response {
  return Response.json(body, { status });
}

/** The 503 a route returns when the auth provider or our users table cannot be asked. */
export function authUnavailableResponse(): Response {
  return errorResponse(AUTH_UNAVAILABLE, 503);
}

/**
 * The signed-in user, or the error response a route should return as-is.
 * Usage in a route: `const auth = await authenticate(request, deps); if (!auth.ok) return auth.response;`
 */
export async function authenticate(request: Request, deps: CurrentUserDeps): Promise<AuthenticateResult> {
  let user: Principal | null;
  try {
    user = await getCurrentUser(request, deps);
  } catch (error) {
    if (!(error instanceof AuthUnavailableError)) throw error;
    // Log the cause for us; the caller only gets the generic message. Never log the token.
    console.error("[auth] sign-in check unavailable:", error.message);
    return { ok: false, response: authUnavailableResponse() };
  }
  if (!user) return { ok: false, response: errorResponse(NOT_SIGNED_IN, 401) };
  return { ok: true, user };
}
