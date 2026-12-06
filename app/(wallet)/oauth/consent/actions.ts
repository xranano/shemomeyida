"use server";

import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { oauthConsent } from "@/lib/auth/session";
import { consentPath, isAuthorizationId } from "@/lib/mcp/oauth";

// Anano (MCP OAuth): the Approve / Deny buttons on /oauth/consent. A server action is a public
// POST endpoint, so it checks the signed-in user itself; Supabase also checks that the
// authorization belongs to this session's user.

async function decide(formData: FormData, approve: boolean): Promise<void> {
  const id = formData.get("authorization_id");
  if (!isAuthorizationId(id)) redirect("/");
  if (!(await getSessionUser().catch(() => null))) {
    redirect(`/sign-in?next=${encodeURIComponent(consentPath(id))}`);
  }

  let target: string | null;
  try {
    target = await (await oauthConsent()).decide(id, approve);
  } catch (error) {
    console.error("[oauth] consent decision failed:", error instanceof Error ? error.message : error);
    target = null;
  }
  // Outside the try: redirect() works by throwing. Supabase's URL goes back to Claude's callback.
  redirect(target ?? `${consentPath(id)}&error=failed`);
}

export async function approveAction(formData: FormData): Promise<void> {
  await decide(formData, true);
}

export async function denyAction(formData: FormData): Promise<void> {
  await decide(formData, false);
}
