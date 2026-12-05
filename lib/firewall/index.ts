import { PATTERNS } from "./patterns";

export interface ScreenResult {
  flagged: boolean;
  matches: string[];
}

/** Screen untrusted shop text (product descriptions) for injected instructions. */
export function screen(text: string): ScreenResult {
  const matches = PATTERNS.filter((p) => p.test(text)).map((p) => p.source);
  return { flagged: matches.length > 0, matches };
}
