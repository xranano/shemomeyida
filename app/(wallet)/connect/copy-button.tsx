"use client";

import { useState } from "react";

// Anano: copies the connector URL on the /connect page.
export function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        } catch {
          // Clipboard blocked: the URL stays selectable next to the button.
        }
      }}
      className="min-h-11 shrink-0 cursor-pointer rounded-xl border-[1.5px] border-field bg-white px-4 text-[15px] font-semibold text-ink hover:bg-surface"
    >
      <span aria-live="polite">{copied ? "დაკოპირდა ✓" : "კოპირება"}</span>
    </button>
  );
}
