import Link from "next/link";

// Anano: the shared layout of the terms and privacy pages (signed in or not).

export type LegalSection = { title: string; body: string[] };

export function LegalPage({
  eyebrow,
  title,
  intro,
  sections,
  other,
}: {
  eyebrow: string;
  title: string;
  intro: string;
  sections: LegalSection[];
  other: { href: string; label: string };
}) {
  return (
    <main className="mx-auto flex max-w-[760px] flex-col gap-8 px-6 pb-[72px] pt-12 md:px-8">
      <div className="flex flex-col gap-2.5">
        <p className="m-0 text-sm font-semibold text-violet">{eyebrow}</p>
        <h1 className="m-0 text-[32px] font-bold leading-[1.2]">{title}</h1>
        <p className="m-0 text-base leading-[1.6] text-body">{intro}</p>
        <p className="m-0 text-sm text-muted">ბოლო განახლება: 6 დეკემბერი, 2026</p>
      </div>

      <p className="m-0 rounded-xl bg-violet-soft px-4 py-3 text-sm leading-[1.5] text-violet-ink">
        შემომეყიდა სადემონსტრაციო პროექტია. მაღაზიები სიმულირებულია და აქ ნამდვილი საქონელი არ იყიდება.
      </p>

      {sections.map((section, i) => (
        <section key={section.title} aria-labelledby={`legal-${i}`} className="flex flex-col gap-3">
          <h2 id={`legal-${i}`} className="m-0 text-xl font-bold">
            {i + 1}. {section.title}
          </h2>
          {section.body.map((paragraph) => (
            <p key={paragraph} className="m-0 text-base leading-[1.7] text-body">
              {paragraph}
            </p>
          ))}
        </section>
      ))}

      <div className="flex flex-wrap gap-x-6 gap-y-2 border-t border-line pt-6 text-[15px]">
        <Link href={other.href} className="font-semibold text-violet-ink no-underline hover:underline">
          {other.label}
        </Link>
        <Link href="/" className="text-muted no-underline hover:underline">
          მთავარ გვერდზე დაბრუნება
        </Link>
      </div>
    </main>
  );
}
