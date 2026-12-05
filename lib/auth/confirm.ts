import type { ConfirmationLink, EmailConfirmer } from "./ports";

export interface ConfirmDeps {
  confirmer: EmailConfirmer;
}

/**
 * Handles the link from the confirmation email and says where to send the browser next.
 * The answer is always one of our own fixed paths, never something taken from the link.
 */
export async function confirmEmail(url: URL, deps: ConfirmDeps): Promise<string> {
  const link = readLink(url.searchParams);
  if (link && (await deps.confirmer.confirm(link))) return "/sign-in?confirmed=1";
  return "/sign-in?error=link_invalid";
}

/** Only sign-up confirmations are handled here; password-reset or magic links are not. */
const CONFIRMATION_TYPES = new Set(["signup", "email"]);

function readLink(params: URLSearchParams): ConfirmationLink | null {
  const code = params.get("code");
  if (code) return { kind: "code", code };

  const tokenHash = params.get("token_hash");
  const type = params.get("type");
  if (tokenHash && type && CONFIRMATION_TYPES.has(type)) return { kind: "token_hash", tokenHash };

  return null;
}
