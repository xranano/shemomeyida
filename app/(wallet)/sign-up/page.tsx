import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthDivider, AuthShell } from "@/components/auth-form";
import { getSessionUser } from "@/lib/auth";
import { SignUpSteps } from "./sign-up-steps";

export const dynamic = "force-dynamic";

// Ilo (I9b): sign-up. The account works only after the one-time code from the email is typed in.
export default async function SignUpPage() {
  if (await getSessionUser().catch(() => null)) redirect("/");

  return (
    <AuthShell title="შექმენი ანგარიში" subtitle="ერთი წუთი: ელფოსტა, პაროლი და ერთჯერადი კოდი ფოსტიდან.">
      <SignUpSteps />
      {/* Anano: links to the terms and privacy pages (design canvas, sign-up). */}
      <p className="m-0 text-[13px] leading-[1.5] text-muted">
        ანგარიშის შექმნით ეთანხმები{" "}
        <Link href="/terms" className="font-semibold text-violet-ink no-underline hover:underline">
          წესებს
        </Link>{" "}
        და{" "}
        <Link href="/privacy" className="font-semibold text-violet-ink no-underline hover:underline">
          კონფიდენციალურობის პოლიტიკას
        </Link>
        .
      </p>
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
