import { z } from "zod";
import { email, MAX_PASSWORD_LENGTH, MIN_NEW_PASSWORD_LENGTH, type AuthFormCode } from "./password";
import type { PasswordAuth, PasswordResetSender, PasswordUpdater } from "./ports";

export type PasswordFormResult = { ok: true } | { ok: false; code: AuthFormCode };

const ResetRequestInput = z.object({ email });

/**
 * "Forgot password": emails a reset link. The same answer whether or not the email has an
 * account, so the form can't be used to find accounts.
 */
export async function requestPasswordReset(
  input: unknown,
  deps: { sender: PasswordResetSender; appUrl: string },
): Promise<PasswordFormResult> {
  const parsed = ResetRequestInput.safeParse(input);
  if (!parsed.success) return { ok: false, code: "invalid_request" };

  // type=recovery tells /api/auth/confirm to send the user on to /reset-password.
  const redirectUrl = new URL("/api/auth/confirm?type=recovery", deps.appUrl).toString();
  const outcome = await deps.sender.sendPasswordReset(parsed.data.email, redirectUrl);
  return outcome.ok ? { ok: true } : { ok: false, code: outcome.reason };
}

/** Checks a new password and asks the provider to set it. Short ones never reach the provider. */
async function updateTo(password: unknown, updater: PasswordUpdater): Promise<PasswordFormResult> {
  const parsed = z.string().max(MAX_PASSWORD_LENGTH).safeParse(password);
  if (!parsed.success) return { ok: false, code: "invalid_request" };
  if (parsed.data.length < MIN_NEW_PASSWORD_LENGTH) return { ok: false, code: "weak_password" };

  const outcome = await updater.updatePassword(parsed.data);
  return outcome.ok ? { ok: true } : { ok: false, code: outcome.reason };
}

/** After a reset link: the link already signed the user in, so only the new password is asked. */
export async function setNewPassword(input: { password: unknown }, deps: { updater: PasswordUpdater }) {
  return updateTo(input.password, deps.updater);
}

/**
 * From the profile page: the current password is checked first, so someone at an unlocked
 * computer can't take over the account by changing it.
 */
export async function changePassword(
  input: { currentPassword: unknown; newPassword: unknown },
  deps: { auth: Pick<PasswordAuth, "signInWithPassword">; updater: PasswordUpdater; email: string },
): Promise<PasswordFormResult> {
  const current = z.string().min(1).max(MAX_PASSWORD_LENGTH).safeParse(input.currentPassword);
  if (!current.success) return { ok: false, code: "wrong_current_password" };

  const check = await deps.auth.signInWithPassword(deps.email, current.data);
  if (!check.ok) return { ok: false, code: "wrong_current_password" };

  return updateTo(input.newPassword, deps.updater);
}
