import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthDivider, AuthForm, AuthNotice, AuthShell } from "@/components/auth-form";
import { getSessionUser } from "@/lib/auth";
import { signInAction } from "@/lib/auth/actions";

export const dynamic = "force-dynamic";

// Ilo (I9b): email and password sign-in (moved from Anano's A5).
const NOTICES: Record<string, { tone: "ok" | "error"; text: string }> = {
  confirmed: { tone: "ok", text: "ელფოსტა დადასტურდა. ახლა შედი." },
  link_invalid: { tone: "error", text: "ბმული არასწორია ან ვადა გაუვიდა. სცადე თავიდან." },
  auth_unavailable: { tone: "error", text: "შესვლის შემოწმება ახლა ვერ ხერხდება. სცადე ცოტა ხანში." },
};

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ confirmed?: string; error?: string }>;
}) {
  if (await getSessionUser().catch(() => null)) redirect("/");
  const { confirmed, error } = await searchParams;
  const notice = confirmed ? NOTICES.confirmed : error ? NOTICES[error] : undefined;

  return (
    <AuthShell title="კეთილი იყოს შენი დაბრუნება" subtitle="შედი საფულეში, რომ ნახო აგენტის ყიდვები და ბრძანებები.">
      {notice && <AuthNotice tone={notice.tone}>{notice.text}</AuthNotice>}
      <AuthForm
        action={signInAction}
        submitLabel="შესვლა"
        fields={[
          { name: "email", label: "ელფოსტა", type: "email", autoComplete: "email", placeholder: "name@example.com" },
          { name: "password", label: "პაროლი", type: "password", autoComplete: "current-password", placeholder: "••••••••" },
        ]}
      />
      <Link href="/forgot-password" className="-my-3 self-end py-3 text-sm text-violet-ink no-underline hover:underline">
        დაგავიწყდა პაროლი?
      </Link>
      <AuthDivider />
      <p className="m-0 text-center text-[15px] text-muted">
        ანგარიში არ გაქვს?{" "}
        <Link href="/sign-up" className="inline-block py-3 font-semibold text-violet-ink no-underline hover:underline">
          შექმენი ახლა
        </Link>
      </p>
    </AuthShell>
  );
}
