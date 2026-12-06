"use client";

import { AuthForm, AuthNotice } from "@/components/auth-form";
import { signUpAction, verifySignUpCodeAction } from "@/lib/auth/actions";

// Ilo (I9b): sign-up in two steps on one page. 1: email + password, we email a one-time code.
// 2: the code; a right code confirms the email and signs the user in.
export function SignUpSteps() {
  return (
    <AuthForm
      action={signUpAction}
      submitLabel="ანგარიშის შექმნა"
      fields={[
        { name: "email", label: "ელფოსტა", type: "email", autoComplete: "email", placeholder: "name@example.com" },
        {
          name: "password",
          label: "პაროლი",
          type: "password",
          autoComplete: "new-password",
          placeholder: "მინიმუმ 8 სიმბოლო",
          hint: "გამოიყენე ისეთი პაროლი, რომელიც სხვაგან არ გაქვს.",
        },
      ]}
      afterSuccess={(sent) => (
        <div className="flex flex-col gap-5">
          <AuthNotice tone="ok">{sent.message_ka}</AuthNotice>
          <AuthForm
            action={verifySignUpCodeAction}
            submitLabel="დადასტურება"
            hidden={{ email: sent.email ?? "" }}
            fields={[
              {
                name: "code",
                label: "კოდი ელფოსტიდან",
                type: "code",
                autoComplete: "one-time-code",
                placeholder: "00000000",
                hint: `გაიგზავნა მისამართზე ${sent.email ?? ""}. არ მოვიდა? შეამოწმე სპამი.`,
              },
            ]}
          />
          <a href="/sign-up" className="-my-2 self-center py-3 text-sm text-violet-ink no-underline hover:underline">
            სხვა ელფოსტით ან კოდის თავიდან გაგზავნა
          </a>
        </div>
      )}
    />
  );
}
