import Link from "next/link";
import { AuthForm, AuthNotice, AuthShell } from "@/components/auth-form";
import { forgotPasswordAction } from "@/lib/auth/actions";

// Ilo (I9b): request a password-reset email.
export default async function ForgotPasswordPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;

  return (
    <AuthShell title="პაროლის აღდგენა" subtitle="შეიყვანე ელფოსტა და გამოგიგზავნით ბმულს ახალი პაროლის დასაყენებლად.">
      {error === "link_invalid" && (
        <AuthNotice tone="error">ბმული არასწორია ან ვადა გაუვიდა. მოითხოვე ახალი.</AuthNotice>
      )}
      <AuthForm
        action={forgotPasswordAction}
        submitLabel="ბმულის გაგზავნა"
        hideOnSuccess
        fields={[{ name: "email", label: "ელფოსტა", type: "email", autoComplete: "email", placeholder: "name@example.com" }]}
      />
      <Link href="/sign-in" className="-my-2 self-center py-3 text-sm text-violet-ink no-underline hover:underline">
        ← შესვლაზე დაბრუნება
      </Link>
    </AuthShell>
  );
}
