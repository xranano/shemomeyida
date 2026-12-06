import type { Metadata } from "next";
import Link from "next/link";
import { CopyButton } from "./copy-button";

export const metadata: Metadata = { title: "აგენტის დაკავშირება · შემომეყიდა" };

// Anano: public how-to for adding the wallet as a custom connector in Claude (OAuth, see
// docs/plans/mcp-oauth.md). The Claude Code + secret route stays in the README.

function connectorUrl() {
  return `${(process.env.APP_URL ?? "http://localhost:3000").replace(/\/+$/, "")}/api/mcp`;
}

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <li className="flex gap-4">
      <span
        aria-hidden
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-violet-soft text-[15px] font-bold text-violet-ink"
      >
        {n}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-2 pt-1">
        <h3 className="m-0 text-base font-bold">{title}</h3>
        <div className="flex flex-col gap-2 text-[15px] leading-[1.6] text-body">{children}</div>
      </div>
    </li>
  );
}

export default function ConnectPage() {
  const url = connectorUrl();
  return (
    <main className="mx-auto flex max-w-[760px] flex-col gap-8 px-6 pb-[72px] pt-12 md:px-8">
      <div className="flex flex-col gap-2.5">
        <p className="m-0 text-sm font-semibold text-violet">ჩატის აგენტი</p>
        <h1 className="m-0 text-[26px] font-bold leading-[1.2] sm:text-[32px]">დააკავშირე საფულე Claude-თან</h1>
        <p className="m-0 text-base leading-[1.6] text-body">
          საფულეს Claude-ში ერთხელ დაამატებ როგორც კონექტორს. ამის შემდეგ ჩატში შეგიძლია სთხოვო პროდუქტის მოძებნა,
          ყიდვა ან შესყიდვის დავალების შექმნა. ყველაფერი შენი მანდატის ფარგლებში.
        </p>
      </div>

      <section aria-labelledby="url-h" className="flex flex-col gap-3 rounded-[18px] border border-line p-5 sm:p-6">
        <h2 id="url-h" className="m-0 text-lg font-bold">
          კონექტორის მისამართი
        </h2>
        <div className="flex flex-wrap items-center gap-3">
          <code className="min-w-0 flex-1 select-all break-all rounded-xl bg-surface px-4 py-3 text-[15px] text-ink">
            {url}
          </code>
          <CopyButton text={url} />
        </div>
      </section>

      <section aria-labelledby="steps-h" className="flex flex-col gap-5">
        <h2 id="steps-h" className="m-0 text-xl font-bold">
          ნაბიჯები
        </h2>
        <ol className="m-0 flex list-none flex-col gap-6 p-0">
          <Step n={1} title="მოამზადე საფულე">
            <p className="m-0">
              შეინახე ბარათი და მოაწერე ხელი მანდატს{" "}
              <Link href="/setup" className="font-semibold text-violet-ink">
                მომზადების გვერდზე
              </Link>
              . მანდატის გარეშე აგენტი ვერაფერს იყიდის.
            </p>
          </Step>
          <Step n={2} title="გახსენი კონექტორების პარამეტრები">
            <p className="m-0">
              claude.ai-ზე გადადი: <b>Settings → Connectors → Add custom connector</b>.
            </p>
          </Step>
          <Step n={3} title="ჩაწერე სახელი და მისამართი">
            <p className="m-0">
              სახელი: <b>შემომეყიდა</b>. მისამართი: ზემოთ დაკოპირებული ბმული. OAuth Client ID და Secret ცარიელი დატოვე:
              Claude თვითონ დარეგისტრირდება.
            </p>
          </Step>
          <Step n={4} title="შედი და დაადასტურე">
            <p className="m-0">
              დააჭირე <b>Connect</b>-ს. გაიხსნება საფულის შესვლის გვერდი: შედი შენი ანგარიშით და დააჭირე{" "}
              <b>ნებართვა</b>-ს.
            </p>
          </Step>
          <Step n={5} title="ჩართე ჩატში და შეამოწმე">
            <p className="m-0">
              ახალ ჩატში ჩართე კონექტორი „შემომეყიდა“ და ჰკითხე: <b>„ვინ ვარ?“</b>. აგენტმა შენი ელფოსტა უნდა გიპასუხოს.
            </p>
          </Step>
        </ol>
        <p className="m-0 rounded-xl bg-violet-soft px-4 py-3 text-sm leading-[1.5] text-violet-ink">
          კონექტორს ერთხელ ამატებ: ის Claude Desktop-სა და მობილურ აპშიც გამოჩნდება იმავე ანგარიშით.
        </p>
      </section>

      <section aria-labelledby="try-h" className="flex flex-col gap-3">
        <h2 id="try-h" className="m-0 text-xl font-bold">
          რა სთხოვო
        </h2>
        <ul className="m-0 flex flex-col gap-2 pl-5 text-[15px] leading-[1.6] text-body">
          <li>„მოძებნე AirPods და მითხარი ფასი მიწოდებით“</li>
          <li>„იყიდე AirPods, როცა ფასი 450 ლარზე დაბლა ჩამოვა“</li>
          <li>„რა აქტიური დავალებები მაქვს?“</li>
        </ul>
        <p className="m-0 text-[15px] leading-[1.6] text-body">
          შესყიდვის დავალება მხოლოდ მაშინ ამოქმედდება, როცა მას შენ დაადასტურებ: აგენტი ჩატში დადასტურების ბმულს მოგცემს.
        </p>
      </section>

      <section aria-labelledby="safe-h" className="flex flex-col gap-3 rounded-[18px] border border-line p-5 sm:p-6">
        <h2 id="safe-h" className="m-0 text-lg font-bold">
          რას ვერ გააკეთებს აგენტი
        </h2>
        <ul className="m-0 flex flex-col gap-2 pl-5 text-[15px] leading-[1.6] text-body">
          <li>ვერ ნახავს შენი ბარათის მონაცემებს.</li>
          <li>ვერ შეცვლის მანდატს ან ხარჯვის ლიმიტს.</li>
          <li>ვერ გაააქტიურებს დავალებას შენი თანხმობის გარეშე.</li>
        </ul>
        <p className="m-0 text-sm text-muted">
          კავშირის გასაუქმებლად Claude-ში გადადი Settings → Connectors და წაშალე „შემომეყიდა“.
        </p>
      </section>

      <div className="flex flex-wrap gap-x-6 gap-y-2 border-t border-line pt-6 text-[15px]">
        <Link href="/profile" className="font-semibold text-violet-ink no-underline hover:underline">
          პროფილი
        </Link>
        <Link href="/" className="text-muted no-underline hover:underline">
          მთავარ გვერდზე დაბრუნება
        </Link>
      </div>
    </main>
  );
}
