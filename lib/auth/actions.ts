"use server";

import { redirect } from "next/navigation";
import type { ApiError } from "@/lib/contracts";
import { safeConsentReturn } from "@/lib/mcp/oauth";
import { supabaseCodeIssuer } from "./adminCodes";
import { memoryAttemptLimiter, resetPasswordWithCode, verifySignUpCode } from "./codeVerification";
import { dbUserDirectory } from "./directory";
import { memoryThrottle, type EmailCodeDeps } from "./emailCodes";
import { getSessionUser } from "./index";
import { signIn, signUp, type AuthFormCode } from "./password";
import { changePassword, requestPasswordReset } from "./passwordReset";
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
export type AuthFormState =
  | (ApiError & { ok: false })
  | {
      ok: true;
      message_ka: string;
      /** After "we sent you a code": the address it went to, so the code step can carry it on. */
      email?: string;
    }
  | null;

// Georgian copy: to be checked by a native speaker. Informal register, like lib/wallet/errors.ts.
const MESSAGES_KA: Record<AuthFormCode | "auth_unavailable", string> = {
  invalid_request: "შეიყვანე სწორი ელფოსტა და პაროლი.",
  invalid_credentials: "ელფოსტა ან პაროლი არასწორია.",
  email_not_confirmed: "ჯერ დაადასტურე ელფოსტა: დარეგისტრირდი თავიდან და ჩაწერე კოდი, რომელსაც გამოგიგზავნით.",
  account_not_ready: "ანგარიში ჯერ მზად არ არის. სცადე ცოტა ხანში.",
  weak_password: "პაროლი მინიმუმ 8 სიმბოლო უნდა იყოს.",
  rate_limited: "ძალიან ბევრი მცდელობაა. სცადე ცოტა ხანში.",
  wrong_current_password: "ახლანდელი პაროლი არასწორია.",
  same_password: "ახალი პაროლი ძველისგან უნდა განსხვავდებოდეს.",
  invalid_code: "კოდი არასწორია ან ვადა გაუვიდა. შეამოწმე ფოსტა და სცადე თავიდან.",
  too_many_attempts: "ძალიან ბევრი არასწორი კოდი. სცადე 15 წუთში.",
  auth_unavailable: "შესვლის შემოწმება ახლა ვერ ხერხდება. სცადე ცოტა ხანში.",
};

const CHECK_EMAIL_KA = "თუ ეს ელფოსტა ახალია, ერთჯერადი კოდი გამოგიგზავნეთ. ჩაწერე ის ქვემოთ.";
const RESET_SENT_KA = "თუ ამ ელფოსტით ანგარიში არსებობს, ერთჯერადი კოდი გამოგიგზავნეთ. ჩაწერე ის ახალ პაროლთან ერთად.";
const PASSWORD_CHANGED_KA = "პაროლი შეიცვალა.";

// One sign-up or reset email per address per minute (per server instance).
const emailThrottle = memoryThrottle(60_000);

// Five wrong codes per email lock that email's code checks for 15 minutes (per server instance).
const codeAttempts = memoryAttemptLimiter({ maxFailures: 5, windowMs: 15 * 60_000 });

function emailCodeDeps(): EmailCodeDeps {
  return { codes: supabaseCodeIssuer(), mailer: gmailAuthMailer(), throttle: emailThrottle };
}

async function codeVerificationDeps() {
  const session = await cookieSession();
  return { verifier: session, updater: session, attempts: codeAttempts };
}

/** The address as typed, for carrying into the code step. Only ever shown back to the same user. */
function typedEmail(formData: FormData): string {
  const value = formData.get("email");
  return typeof value === "string" ? value.trim().toLowerCase() : "";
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
  // Anano (MCP OAuth): back to Claude's consent page when sign-in started there. Only that path
  // is allowed (safeConsentReturn), so `next` cannot send anyone to another site.
  if (state?.ok) redirect(safeConsentReturn(formData.get("next")) ?? "/");
  return state;
}

export async function signUpAction(_previous: AuthFormState, formData: FormData): Promise<AuthFormState> {
  return whenAvailable("sign-up", async () => {
    const input = { email: formData.get("email"), password: formData.get("password") };
    const result = await signUp(input, emailCodeDeps());
    // The same answer for a new email and an existing one, so the form can't be used to find accounts.
    return result.ok ? { ok: true, message_ka: CHECK_EMAIL_KA, email: typedEmail(formData) } : failed(result.code);
  });
}

/** Step 2 of sign-up: the one-time code from the email. A right code signs the user in. */
export async function verifySignUpCodeAction(_previous: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const state = await whenAvailable("sign-up code", async () => {
    const input = { email: formData.get("email"), code: formData.get("code") };
    const result = await verifySignUpCode(input, await codeVerificationDeps());
    return result.ok ? { ok: true, message_ka: "" } : failed(result.code);
  });
  if (state?.ok) redirect("/");
  return state;
}

export async function signOutAction(): Promise<void> {
  await (await cookieSession()).signOut();
  redirect("/sign-in");
}

export async function forgotPasswordAction(_previous: AuthFormState, formData: FormData): Promise<AuthFormState> {
  return whenAvailable("password reset request", async () => {
    const result = await requestPasswordReset({ email: formData.get("email") }, emailCodeDeps());
    return result.ok ? { ok: true, message_ka: RESET_SENT_KA, email: typedEmail(formData) } : failed(result.code);
  });
}

/** Step 2 of forgot-password: the one-time code and the new password. Signs the user in. */
export async function resetPasswordWithCodeAction(_previous: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const state = await whenAvailable("password reset", async () => {
    const input = { email: formData.get("email"), code: formData.get("code"), password: formData.get("password") };
    const result = await resetPasswordWithCode(input, await codeVerificationDeps());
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
