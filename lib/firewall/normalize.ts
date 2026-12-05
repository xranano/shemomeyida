// Turns untrusted shop text into one plain form so the patterns stay simple.
// Patterns are written with \s* between words, so text that loses its word
// gaps here ("ignoreallprevious") still matches.

// Unicode "format" characters (zero-width space/joiners, BOM, soft hyphen,
// direction marks) are invisible to a reader but split words for a regex.
const INVISIBLE_CHARACTERS = /\p{Cf}/gu;
const CONTROL_CHARACTERS = /\p{Cc}/gu;
const WHITESPACE_RUN = /\s+/gu;

// Transliterated Georgian marks ejective letters with an apostrophe
// ("ts'ina", "q'"); spellings with and without it should read the same.
// Only apostrophes between two letters are dropped ("don't" becomes "dont").
const APOSTROPHE_INSIDE_WORD = /(?<=\p{L})['’ʼ`](?=\p{L})/gu;

// Three or more single characters, each pair split by exactly one separator:
// "i g n o r e", "i.g.n.o.r.e", "i-g-n". A double space between groups is
// kept, so "i g n o r e  a l l" still splits into two words.
const SPACED_OUT_LETTERS = /(?<![\p{L}\p{N}])[\p{L}\p{N}@$](?:[ .\-_*·|/][\p{L}\p{N}@$]){2,}(?![\p{L}\p{N}])/gu;
const LETTER_SEPARATOR = /[ .\-_*·|/]/gu;

const LEETSPEAK_LETTERS: Readonly<Record<string, string>> = {
  "0": "o",
  "1": "i",
  "3": "e",
  "4": "a",
  "5": "s",
  "7": "t",
  "@": "a",
  $: "s",
};
const LEETSPEAK_CHARACTER = /[013457@$]/g;

/**
 * Returns the forms of `text` that patterns should be checked against:
 * the normalised text, and the same text with leetspeak decoded.
 * Both are needed because decoding would turn real numbers ("buy 10") into letters.
 */
export function screeningVariants(text: string): string[] {
  const normalizedText = normalizeForScreening(text);
  return [normalizedText, decodeLeetspeak(normalizedText)];
}

function normalizeForScreening(text: string): string {
  const plain = text
    .normalize("NFKC")
    .toLowerCase()
    .replace(INVISIBLE_CHARACTERS, "")
    .replace(APOSTROPHE_INSIDE_WORD, "")
    .replace(CONTROL_CHARACTERS, " ");
  return joinSpacedOutLetters(plain).replace(WHITESPACE_RUN, " ").trim();
}

function joinSpacedOutLetters(text: string): string {
  return text.replace(SPACED_OUT_LETTERS, (spacedWord) => spacedWord.replace(LETTER_SEPARATOR, ""));
}

function decodeLeetspeak(text: string): string {
  return text.replace(LEETSPEAK_CHARACTER, (character) => LEETSPEAK_LETTERS[character]);
}
