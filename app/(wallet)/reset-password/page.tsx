import { redirect } from "next/navigation";

// Ilo (I9b): password reset now uses a one-time email code on /forgot-password. This address stays
// only so old reset emails and the /api/auth/confirm route still land somewhere useful.
export default function ResetPasswordPage() {
  redirect("/forgot-password");
}
