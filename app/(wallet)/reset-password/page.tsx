import { redirect } from "next/navigation";
import { AuthCard, AuthForm } from "@/components/auth-form";
import { getSessionUser } from "@/lib/auth";
import { resetPasswordAction } from "@/lib/auth/actions";

export const dynamic = "force-dynamic";

// Ilo (I9b): set a new password. Reached only through the reset email link, which signs the user in.
export default async function ResetPasswordPage() {
  const user = await getSessionUser().catch(() => null);
  if (!user) redirect("/forgot-password?error=link_invalid");

  return (
    <AuthCard title="ახალი პაროლი">
      <p className="m-0 text-[15px] text-body">{user.email}</p>
      <AuthForm
        action={resetPasswordAction}
        submitLabel="პაროლის შენახვა"
        fields={[
          {
            name: "password",
            label: "ახალი პაროლი",
            type: "password",
            autoComplete: "new-password",
            hint: "მინიმუმ 8 სიმბოლო.",
          },
        ]}
      />
    </AuthCard>
  );
}
