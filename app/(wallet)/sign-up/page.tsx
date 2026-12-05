import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthDivider, AuthForm, AuthShell } from "@/components/auth-form";
import { getSessionUser } from "@/lib/auth";
import { signUpAction } from "@/lib/auth/actions";

export const dynamic = "force-dynamic";

// Ilo (I9b): sign-up. The account works only after the email link is opened.
export default async function SignUpPage() {
  if (await getSessionUser().catch(() => null)) redirect("/");

  return (
    <AuthShell title="შექმენი ანგარიში" subtitle="ერთი წუთი: ელფოსტა, პაროლი და დადასტურების ბმული ფოსტაში.">
      <AuthForm
        action={signUpAction}
        submitLabel="ანგარიშის შექმნა"
        hideOnSuccess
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
      />
      <AuthDivider />
      <p className="m-0 text-center text-[15px] text-muted">
        უკვე გაქვს ანგარიში?{" "}
        <Link href="/sign-in" className="inline-block py-3 font-semibold text-violet-ink no-underline hover:underline">
          შესვლა
        </Link>
      </p>
    </AuthShell>
  );
}
