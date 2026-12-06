import Link from "next/link";
import { AuthForm, AuthNotice } from "@/components/auth-form";
import { getAccountSummary, requirePageUser } from "@/lib/auth";
import { changePasswordAction, signOutAction } from "@/lib/auth/actions";

export const dynamic = "force-dynamic";

// Ilo (I9b): the signed-in user's account: what is set up, password change, sign-out.

function Row({ label, done, href, todo }: { label: string; done: boolean; href?: string; todo?: string }) {
  return (
    <li className="flex items-center justify-between gap-4 border-b border-line py-3.5 last:border-b-0">
      <span className="shrink-0 text-[15px] text-body">{label}</span>
      {done ? (
        <span className="text-sm font-semibold text-violet-ink">✓ მზადაა</span>
      ) : href ? (
        <Link href={href} className="inline-flex min-h-11 items-center text-right text-sm font-semibold text-violet-ink">
          {todo}
        </Link>
      ) : (
        <span className="text-right text-sm text-muted">{todo}</span>
      )}
    </li>
  );
}

export default async function ProfilePage({ searchParams }: { searchParams: Promise<{ password?: string }> }) {
  const user = await requirePageUser();
  const [account, { password }] = await Promise.all([getAccountSummary(user).catch(() => null), searchParams]);

  return (
    <main className="mx-auto flex max-w-[720px] flex-col gap-6 px-4 pb-14 pt-7 sm:px-5 md:gap-8 md:px-8 md:pb-[72px] md:pt-12">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="m-0 text-[26px] font-bold sm:text-[32px] leading-[1.2]">პროფილი</h1>
          <p className="m-0 mt-2 text-[15px] text-muted">{user.email}</p>
        </div>
        <form action={signOutAction}>
          <button
            type="submit"
            className="min-h-11 cursor-pointer rounded-xl border-[1.5px] border-field bg-white px-[18px] text-[15px] font-semibold text-ink hover:bg-surface"
          >
            გასვლა
          </button>
        </form>
      </div>

      {password === "changed" && <AuthNotice tone="ok">პაროლი შეიცვალა.</AuthNotice>}

      <section className="rounded-[18px] border border-line p-5 sm:p-6">
        <h2 className="m-0 mb-2 text-lg font-bold">ანგარიში</h2>
        {account ? (
          <ul className="m-0 list-none p-0">
            <Row label="ბარათი" done={account.has_card} href="/setup" todo="ბარათის შენახვა" />
            <Row label="მანდატი" done={account.has_active_mandate} href="/setup" todo="მანდატის ხელმოწერა" />
            <Row label="ჩატის აგენტი" done={account.has_mcp_secret} href="/connect" todo="როგორ დავაკავშირო" />
          </ul>
        ) : (
          <p className="m-0 text-sm text-muted">ანგარიშის მონაცემები ახლა ვერ ჩაიტვირთა.</p>
        )}
      </section>

      <section className="rounded-[18px] border border-line p-5 sm:p-6">
        <h2 className="m-0 mb-5 text-lg font-bold">პაროლის შეცვლა</h2>
        <AuthForm
          action={changePasswordAction}
          submitLabel="პაროლის შეცვლა"
          fields={[
            { name: "currentPassword", label: "ახლანდელი პაროლი", type: "password", autoComplete: "current-password" },
            {
              name: "newPassword",
              label: "ახალი პაროლი",
              type: "password",
              autoComplete: "new-password",
              hint: "მინიმუმ 8 სიმბოლო.",
            },
          ]}
        />
      </section>
    </main>
  );
}
