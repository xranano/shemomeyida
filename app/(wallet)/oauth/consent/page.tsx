import { redirect } from "next/navigation";
import { AuthNotice, AuthShell } from "@/components/auth-form";
import { getSessionUser } from "@/lib/auth";
import { oauthConsent, type OAuthConsentDetails } from "@/lib/auth/session";
import { consentPath, isAuthorizationId } from "@/lib/mcp/oauth";
import { approveAction, denyAction } from "./actions";

export const dynamic = "force-dynamic";

// Anano (MCP OAuth): Supabase's OAuth 2.1 server sends the browser here (Authorization Path
// /oauth/consent) when someone adds the wallet as a connector in Claude. The person signs in,
// sees who is asking, and approves or denies. Supabase then sends them back to Claude.

const CAN = [
  "პროდუქტების ძებნა მაღაზიებში",
  "ყიდვა მხოლოდ შენი ხელმოწერილი მანდატის ლიმიტში",
  "მუდმივი შეკვეთის მომზადება (ამოქმედდება მხოლოდ შენი დადასტურების შემდეგ)",
];
const CANNOT = ["მანდატის ხელმოწერა ან ლიმიტის შეცვლა", "შეკვეთების დადასტურება შენ მაგივრად", "ბარათის ნომრის ნახვა"];

export default async function ConsentPage({
  searchParams,
}: {
  searchParams: Promise<{ authorization_id?: string; error?: string }>;
}) {
  const { authorization_id: id, error } = await searchParams;
  if (!isAuthorizationId(id)) return <Problem text="ბმული არასწორია. დაბრუნდი Claude-ში და სცადე კავშირი თავიდან." />;

  if (!(await getSessionUser().catch(() => null))) {
    redirect(`/sign-in?next=${encodeURIComponent(consentPath(id))}`);
  }

  let details: OAuthConsentDetails;
  try {
    details = await (await oauthConsent()).details(id);
  } catch (err) {
    console.error("[oauth] consent details failed:", err instanceof Error ? err.message : err);
    return <Problem text="შემოწმება ახლა ვერ ხერხდება. სცადე ცოტა ხანში." />;
  }
  if (details.kind === "redirect") redirect(details.redirectUrl); // already approved earlier
  if (details.kind === "invalid") {
    return <Problem text="ეს მოთხოვნა ვადაგასულია ან უკვე გამოყენებულია. დაბრუნდი Claude-ში და სცადე თავიდან." />;
  }

  return (
    <AuthShell
      title={`${details.clientName || "Claude"}-ს სურს შენი საფულის გამოყენება`}
      subtitle={`შესული ხარ როგორც ${details.email}.`}
    >
      {error === "failed" && <AuthNotice tone="error">ვერ მოხერხდა. სცადე თავიდან.</AuthNotice>}

      <List title="შეეძლება" items={CAN} mark="✓" />
      <List title="ვერ შეძლებს" items={CANNOT} mark="✕" />

      <p className="m-0 text-[13px] leading-[1.5] text-muted">
        დაბრუნდება მისამართზე: <span className="break-all font-mono text-ink">{details.redirectUri}</span>
        <br />
        კავშირის გაუქმება ნებისმიერ დროს შეგიძლია Claude-ის კონექტორების პარამეტრებიდან.
      </p>

      <div className="flex gap-3">
        <form action={denyAction} className="flex-1">
          <input type="hidden" name="authorization_id" value={details.authorizationId} />
          <button
            type="submit"
            className="press min-h-[52px] w-full cursor-pointer rounded-xl border-[1.5px] border-field bg-white px-5 text-base font-semibold text-ink hover:bg-surface"
          >
            უარყოფა
          </button>
        </form>
        <form action={approveAction} className="flex-1">
          <input type="hidden" name="authorization_id" value={details.authorizationId} />
          <button
            type="submit"
            className="press min-h-[52px] w-full cursor-pointer rounded-xl border-0 bg-violet px-5 text-base font-bold text-white hover:bg-violet-hover"
          >
            ნებართვა
          </button>
        </form>
      </div>
    </AuthShell>
  );
}

function List({ title, items, mark }: { title: string; items: string[]; mark: string }) {
  return (
    <div className="flex flex-col gap-2">
      <p className="m-0 text-sm font-semibold text-ink">{title}</p>
      <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
        {items.map((item) => (
          <li key={item} className="flex gap-2.5 text-[15px] leading-[1.5] text-muted">
            <span aria-hidden className={mark === "✓" ? "text-violet-ink" : "text-orange-ink"}>
              {mark}
            </span>
            {item}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Problem({ text }: { text: string }) {
  return (
    <AuthShell title="Claude-თან დაკავშირება">
      <AuthNotice tone="error">{text}</AuthNotice>
    </AuthShell>
  );
}
