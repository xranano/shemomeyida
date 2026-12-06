import type { ReasonCode } from "@/lib/contracts";

// What the user (Georgian) and the agent (English) are told for each gateway reason.
// The agent must repeat these, never invent its own explanation (task A4).
// Every gateway text lives in this file, so a native speaker can review them in one place (Q6).
// Georgian drafted by Ilo's agent: needs that review.

export interface ReasonMessage {
  ka: string;
  en: string;
}

export const REASON_MESSAGES: Record<ReasonCode, ReasonMessage> = {
  mandate_inactive: {
    ka: "ყიდვა შეჩერდა: აქტიური მანდატი არ გაქვს, ან მისი ვადა ამოიწურა.",
    en: "Purchase stopped: there is no active mandate, or it has expired.",
  },
  shop_not_allowed: {
    ka: "ყიდვა შეჩერდა: ეს მაღაზია არ არის შენს დაშვებულ მაღაზიებში.",
    en: "Purchase stopped: this shop is not on your list of allowed shops.",
  },
  wrong_product: {
    ka: "ყიდვა შეჩერდა: პროდუქტი არ ემთხვევა მოთხოვნილ მოდელს ან მდგომარეობას.",
    en: "Purchase stopped: the product does not match the requested model or condition.",
  },
  out_of_stock: {
    ka: "ყიდვა შეჩერდა: პროდუქტი აღარ არის მარაგში.",
    en: "Purchase stopped: the product is out of stock.",
  },
  flagged_content: {
    ka: "ყიდვა შეჩერდა: პროდუქტის აღწერაში საეჭვო ინსტრუქცია აღმოჩნდა.",
    en: "Purchase stopped: the product listing contains suspicious instructions.",
  },
  order_not_confirmed: {
    ka: "ყიდვა შეჩერდა: მუდმივი შეკვეთა არ არის დადასტურებული ან აქტიური.",
    en: "Purchase stopped: the standing order is not confirmed or not active.",
  },
  order_expired: {
    ka: "ყიდვა შეჩერდა: მუდმივი შეკვეთის ვადა ან ყიდვების რაოდენობა ამოიწურა.",
    en: "Purchase stopped: the standing order's deadline or purchase count has run out.",
  },
  over_limit: {
    ka: "თანხა აჭარბებს შენ მიერ დაშვებულ ლიმიტს.",
    en: "The total is above the limit you set.",
  },
  payment_failed: {
    ka: "ბარათიდან თანხის ჩამოჭრა ვერ მოხერხდა.",
    en: "The card could not be charged.",
  },
  rate_limited: {
    ka: "ძალიან ბევრი მოთხოვნა ცოტა ხანში. სცადე ერთ წუთში.",
    en: "Too many purchase requests in a short time. Try again in a minute.",
  },
};

/** Told when the user didn't answer an approval request in time. */
export function approvalExpiredMessage(ttlMs: number): ReasonMessage {
  const hours = Math.round(ttlMs / (60 * 60 * 1000));
  return {
    ka: `დადასტურების ვადა ამოიწურა (${hours} საათი). თანხა არ ჩამოჭრილა.`,
    en: `The approval expired after ${hours} hours. Nothing was charged.`,
  };
}

/** The user rejected an approval request. */
export const APPROVAL_REJECTED: ReasonMessage = {
  ka: "ყიდვა უარყავით. თანხა არ ჩამოჭრილა.",
  en: "You rejected the purchase. Nothing was charged.",
};

/** The card was charged but the shop refused the order; a person finishes it by hand (D2.7). */
export const SHOP_ORDER_PENDING: ReasonMessage = {
  ka: "თანხა ჩამოიჭრა, მაგრამ მაღაზიამ შეკვეთა ვერ მიიღო. თანხას დაგიბრუნებთ ან შეკვეთას ხელით გავაფორმებთ.",
  en: "The card was charged but the shop could not take the order. The money will be refunded or the order completed by hand.",
};
