import type { ConfirmationLink, EmailConfirmer, LinkPurpose } from "./ports";

export interface ConfirmDeps {
  confirmer: EmailConfirmer;
}

// Where each kind of link lands. Always our own fixed paths, never something taken from the link.
const DESTINATIONS: Record<LinkPurpose, { ok: string; failed: string }> = {
  signup: { ok: "/sign-in?confirmed=1", failed: "/sign-in?error=link_invalid" },
  recovery: { ok: "/reset-password", failed: "/forgot-password?error=link_invalid" },
};

/** Handles a link from a sign-up or password-reset email and says where to send the browser next. */
export async function confirmEmail(url: URL, deps: ConfirmDeps): Promise<string> {
  const purpose = readPurpose(url.searchParams);
  if (!purpose) return DESTINATIONS.signup.failed;

  const link = readLink(url.searchParams, purpose);
  const confirmed = link !== null && (await deps.confirmer.confirm(link));
  return confirmed ? DESTINATIONS[purpose].ok : DESTINATIONS[purpose].failed;
}

/** No type means a sign-up code link. Other types (magic link, email change) are not handled here. */
function readPurpose(params: URLSearchParams): LinkPurpose | null {
  const type = params.get("type");
  if (type === null || type === "signup" || type === "email") return "signup";
  if (type === "recovery") return "recovery";
  return null;
}

function readLink(params: URLSearchParams, purpose: LinkPurpose): ConfirmationLink | null {
  const code = params.get("code");
  if (code) return { kind: "code", code, purpose };

  const tokenHash = params.get("token_hash");
  if (tokenHash) return { kind: "token_hash", tokenHash, purpose };

  return null;
}
