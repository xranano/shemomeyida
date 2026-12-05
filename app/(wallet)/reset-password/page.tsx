import { redirect } from "next/navigation";
import { AuthForm, AuthShell } from "@/components/auth-form";
import { getSessionUser } from "@/lib/auth";
import { resetPasswordAction } from "@/lib/auth/actions";

export const dynamic = "force-dynamic";

// Ilo (I9b): set a new password. Reached only through the reset email link, which signs the user in.
export default async function ResetPasswordPage() {
  const user = await getSessionUser().catch(() => null);
  if (!user) redirect("/forgot-password?error=link_invalid");

  return (
    <AuthShell title="ახალი პაროლი" subtitle={`ანგარიში: ${user.email}`}>
      <AuthForm
        action={resetPasswordAction}
        submitLabel="პაროლის შენახვა"
        fields={[
          {
            name: "password",
            label: "ახალი პაროლი",
            type: "password",
            autoComplete: "new-password",
            placeholder: "მინიმუმ 8 სიმბოლო",
          },
        ]}
      />
    </AuthShell>
  );
}
