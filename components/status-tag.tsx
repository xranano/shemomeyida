// The design's status label: a coloured dot and a short bold word.

export type Tone = "sky" | "violet" | "orange" | "neutral" | "lilac";

const TEXT: Record<Tone, string> = {
  sky: "text-sky-ink",
  violet: "text-violet-ink",
  orange: "text-orange-ink",
  neutral: "text-body",
  lilac: "text-lilac-soft",
};

const DOT: Record<Tone, string> = {
  sky: "bg-sky",
  violet: "bg-violet",
  orange: "bg-orange",
  neutral: "bg-faint",
  lilac: "bg-lilac",
};

export function Dot({ className }: { className: string }) {
  return <span aria-hidden className={`h-2 w-2 shrink-0 rounded-full ${className}`} />;
}

export function StatusTag({ tone, children, className = "" }: { tone: Tone; children: React.ReactNode; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap text-[13px] font-semibold ${TEXT[tone]} ${className}`}>
      <Dot className={DOT[tone]} />
      {children}
    </span>
  );
}
