import Link from "next/link";
import { AuthCard, AuthForm, AuthNotice } from "@/components/auth-form";
import { forgotPasswordAction } from "@/lib/auth/actions";

// Ilo (I9b): request a password-reset email.
export default async function ForgotPasswordPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;

  return (
    <AuthCard title="პაროლის აღდგენა">
      {error === "link_invalid" && (
        <AuthNotice tone="error">ბმული არასწორია ან ვადა გაუვიდა. მოითხოვე ახალი.</AuthNotice>
      )}
      <p className="m-0 text-[15px] text-body">შეიყვანე ელფოსტა და გამოგიგზავნით ბმულს ახალი პაროლის დასაყენებლად.</p>
      <AuthForm
        action={forgotPasswordAction}
        submitLabel="ბმულის გაგზავნა"
        hideOnSuccess
        fields={[{ name: "email", label: "ელფოსტა", type: "email", autoComplete: "email" }]}
      />
      <Link href="/sign-in" className="text-sm text-violet-ink">
        ← შესვლაზე დაბრუნება
      </Link>
    </AuthCard>
  );
}
