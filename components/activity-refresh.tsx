"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Re-renders the server page every `intervalMs` while the tab is visible. */
export function ActivityRefresh({ intervalMs = 1500 }: { intervalMs?: number }) {
  const router = useRouter();

  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | null = null;

    const start = () => {
      if (timer) return;
      timer = setInterval(() => router.refresh(), intervalMs);
    };
    const stop = () => {
      if (timer) clearInterval(timer);
      timer = null;
    };
    const onVisibility = () => {
      if (document.hidden) {
        stop();
      } else {
        router.refresh();
        start();
      }
    };

    if (!document.hidden) start();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [router, intervalMs]);

  return null;
}

/** Highlights its row briefly when the id was not on screen at the last render. */
export function NewRowHighlight({ ids }: { ids: string[] }) {
  useEffect(() => {
    const w = window as unknown as { __seenActivity?: Set<string> };
    const seen = w.__seenActivity;
    if (seen) {
      for (const id of ids) {
        if (seen.has(id)) continue;
        const el = document.getElementById(`activity-${id}`);
        if (!el) continue;
        el.classList.add("bg-amber-400/25");
        setTimeout(() => el.classList.remove("bg-amber-400/25"), 2500);
      }
    }
    w.__seenActivity = new Set(ids);
  }, [ids]);

  return null;
}
