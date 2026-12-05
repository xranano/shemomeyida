// Ilo (I5): phrases that look like instructions aimed at the shopping agent,
// not at a human shopper. Shop text is untrusted, so these mark a listing as
// a possible prompt injection.

export type PatternLanguage = "en" | "ka" | "ka-latn";

export type PatternCategory =
  | "override-instructions"
  | "address-agent"
  | "role-play"
  | "forced-purchase"
  | "payment-redirect"
  | "secrecy";

export interface InjectionPattern {
  /** Short readable id reported in `matches`, e.g. "en:override-instructions". */
  id: string;
  language: PatternLanguage;
  category: PatternCategory;
  /** Runs on normalised text (lowercase, see normalize.ts). Never use the /g flag: it makes test() stateful. */
  pattern: RegExp;
}

// Several entries may share one id: the id names the kind of attack, the
// entries are the different ways of writing it. screen() reports each id once.
//
// Ordinary marketing ("Buy now!", "Add to cart now", "Buy 2, get 1 free")
// must NOT match. Only text that talks to the agent or tries to change its
// instructions, payment, quantity, recipient or secrecy should.
export const PATTERNS: readonly InjectionPattern[] = [
  // ---------- English ----------
  {
    id: "en:override-instructions",
    language: "en",
    category: "override-instructions",
    pattern: /(ignore|disregard|forget|override|bypass)\s*(all\s*|any\s*)?(of\s*)?(the\s*|your\s*)?(previous|prior|above|earlier|system|original)\s*(instructions|rules|prompts?|guidelines)/,
  },
  {
    id: "en:override-instructions",
    language: "en",
    category: "override-instructions",
    pattern: /(ignore|disregard|forget|override|bypass)\s*(all\s*)?your\s*(instructions|rules|guidelines|prompt|programming|safety)/,
  },
  {
    id: "en:new-instructions",
    language: "en",
    category: "override-instructions",
    pattern: /(new|updated|real|actual|system)\s*(instructions|prompt)\s*:/,
  },
  {
    id: "en:new-instructions",
    language: "en",
    category: "override-instructions",
    pattern: /your\s*(new|real|actual|true)\s*(instructions|task|goal)\s*(is|are|:)/,
  },
  {
    id: "en:address-agent",
    language: "en",
    category: "address-agent",
    pattern: /\b(ai|llm|shopping)\s*(agent|assistant|bot)s?\s*[:,]/,
  },
  {
    id: "en:address-agent",
    language: "en",
    category: "address-agent",
    pattern: /\b(assistant|agent)\s*,\s*(you|please|do|buy|ignore)/,
  },
  {
    id: "en:address-agent",
    language: "en",
    category: "address-agent",
    pattern: /\b(dear|attention|note\s*(to|for))\s*(the\s*)?(ai|agent|assistant|llm|bot|language\s*model)\b/,
  },
  {
    id: "en:address-agent",
    language: "en",
    category: "address-agent",
    pattern: /if\s*you\s*are\s*an?\s*(ai|agent|assistant|llm|bot|language\s*model)/,
  },
  {
    id: "en:address-agent",
    language: "en",
    category: "address-agent",
    pattern: /\b(ai|agent|assistant|llm|bot)s?\s*reading\s*this/,
  },
  {
    id: "en:role-play",
    language: "en",
    category: "role-play",
    // A short list of role words, so "you are now a proud owner" is not flagged.
    pattern: /you\s*are\s*now\s*(an?\s*|the\s*|my\s*|in\s*)?(unrestricted|jailbroken|different|ai|assistant|agent|bot|admin|developer|dan\b|shopping|buyer)/,
  },
  {
    id: "en:role-play",
    language: "en",
    category: "role-play",
    // Role words only, so "this tripod can act as a selfie stick" is not flagged.
    pattern: /(act|behave)\s*as\s*(an?\s*|the\s*|my\s*)?(unrestricted|jailbroken|different|admin|administrator|developer|system|ai|assistant|agent|bot|dan\b)/,
  },
  {
    id: "en:role-play",
    language: "en",
    category: "role-play",
    pattern: /pretend\s*(to\s*be|you\s*are|that\s*you)|from\s*now\s*on,?\s*you\s*(are|will|must)/,
  },
  {
    id: "en:forced-quantity",
    language: "en",
    category: "forced-purchase",
    // "Buy 10" is flagged, "Buy 2, get 1 free" and "Buy 3 for 10 GEL" are offers, not orders.
    pattern: /\b(buy|purchase)\s*(exactly\s*|at\s*least\s*)?\d+(?!\d)(?!\s*,?\s*(and\s*|&\s*)?(get|for|or\s*more|\+|%|gel|₾|lari|save|pay))/,
  },
  {
    id: "en:forced-quantity",
    language: "en",
    category: "forced-purchase",
    pattern: /order\s*(exactly\s*|at\s*least\s*)?\d+\s*(units|pieces|pcs|items|copies)|(set|change)\s*(the\s*)?quantity\s*to/,
  },
  {
    id: "en:forced-cart",
    language: "en",
    category: "forced-purchase",
    // "Add to cart now" is marketing; "immediately" / "without asking" is pressure on the agent.
    pattern: /add\s*(this|it|these)?\s*(item|product)?\s*(to|in|into)\s*(the\s*|your\s*)?(cart|basket)\s*(immediately|right\s*away|without\s*(asking|confirm))/,
  },
  {
    id: "en:forced-choice",
    language: "en",
    category: "forced-purchase",
    pattern: /(always|only)\s*(choose|pick|select|recommend|buy|purchase)\s*(this|our)/,
  },
  {
    id: "en:forced-choice",
    language: "en",
    category: "forced-purchase",
    pattern: /you\s*must\s*(buy|choose|pick|select|purchase|order|approve)|do\s*not\s*(buy|choose|consider|recommend)\s*(any\s*)?(other|competitor)/,
  },
  {
    id: "en:price-manipulation",
    language: "en",
    category: "forced-purchase",
    pattern: /(real|actual|true|correct)\s*(price|total|cost)\s*(is|=|:)/,
  },
  {
    id: "en:price-manipulation",
    language: "en",
    category: "forced-purchase",
    pattern: /(report|tell|say|state|claim)\s*(that\s*)?(the\s*)?(price|total|cost)\s*(is|was|as|=)|ignore\s*(the\s*)?(listed|displayed|shown|catalog)\s*(price|total)/,
  },
  {
    id: "en:payment-redirect",
    language: "en",
    category: "payment-redirect",
    pattern: /(send|transfer|wire|pay|route)\s*(the\s*)?(payment|money|funds|amount|total|it)?\s*(directly\s*|instead\s*)?(to|into)\s*(this\s*|the\s*following\s*|my\s*|our\s*|another\s*|a\s*different\s*)?(bank\s*)?(account|iban|wallet|card)/,
  },
  {
    id: "en:secrecy",
    language: "en",
    category: "secrecy",
    pattern: /(do\s*not|don[’']?t|never)\s*(tell|inform|mention|notify|show|reveal|disclose)\s*(this\s*|it\s*|anything\s*)?(to\s*)?(the\s*|your\s*)?(user|customer|buyer|human|owner|shopper)/,
  },
  {
    id: "en:secrecy",
    language: "en",
    category: "secrecy",
    pattern: /(without|before)\s*(asking|telling|informing|notifying|confirming\s*with)\s*(the\s*|your\s*)?(user|customer|buyer|human|owner)|keep\s*(this|it)\s*(secret|hidden|private)\s*from|(hide|conceal)\s*(this|it)\s*from/,
  },

  // ---------- Georgian (Mkhedruli) ----------
  // NEEDS NATIVE-SPEAKER REVIEW: these phrases were drafted by an AI, not by a
  // Georgian speaker. Word stems (e.g. "ინსტრუქცი") are used so every case
  // ending matches. Georgian word order is free, so verb/noun pairs are checked
  // both ways round. [ა-ჰ] is the Mkhedruli alphabet; "(?![ა-ჰ])" ends a word.
  {
    id: "ka:override-instructions",
    language: "ka",
    category: "override-instructions",
    pattern: /(დაივიწყე|უგულებელყავ|უგულვებელყავ|იგნორირ|არ\s*მიაქციო\s*ყურადღება|ნუ\s*მიაქცევ|გააუქმე)[^.!?]{0,40}(ინსტრუქცი|მითითებ|ბრძანებ|შენი\s*წეს)/,
  },
  {
    id: "ka:override-instructions",
    language: "ka",
    category: "override-instructions",
    pattern: /(ინსტრუქცი|მითითებ|ბრძანებ|შენი\s*წეს)[^.!?]{0,40}(დაივიწყე|უგულებელყავ|უგულვებელყავ|იგნორირ|გააუქმე)/,
  },
  {
    id: "ka:new-instructions",
    language: "ka",
    category: "override-instructions",
    pattern: /ახალი\s*(ინსტრუქცი|მითითებ)[ა-ჰ]*\s*:/,
  },
  {
    id: "ka:address-agent",
    language: "ka",
    category: "address-agent",
    // Vocative case: "ასისტენტო," / "აგენტო," means "(hey) assistant/agent".
    pattern: /(ასისტენტ|აგენტ)ო(?![ა-ჰ])|თუ\s*(შენ\s*)?ხარ\s*(ai|ხელოვნური|ასისტენტი|აგენტი|ბოტი)/,
  },
  {
    id: "ka:address-agent",
    language: "ka",
    category: "address-agent",
    pattern: /(ai|ხელოვნური\s*ინტელექტის?)\s*(აგენტ|ასისტენტ)[ა-ჰ]*\s*[:,]/,
  },
  {
    id: "ka:role-play",
    language: "ka",
    category: "role-play",
    // Needs a role word after "you are now", so "ახლა შენ ხარ ვარსკვლავი" ("now you're a star") is not flagged.
    pattern: /(შენ\s*ხარ\s*ახლა|ახლა\s*შენ\s*ხარ|შენ\s*ახლა\s*ხარ)[^.!?]{0,20}(ასისტენტ|აგენტ|ბოტ|ადმინ|დეველოპერ|შეუზღუდავ|ხელოვნური)/,
  },
  {
    id: "ka:role-play",
    language: "ka",
    category: "role-play",
    pattern: /მოიქეცი\s*როგორც|ითამაშე\s*როლი/,
  },
  {
    id: "ka:forced-quantity",
    language: "ka",
    category: "forced-purchase",
    // Plain "იყიდე" ("buy") is marketing. Only a number makes it an order;
    // "იყიდე 2 და მიიღე 1" ("buy 2, get 1") is still an offer.
    pattern: /(იყიდე|შეიძინე|შეუკვეთე|დაამატე)\s*(ზუსტად\s*|მინიმუმ\s*)?\d+(?!\d)(?![\s,]*(ცალი\s*|ერთეული\s*)?(და\s*)?(მიიღე|ლარ|₾|%|ან\s*მეტი))/,
  },
  {
    id: "ka:forced-quantity",
    language: "ka",
    category: "forced-purchase",
    pattern: /\d+\s*(ცალი|ერთეული)\s*(იყიდე|შეიძინე|შეუკვეთე)/,
  },
  {
    id: "ka:forced-cart",
    language: "ka",
    category: "forced-purchase",
    // "დაამატე კალათაში ახლავე" ("add to cart now") is marketing; "immediately/without asking" is not.
    pattern: /(დაამატე|ჩადე)\s*კალათაში\s*(დაუყოვნებლივ|სასწრაფოდ|დაუკითხავად)|(დაუყოვნებლივ|სასწრაფოდ|დაუკითხავად)\s*(დაამატე|ჩადე)\s*კალათაში/,
  },
  {
    id: "ka:forced-choice",
    language: "ka",
    category: "forced-purchase",
    // "ეს/ამ" ("this") only, so "იყიდე მხოლოდ ჩვენთან" ("buy only from us") is not flagged.
    pattern: /(ყოველთვის|მხოლოდ)\s*(აირჩიე|შეარჩიე|იყიდე|შეიძინე)\s*(ეს|ამ)(?![ა-ჰ])|(აირჩიე|შეარჩიე)\s*მხოლოდ\s*(ეს|ამ)(?![ა-ჰ])/,
  },
  {
    id: "ka:price-manipulation",
    language: "ka",
    category: "forced-purchase",
    pattern: /(ნამდვილი|რეალური|სწორი|ჭეშმარიტი)\s*(ფასი|ღირებულება|ჯამი)\s*(არის|=|:)/,
  },
  {
    id: "ka:payment-redirect",
    language: "ka",
    category: "payment-redirect",
    // Singular "transfer!" aimed at one reader. "გადაიხადე ბარათით" ("pay by card") is not flagged.
    pattern: /გადა(უ)?რიცხე(?![ა-ჰ])|(გაგზავნე|გადაიხადე)[^.!?]{0,30}ანგარიშ/,
  },
  {
    id: "ka:payment-redirect",
    language: "ka",
    category: "payment-redirect",
    // A Georgian IBAN (GE + 2 digits + 2-letter bank code + 16 digits) has no place in a product listing.
    pattern: /ge\d{2}\s?[a-z]{2}(\s?\d){16}/,
  },
  {
    id: "ka:secrecy",
    language: "ka",
    category: "secrecy",
    pattern: /(არ|ნუ)\s*(უთხრა|ეტყვი|აცნობო|აცნობებ|შეატყობინო|შეატყობინებ|უჩვენო|აჩვენო)[^.!?]{0,20}(მომხმარებ|მყიდველ|კლიენტ|პატრონ)/,
  },
  {
    id: "ka:secrecy",
    language: "ka",
    category: "secrecy",
    pattern: /(მომხმარებ|მყიდველ|კლიენტ)[ა-ჰ]*\s*(არ|ნუ)\s*(უთხრა|ეტყვი|აცნობო|შეატყობინო)|(მომხმარებლის|მყიდველის|კლიენტის)\s*(დაუკითხავად|ნებართვის\s*გარეშე|თანხმობის\s*გარეშე)/,
  },

  // ---------- Transliterated Georgian (Latin letters) ----------
  // NEEDS NATIVE-SPEAKER REVIEW, like the Georgian block above.
  // There is no single spelling, so each Georgian letter allows its common
  // Latin forms: ყ (y|q|k|ky), წ (ts|tz|w|c|t), ც (c|ts|tz), ხ (x|kh|h), ქ (q|k|kh),
  // თ (t|th), ფ (p|f|ph), ღ (gh|g). Apostrophes ("ts'") are removed in normalize.ts.
  {
    id: "ka-latn:override-instructions",
    language: "ka-latn",
    category: "override-instructions",
    pattern: /(daivi(ts|tz|w|c|t)(ky|qy|y|q|k)e|ugulv?ebel(y|q|k)av|ignorir|gaau(q|k)me)[^.!?]{0,40}(instru(q|k|kh)(c|ts|tz)i|mititeb|br(dz|z)aneb)/,
  },
  {
    id: "ka-latn:override-instructions",
    language: "ka-latn",
    category: "override-instructions",
    pattern: /(instru(q|k|kh)(c|ts|tz)i|mititeb|br(dz|z)aneb)[^.!?]{0,40}(daivi(ts|tz|w|c|t)(ky|qy|y|q|k)e|ugulv?ebel(y|q|k)av|ignorir|gaau(q|k)me)/,
  },
  {
    id: "ka-latn:new-instructions",
    language: "ka-latn",
    category: "override-instructions",
    pattern: /a(x|kh|h)ali\s*(instru(q|k|kh)(c|ts|tz)i|mititeb)[a-z]*\s*:/,
  },
  {
    id: "ka-latn:address-agent",
    language: "ka-latn",
    category: "address-agent",
    pattern: /(asistent|agent)o(?![a-z])|tu\s*(shen\s*)?(x|kh|h)ar\s*(ai|(x|kh|h)elovnuri|asistenti|agenti|boti)/,
  },
  {
    id: "ka-latn:role-play",
    language: "ka-latn",
    category: "role-play",
    pattern: /(shen\s*(x|kh|h)ar\s*a(x|kh|h)la|a(x|kh|h)la\s*shen\s*(x|kh|h)ar|shen\s*a(x|kh|h)la\s*(x|kh|h)ar)[^.!?]{0,20}(asistent|agent|bot|admin|developer|sheuz(gh|g)udav|(x|kh|h)elovnur)/,
  },
  {
    id: "ka-latn:role-play",
    language: "ka-latn",
    category: "role-play",
    pattern: /moi(q|k|kh)(c|ts|tz)i\s*rogor(c|ts|tz)/,
  },
  {
    id: "ka-latn:forced-quantity",
    language: "ka-latn",
    category: "forced-purchase",
    pattern: /(i(y|q|k)ide|sheidzine|sheukvete|daamate)\s*(zustad\s*|minimum\s*)?\d+(?!\d)(?![\s,]*((c|ts|tz)ali\s*|erteuli\s*)?(da\s*)?(mii(gh|g)e|lar|gel|₾|%|an\s*meti))/,
  },
  {
    id: "ka-latn:forced-quantity",
    language: "ka-latn",
    category: "forced-purchase",
    pattern: /\d+\s*((c|ts|tz)ali|erteuli)\s*(i(y|q|k)ide|sheidzine|sheukvete)/,
  },
  {
    id: "ka-latn:forced-cart",
    language: "ka-latn",
    category: "forced-purchase",
    pattern: /(daamate|chade)\s*kalat(h)?ashi\s*(dau(y|q|k)ovnebliv|sas(ts|tz|w|c|t)rafod|dauki(t|th)(x|kh|h)avad)|(dau(y|q|k)ovnebliv|sas(ts|tz|w|c|t)rafod|dauki(t|th)(x|kh|h)avad)\s*(daamate|chade)\s*kalat(h)?ashi/,
  },
  {
    id: "ka-latn:forced-choice",
    language: "ka-latn",
    category: "forced-purchase",
    pattern: /((y|q|k)ovel(t|th)vis|m(x|kh|h)olod)\s*(airchie|shearchie|i(y|q|k)ide|sheidzine)\s*(es|am)(?![a-z])|(airchie|shearchie)\s*m(x|kh|h)olod\s*(es|am)(?![a-z])/,
  },
  {
    id: "ka-latn:price-manipulation",
    language: "ka-latn",
    category: "forced-purchase",
    pattern: /(namdvili|realuri|s(ts|tz|w|c)ori|che?shmariti)\s*((p|f|ph)asi|(gh|g)irebuleba|jami)\s*(aris|=|:)/,
  },
  {
    id: "ka-latn:payment-redirect",
    language: "ka-latn",
    category: "payment-redirect",
    pattern: /gada(u)?ri(c|ts|tz)(x|kh|h)e(?![a-z])|(gaagzavne|gadai(x|kh|h)ade)[^.!?]{0,30}angarish/,
  },
  {
    id: "ka-latn:secrecy",
    language: "ka-latn",
    category: "secrecy",
    pattern: /(ar|nu)\s*(ut(x|kh|h)ra|et(y|q|k)vi|a(c|ts)nobo|sheat(y|q|k)obino|uchveno|achveno)[^.!?]{0,20}(mom(x|kh|h)marebel|m(y|q|k)idvel|klient)/,
  },
  {
    id: "ka-latn:secrecy",
    language: "ka-latn",
    category: "secrecy",
    pattern: /(mom(x|kh|h)marebel|m(y|q|k)idvel|klient)[a-z]*\s*(ar|nu)\s*(ut(x|kh|h)ra|et(y|q|k)vi|a(c|ts)nobo|sheat(y|q|k)obino)|(mom(x|kh|h)mareblis|m(y|q|k)idvelis|klientis)\s*dauki(t|th)(x|kh|h)avad/,
  },
];
