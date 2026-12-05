"use server";

import { redirect } from "next/navigation";
import type { ApiError } from "@/lib/contracts";
import { appBaseUrl } from "@/lib/shops/registry";
import { dbUserDirectory } from "./directory";
import { signIn, signUp, type AuthFormCode } from "./password";
import { AuthUnavailableError } from "./ports";
import { cookieSession } from "./session";

/**
 * Server actions for the sign-in and sign-up forms (the forms themselves are Anano's).
 * Use with React's useActionState:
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
  auth_unavailable: "შესვლის შემოწმება ახლა ვერ ხერხდება. სცადე ცოტა ხანში.",
};

const CHECK_EMAIL_KA = "თუ ეს ელფოსტა ახალია, დადასტურების ბმული გამოგიგზავნეთ. შეამოწმე ფოსტა.";

function failed(code: AuthFormCode | "auth_unavailable"): AuthFormState {
  return { ok: false, error: code, message_ka: MESSAGES_KA[code] };
}

function readForm(formData: FormData) {
  return { email: formData.get("email"), password: formData.get("password") };
}

export async function signInAction(_previous: AuthFormState, formData: FormData): Promise<AuthFormState> {
  try {
    const result = await signIn(readForm(formData), { auth: await cookieSession(), directory: dbUserDirectory() });
    if (!result.ok) return failed(result.code);
  } catch (error) {
    if (!(error instanceof AuthUnavailableError)) throw error;
    console.error("[auth] sign-in unavailable:", error.message);
    return failed("auth_unavailable");
  }
  // Outside the try: redirect() works by throwing, and must not be caught above.
  redirect("/");
}

export async function signUpAction(_previous: AuthFormState, formData: FormData): Promise<AuthFormState> {
  try {
    const result = await signUp(readForm(formData), { auth: await cookieSession(), appUrl: appBaseUrl() });
    if (!result.ok) return failed(result.code);
    // The same answer for a new email and an existing one, so the form can't be used to find accounts.
    return { ok: true, message_ka: CHECK_EMAIL_KA };
  } catch (error) {
    if (!(error instanceof AuthUnavailableError)) throw error;
    console.error("[auth] sign-up unavailable:", error.message);
    return failed("auth_unavailable");
  }
}

export async function signOutAction(): Promise<void> {
  await (await cookieSession()).signOut();
  redirect("/sign-in");
}
