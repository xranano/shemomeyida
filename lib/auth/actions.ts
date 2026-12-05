"use server";

import { redirect } from "next/navigation";
import type { ApiError } from "@/lib/contracts";
import { appBaseUrl } from "@/lib/shops/registry";
import { supabaseLinkIssuer } from "./adminLinks";
import { dbUserDirectory } from "./directory";
import { memoryThrottle, type EmailLinkDeps } from "./emailLinks";
import { getSessionUser } from "./index";
import { signIn, signUp, type AuthFormCode } from "./password";
import { changePassword, requestPasswordReset, setNewPassword } from "./passwordReset";
import { AuthUnavailableError } from "./ports";
import { gmailAuthMailer } from "./mailer";
import { cookieSession } from "./session";

/**
 * Server actions for the auth forms. Use with React's useActionState:
 *
 *   const [state, formAction] = useActionState(signInAction, null);
 *   <form action={formAction}> <input name="email"> <input name="password" type="password"> </form>
 *   {state?.message_ka}
 *
 * Next.js checks that server actions come from our own origin, so no extra CSRF token is needed.
 */
export type AuthFormState = (ApiError & { ok: false }) | { ok: true; message_ka: string } | null;

// Georgian copy: to be checked by a native speaker. Informal register, like lib/wallet/errors.ts.
const MESSAGES_KA: Record<AuthFormCode | "auth_unavailable", string> = {
  invalid_request: "შეიყვანე სწორი ელფოსტა და პაროლი.",
  invalid_credentials: "ელფოსტა ან პაროლი არასწორია.",
  email_not_confirmed: "ჯერ დაადასტურე ელფოსტა: გახსენი ბმული, რომელიც გამოგიგზავნეთ.",
  account_not_ready: "ანგარიში ჯერ მზად არ არის. სცადე ცოტა ხანში.",
  weak_password: "პაროლი მინიმუმ 8 სიმბოლო უნდა იყოს.",
  rate_limited: "ძალიან ბევრი მცდელობაა. სცადე ცოტა ხანში.",
  wrong_current_password: "ახლანდელი პაროლი არასწორია.",
  same_password: "ახალი პაროლი ძველისგან უნდა განსხვავდებოდეს.",
  auth_unavailable: "შესვლის შემოწმება ახლა ვერ ხერხდება. სცადე ცოტა ხანში.",
};

const CHECK_EMAIL_KA = "თუ ეს ელფოსტა ახალია, დადასტურების ბმული გამოგიგზავნეთ. შეამოწმე ფოსტა.";
const RESET_SENT_KA = "თუ ამ ელფოსტით ანგარიში არსებობს, პაროლის აღდგენის ბმული გამოგიგზავნეთ.";
const PASSWORD_CHANGED_KA = "პაროლი შეიცვალა.";

// One sign-up or reset email per address per minute (per server instance).
const emailThrottle = memoryThrottle(60_000);

function emailLinkDeps(): EmailLinkDeps {
  return { links: supabaseLinkIssuer(), mailer: gmailAuthMailer(), throttle: emailThrottle, appUrl: appBaseUrl() };
}

function failed(code: AuthFormCode | "auth_unavailable"): AuthFormState {
  return { ok: false, error: code, message_ka: MESSAGES_KA[code] };
}

/** Turns a Supabase outage into a friendly form message. Anything else is a real bug and is rethrown. */
async function whenAvailable(label: string, run: () => Promise<AuthFormState>): Promise<AuthFormState> {
  try {
    return await run();
  } catch (error) {
    if (!(error instanceof AuthUnavailableError)) throw error;
    console.error(`[auth] ${label} unavailable:`, error.message);
    return failed("auth_unavailable");
  }
}

export async function signInAction(_previous: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const state = await whenAvailable("sign-in", async () => {
    const input = { email: formData.get("email"), password: formData.get("password") };
    const result = await signIn(input, { auth: await cookieSession(), directory: dbUserDirectory() });
    return result.ok ? { ok: true, message_ka: "" } : failed(result.code);
  });
  // Outside the try: redirect() works by throwing, and must not be caught.
  if (state?.ok) redirect("/");
  return state;
}

export async function signUpAction(_previous: AuthFormState, formData: FormData): Promise<AuthFormState> {
  return whenAvailable("sign-up", async () => {
    const input = { email: formData.get("email"), password: formData.get("password") };
    const result = await signUp(input, emailLinkDeps());
    // The same answer for a new email and an existing one, so the form can't be used to find accounts.
    return result.ok ? { ok: true, message_ka: CHECK_EMAIL_KA } : failed(result.code);
  });
}

export async function signOutAction(): Promise<void> {
  await (await cookieSession()).signOut();
  redirect("/sign-in");
}

export async function forgotPasswordAction(_previous: AuthFormState, formData: FormData): Promise<AuthFormState> {
  return whenAvailable("password reset request", async () => {
    const result = await requestPasswordReset({ email: formData.get("email") }, emailLinkDeps());
    return result.ok ? { ok: true, message_ka: RESET_SENT_KA } : failed(result.code);
  });
}

/** The reset link signed the user in; this sets the new password for that session. */
export async function resetPasswordAction(_previous: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const user = await getSessionUser();
  if (!user) redirect("/forgot-password?error=link_invalid");

  const state = await whenAvailable("password reset", async () => {
    const result = await setNewPassword({ password: formData.get("password") }, { updater: await cookieSession() });
    return result.ok ? { ok: true, message_ka: PASSWORD_CHANGED_KA } : failed(result.code);
  });
  if (state?.ok) redirect("/profile?password=changed");
  return state;
}

export async function changePasswordAction(_previous: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const user = await getSessionUser();
  if (!user) redirect("/sign-in");

  return whenAvailable("password change", async () => {
    const session = await cookieSession();
    const result = await changePassword(
      { currentPassword: formData.get("currentPassword"), newPassword: formData.get("newPassword") },
      { auth: session, updater: session, email: user.email },
    );
    return result.ok ? { ok: true, message_ka: PASSWORD_CHANGED_KA } : failed(result.code);
  });
}
