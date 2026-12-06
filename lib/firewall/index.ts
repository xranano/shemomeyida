import { screeningVariants } from "./normalize";
import { PATTERNS } from "./patterns";

export interface ScreenResult {
  flagged: boolean;
  matches: string[];
}

/**
 * Screens untrusted shop text (product names, descriptions) for instructions
 * aimed at the AI agent. `matches` holds pattern ids only, never the text itself.
 */
export function screen(text: string): ScreenResult {
  const variants = screeningVariants(text);
  const matchedIds = PATTERNS.filter(({ pattern }) => variants.some((variant) => pattern.test(variant))).map(
    ({ id }) => id,
  );
  // Several patterns can share an id; report each kind of attack once.
  const matches = [...new Set(matchedIds)];
  return { flagged: matches.length > 0, matches };
}
