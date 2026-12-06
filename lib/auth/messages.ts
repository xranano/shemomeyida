import { AUTH_LIMITS, type AuthLimits } from "./limits";
import type { AuthFormCode } from "./password";

// Georgian copy for the auth forms: to be checked by a native speaker. Informal register, like
// lib/wallet/errors.ts. Texts that name a limit are built from it (see limits.ts).

export type AuthMessageCode = AuthFormCode | "auth_unavailable";

export function authMessagesKa(limits: AuthLimits): Record<AuthMessageCode, string> {
  const lockMinutes = Math.round(limits.codeLockMs / 60_000);
  return {
    invalid_request: "შეიყვანე სწორი ელფოსტა და პაროლი.",
    invalid_credentials: "ელფოსტა ან პაროლი არასწორია.",
    email_not_confirmed: "ჯერ დაადასტურე ელფოსტა: დარეგისტრირდი თავიდან და ჩაწერე კოდი, რომელსაც გამოგიგზავნით.",
    account_not_ready: "ანგარიში ჯერ მზად არ არის. სცადე ცოტა ხანში.",
    weak_password: `პაროლი მინიმუმ ${limits.minPasswordLength} სიმბოლო უნდა იყოს.`,
    rate_limited: "ძალიან ბევრი მცდელობაა. სცადე ცოტა ხანში.",
    wrong_current_password: "ახლანდელი პაროლი არასწორია.",
    same_password: "ახალი პაროლი ძველისგან უნდა განსხვავდებოდეს.",
    invalid_code: "კოდი არასწორია ან ვადა გაუვიდა. შეამოწმე ფოსტა და სცადე თავიდან.",
    too_many_attempts: `ძალიან ბევრი არასწორი კოდი. სცადე ${lockMinutes} წუთში.`,
    auth_unavailable: "შესვლის შემოწმება ახლა ვერ ხერხდება. სცადე ცოტა ხანში.",
  };
}

export const AUTH_MESSAGES_KA = authMessagesKa(AUTH_LIMITS);
