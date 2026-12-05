import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthCard, AuthForm } from "@/components/auth-form";
import { getSessionUser } from "@/lib/auth";
import { signUpAction } from "@/lib/auth/actions";

export const dynamic = "force-dynamic";

// Ilo (I9b): sign-up. The account works only after the email link is opened.
export default async function SignUpPage() {
  if (await getSessionUser().catch(() => null)) redirect("/");

  return (
    <AuthCard title="რეგისტრაცია">
      <AuthForm
        action={signUpAction}
        submitLabel="ანგარიშის შექმნა"
        hideOnSuccess
        fields={[
          { name: "email", label: "ელფოსტა", type: "email", autoComplete: "email" },
          {
            name: "password",
            label: "პაროლი",
            type: "password",
            autoComplete: "new-password",
            hint: "მინიმუმ 8 სიმბოლო.",
          },
        ]}
      />
      <p className="m-0 text-sm text-muted">
        უკვე გაქვს ანგარიში?{" "}
        <Link href="/sign-in" className="font-semibold text-violet-ink">
          შესვლა
        </Link>
      </p>
    </AuthCard>
  );
}
