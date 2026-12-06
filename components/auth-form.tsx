"use client";

import { useActionState, useState } from "react";
import type { AuthFormState } from "@/lib/auth/actions";
import { AUTH_LIMITS } from "@/lib/auth/limits";

// Ilo (I9b): the signed-out pages (sign-in, sign-up, forgot/reset password) and the profile's
// password form. Same tokens as the rest of the wallet: night panel, violet actions.

const FIELD =
  "flex min-h-[52px] items-center gap-2 rounded-xl border-[1.5px] border-field bg-white px-3.5 transition-colors focus-within:border-violet focus-within:shadow-[0_0_0_4px_var(--color-violet-soft)]";
const INPUT = "min-w-0 flex-1 self-stretch border-0 bg-transparent text-base text-ink outline-none placeholder:text-faint";

export interface AuthField {
  name: string;
  label: string;
  /** "code": the one-time email code (6 to 10 digits) (numeric keypad, and phones offer it from the email). */
  type: "email" | "password" | "code";
  autoComplete: "email" | "current-password" | "new-password" | "one-time-code";
  placeholder?: string;
  hint?: string;
}

type AuthAction = (previous: AuthFormState, formData: FormData) => Promise<AuthFormState>;

function PasswordToggle({ shown, onToggle }: { shown: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={shown ? "პაროლის დამალვა" : "პაროლის ჩვენება"}
      aria-pressed={shown}
      className="press -mr-2.5 flex h-11 w-11 flex-none cursor-pointer items-center justify-center rounded-lg border-0 bg-transparent text-muted hover:bg-surface hover:text-ink"
    >
      <svg aria-hidden width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
        <circle cx="12" cy="12" r="3" />
        {shown && <line x1="3" y1="3" x2="21" y2="21" />}
      </svg>
    </button>
  );
}

function Field({ field }: { field: AuthField }) {
  const [shown, setShown] = useState(false);
  const isPassword = field.type === "password";
  const isCode = field.type === "code";
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={field.name} className="text-sm font-semibold text-ink">
        {field.label}
      </label>
      <div className={FIELD}>
        <input
          id={field.name}
          name={field.name}
          type={isCode || (isPassword && shown) ? "text" : field.type}
          inputMode={isCode ? "numeric" : undefined}
          pattern={isCode ? "[0-9 ]{6,12}" : undefined}
          autoComplete={field.autoComplete}
          placeholder={field.placeholder}
          required
          maxLength={isCode ? 12 : isPassword ? AUTH_LIMITS.maxPasswordLength : 254}
          minLength={field.autoComplete === "new-password" ? AUTH_LIMITS.minPasswordLength : undefined}
          className={isCode ? `${INPUT} text-xl tracking-[0.4em]` : INPUT}
        />
        {isPassword && <PasswordToggle shown={shown} onToggle={() => setShown((value) => !value)} />}
      </div>
      {field.hint && <span className="text-[13px] text-muted">{field.hint}</span>}
    </div>
  );
}

export function AuthForm({
  action,
  fields,
  submitLabel,
  hideOnSuccess = false,
  hidden = {},
  afterSuccess,
}: {
  action: AuthAction;
  fields: AuthField[];
  submitLabel: string;
  /** For "we sent you an email" forms: show only the message once it worked. */
  hideOnSuccess?: boolean;
  /** Values sent along without a visible field (the email in the code step, sign-in's `next` back to /oauth/consent). */
  hidden?: Record<string, string>;
  /** Replaces the form once it worked: the next step of a two-step flow. */
  afterSuccess?: (state: Extract<NonNullable<AuthFormState>, { ok: true }>) => React.ReactNode;
}) {
  const [state, formAction, pending] = useActionState(action, null);

  if (state?.ok && afterSuccess) return <>{afterSuccess(state)}</>;

  if (state?.ok && hideOnSuccess) {
    return (
      <div role="status" className="feed-enter flex flex-col items-center gap-3 rounded-[18px] bg-violet-soft px-6 py-8 text-center">
        <span aria-hidden className="flex h-12 w-12 items-center justify-center rounded-full bg-white text-2xl">
          ✉️
        </span>
        <p className="m-0 text-[15px] leading-[1.6] text-violet-ink">{state.message_ka}</p>
      </div>
    );
  }

  return (
    <form action={formAction} className="flex flex-col gap-5">
      {Object.entries(hidden).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      {fields.map((field) => (
        <Field key={field.name} field={field} />
      ))}

      {state && state.message_ka && <AuthNotice tone={state.ok ? "ok" : "error"}>{state.message_ka}</AuthNotice>}

      <button
        type="submit"
        disabled={pending}
        className="press mt-1 min-h-[52px] cursor-pointer rounded-xl border-0 bg-violet px-7 text-base font-bold text-white hover:bg-violet-hover disabled:cursor-wait disabled:opacity-60"
      >
        {pending ? "ერთი წამი…" : submitLabel}
      </button>
    </form>
  );
}

const PROMISES = [
  { icon: "🛡️", title: "შენ წყვეტ ზღვარს", text: "აგენტი ყიდულობს მხოლოდ შენი მანდატის ფარგლებში." },
  { icon: "✅", title: "ყოველი ყიდვა მოწმდება", text: "ფასს, პროდუქტს და მაღაზიას კოდი ამოწმებს და არა ჩატი." },
  { icon: "🔒", title: "ბარათი დაცულია", text: "ნომერს ვერც ჩვენ ვხედავთ და ვერც აგენტი." },
];

/**
 * The split screen every signed-out page sits in: the brand panel on the left, the form on
 * the right. On phones the panel shrinks to a short strip above the form.
 */
export function AuthShell({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  return (
    <main className="mx-auto grid min-h-[calc(100vh-77px)] max-w-[1240px] gap-8 px-4 py-6 sm:px-5 sm:py-8 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] md:gap-12 md:px-8 md:py-12">
      <aside className="relative flex flex-col justify-between gap-8 overflow-hidden rounded-3xl bg-night p-6 text-white sm:p-7 md:p-10">
        <div aria-hidden className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-violet opacity-30 blur-3xl" />
        <div aria-hidden className="pointer-events-none absolute -bottom-28 -left-16 h-64 w-64 rounded-full bg-sky opacity-20 blur-3xl" />

        <div className="relative flex flex-col gap-4">
          <p className="m-0 max-w-[420px] text-[26px] font-bold leading-[1.3] md:text-[32px]">
            შენი აგენტი ყიდულობს.
            <br />
            <span className="text-lilac">კონტროლი შენთანაა.</span>
          </p>
        </div>

        <ul className="relative m-0 hidden list-none flex-col gap-5 p-0 md:flex">
          {PROMISES.map((item) => (
            <li key={item.title} className="flex gap-4">
              <span aria-hidden className="flex h-11 w-11 flex-none items-center justify-center rounded-xl bg-night-2 text-xl">
                {item.icon}
              </span>
              <div>
                <p className="m-0 font-semibold">{item.title}</p>
                <p className="m-0 mt-1 text-sm leading-[1.5] text-night-text">{item.text}</p>
              </div>
            </li>
          ))}
        </ul>

        <p className="relative m-0 hidden text-xs text-night-text md:block">მაღაზიები ამ დემოში სიმულირებულია.</p>
      </aside>

      <section className="flex items-center justify-center">
        <div className="feed-enter flex w-full max-w-[420px] flex-col gap-6">
          <div>
            <h1 className="m-0 text-[30px] font-bold leading-[1.2] text-ink">{title}</h1>
            {subtitle && <p className="m-0 mt-2 text-[15px] leading-[1.5] text-muted">{subtitle}</p>}
          </div>
          {children}
        </div>
      </section>
    </main>
  );
}

/** A one-line notice (?confirmed=1, ?error=link_invalid, or a form error). */
export function AuthNotice({ tone, children }: { tone: "ok" | "error"; children: React.ReactNode }) {
  return (
    <p
      role={tone === "ok" ? "status" : "alert"}
      className={`m-0 flex gap-2.5 rounded-xl px-4 py-3 text-sm leading-[1.5] ${
        tone === "ok" ? "bg-violet-soft text-violet-ink" : "border border-orange bg-white text-orange-ink"
      }`}
    >
      <span aria-hidden>{tone === "ok" ? "✓" : "⚠️"}</span>
      <span>{children}</span>
    </p>
  );
}

/** "or" line between the form and the switch link. */
export function AuthDivider() {
  return (
    <div aria-hidden className="flex items-center gap-3 text-xs text-faint">
      <span className="h-px flex-1 bg-line" />
      ან
      <span className="h-px flex-1 bg-line" />
    </div>
  );
}
