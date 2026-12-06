"use client";

import { AuthForm, AuthNotice } from "@/components/auth-form";
import { forgotPasswordAction, resetPasswordWithCodeAction } from "@/lib/auth/actions";

// Ilo (I9b): forgot password in two steps on one page. 1: email, we email a one-time code.
// 2: the code and the new password together.
export function ResetSteps() {
  return (
    <AuthForm
      action={forgotPasswordAction}
      submitLabel="კოდის გაგზავნა"
      fields={[{ name: "email", label: "ელფოსტა", type: "email", autoComplete: "email", placeholder: "name@example.com" }]}
      afterSuccess={(sent) => (
        <div className="flex flex-col gap-5">
          <AuthNotice tone="ok">{sent.message_ka}</AuthNotice>
          <AuthForm
            action={resetPasswordWithCodeAction}
            submitLabel="პაროლის შენახვა"
            hidden={{ email: sent.email ?? "" }}
            fields={[
              { name: "code", label: "კოდი ელფოსტიდან", type: "code", autoComplete: "one-time-code", placeholder: "00000000" },
              {
                name: "password",
                label: "ახალი პაროლი",
                type: "password",
                autoComplete: "new-password",
                placeholder: "მინიმუმ 8 სიმბოლო",
              },
            ]}
          />
          <a href="/forgot-password" className="-my-2 self-center py-3 text-sm text-violet-ink no-underline hover:underline">
            კოდის თავიდან გაგზავნა
          </a>
        </div>
      )}
    />
  );
}
