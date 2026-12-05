"use client";

import { useActionState } from "react";
import type { AuthFormState } from "@/lib/auth/actions";

// Ilo (I9b): one form for sign-in, sign-up, forgot/reset/change password. Styled like /setup.

const FIELD = "flex min-h-[52px] items-center rounded-xl border-[1.5px] border-field px-3.5 focus-within:border-violet";
const INPUT = "min-w-0 flex-1 border-0 bg-transparent text-base font-medium text-ink outline-none";

export interface AuthField {
  name: string;
  label: string;
  type: "email" | "password";
  autoComplete: "email" | "current-password" | "new-password";
  hint?: string;
}

type AuthAction = (previous: AuthFormState, formData: FormData) => Promise<AuthFormState>;

export function AuthForm({
  action,
  fields,
  submitLabel,
  hideOnSuccess = false,
}: {
  action: AuthAction;
  fields: AuthField[];
  submitLabel: string;
  /** For "we sent you an email" forms: show only the message once it worked. */
  hideOnSuccess?: boolean;
}) {
  const [state, formAction, pending] = useActionState(action, null);

  if (state?.ok && hideOnSuccess) {
    return (
      <p role="status" className="rounded-xl bg-violet-soft px-4 py-3 text-[15px] text-violet-ink">
        {state.message_ka}
      </p>
    );
  }

  return (
    <form action={formAction} className="flex flex-col gap-5">
      {fields.map((field) => (
        <div key={field.name} className="flex flex-col gap-2">
          <label htmlFor={field.name} className="text-sm font-semibold">
            {field.label}
          </label>
          <div className={FIELD}>
            <input
              id={field.name}
              name={field.name}
              type={field.type}
              autoComplete={field.autoComplete}
              required
              maxLength={field.type === "password" ? 72 : 254}
              minLength={field.autoComplete === "new-password" ? 8 : undefined}
              className={INPUT}
            />
          </div>
          {field.hint && <span className="text-sm text-muted">{field.hint}</span>}
        </div>
      ))}

      {state && state.message_ka && (
        <p
          role={state.ok ? "status" : "alert"}
          className={`m-0 rounded-xl px-4 py-3 text-sm ${
            state.ok ? "bg-violet-soft text-violet-ink" : "border border-orange text-orange-ink"
          }`}
        >
          {state.message_ka}
        </p>
      )}

      <button
        type="submit"
        disabled={pending}
        className="min-h-[52px] cursor-pointer rounded-xl border-0 bg-violet px-7 text-base font-bold text-white hover:bg-violet-hover disabled:cursor-wait disabled:opacity-60"
      >
        {pending ? "ერთი წამი…" : submitLabel}
      </button>
    </form>
  );
}

/** The centred card every sign-in/sign-up page sits in. */
export function AuthCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <main className="mx-auto flex max-w-[460px] flex-col gap-6 px-6 pb-[72px] pt-14">
      <h1 className="m-0 text-[28px] font-bold leading-[1.2]">{title}</h1>
      {children}
    </main>
  );
}

/** A one-line notice from the URL (?confirmed=1, ?error=link_invalid). */
export function AuthNotice({ tone, children }: { tone: "ok" | "error"; children: React.ReactNode }) {
  return (
    <p
      role={tone === "ok" ? "status" : "alert"}
      className={`m-0 rounded-xl px-4 py-3 text-sm ${
        tone === "ok" ? "bg-violet-soft text-violet-ink" : "border border-orange text-orange-ink"
      }`}
    >
      {children}
    </p>
  );
}
