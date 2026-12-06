import Link from "next/link";
import { AuthNotice, AuthShell } from "@/components/auth-form";
import { ResetSteps } from "./reset-steps";

// Ilo (I9b): forgot password: a one-time code by email, then the code and a new password.
export default async function ForgotPasswordPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;

  return (
    <AuthShell title="პაროლის აღდგენა" subtitle="შეიყვანე ელფოსტა და გამოგიგზავნით ერთჯერად კოდს ახალი პაროლის დასაყენებლად.">
      {error === "link_invalid" && (
        <AuthNotice tone="error">ბმული არასწორია ან ვადა გაუვიდა. მოითხოვე ახალი კოდი.</AuthNotice>
      )}
      <ResetSteps />
      <Link href="/sign-in" className="-my-2 self-center py-3 text-sm text-violet-ink no-underline hover:underline">
        ← შესვლაზე დაბრუნება
      </Link>
    </AuthShell>
  );
}
