import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthCard, AuthForm, AuthNotice } from "@/components/auth-form";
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
    <AuthCard title="შესვლა">
      {notice && <AuthNotice tone={notice.tone}>{notice.text}</AuthNotice>}
      <AuthForm
        action={signInAction}
        submitLabel="შესვლა"
        fields={[
          { name: "email", label: "ელფოსტა", type: "email", autoComplete: "email" },
          { name: "password", label: "პაროლი", type: "password", autoComplete: "current-password" },
        ]}
      />
      <div className="flex flex-wrap justify-between gap-3 text-sm">
        <Link href="/forgot-password" className="text-violet-ink">
          დაგავიწყდა პაროლი?
        </Link>
        <span className="text-muted">
          ანგარიში არ გაქვს?{" "}
          <Link href="/sign-up" className="font-semibold text-violet-ink">
            რეგისტრაცია
          </Link>
        </span>
      </div>
    </AuthCard>
  );
}
