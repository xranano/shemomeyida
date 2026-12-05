import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { db } from "@/lib/db";
import type { PaymentAdapter } from "@/lib/contracts";
import { getPaymentAdapter, getPaymentProvider, type PaymentProvider } from "@/lib/payments/adapter";
import { CallbackError } from "@/lib/payments/errors";
import { decryptToken, encryptToken } from "@/lib/payments/token-crypto";
import { toIso, WalletError } from "./errors";

// Saved cards. The token is stored encrypted (card_token_enc) and never leaves
// the server: nothing here returns it except getActiveCardToken(), which is for
// the charging code only.

const UNIQUE_VIOLATION = "23505";

const activeCardSchema = z.object({
  id: z.string(),
  provider: z.enum(["mock", "flitt", "tbc"]),
  card_token_enc: z.string(),
});
type ActiveCardRow = z.infer<typeof activeCardSchema>;

async function findActiveCard(client: SupabaseClient, userId: string): Promise<ActiveCardRow | null> {
  const { data, error } = await client
    .from("cards")
    .select("id, provider, card_token_enc")
    .eq("user_id", userId)
    .eq("status", "active")
    .maybeSingle();
  if (error) throw new Error(`cards lookup failed (${error.code})`);
  return data ? activeCardSchema.parse(data) : null;
}

function holdsToken(row: ActiveCardRow, provider: PaymentProvider, cardToken: string): boolean {
  if (row.provider !== provider) return false;
  try {
    return decryptToken(row.card_token_enc) === cardToken;
  } catch {
    return false;
  }
}

/**
 * Makes this token the user's one active card. Idempotent: the provider may
 * deliver the same save twice (server callback and browser return), and the
 * second call changes nothing.
 */
export async function saveCard(
  userId: string,
  provider: PaymentProvider,
  cardToken: string,
  maskedCard: string,
  deps: { db: SupabaseClient } = { db: db() },
): Promise<{ cardId: string; created: boolean }> {
  const current = await findActiveCard(deps.db, userId);
  if (current && holdsToken(current, provider, cardToken)) {
    return { cardId: current.id, created: false };
  }

  if (current) {
    const { error } = await deps.db
      .from("cards")
      .update({ status: "removed" })
      .eq("id", current.id)
      .eq("status", "active");
    if (error) throw new Error(`removing the previous card failed (${error.code})`);
  }

  const { data, error } = await deps.db
    .from("cards")
    .insert({
      user_id: userId,
      provider,
      card_token_enc: encryptToken(cardToken),
      masked_card: maskedCard || null,
      status: "active",
    })
    .select("id")
    .single();

  if (error?.code === UNIQUE_VIOLATION) {
    // Another delivery of the same save won the race.
    const winner = await findActiveCard(deps.db, userId);
    if (winner && holdsToken(winner, provider, cardToken)) return { cardId: winner.id, created: false };
  }
  if (error || !data) throw new Error(`saving the card failed (${error?.code ?? "no row"})`);
  return { cardId: z.object({ id: z.string() }).parse(data).id, created: true };
}

const savedCardSchema = z.object({
  userId: z.string().min(1),
  cardToken: z.string().min(1),
  maskedCard: z.string(),
});

export type CardSaveOutcome = "saved" | "declined" | "rejected";

/**
 * Handles a provider callback for a card save.
 * saved:    the token is stored.
 * declined: a genuine callback, but the save did not succeed. Nothing stored.
 * rejected: bad signature or malformed payload. Nothing stored.
 */
export async function completeCardSave(
  payload: unknown,
  deps: {
    adapter: PaymentAdapter;
    provider: PaymentProvider;
    save: typeof saveCard;
  } = { adapter: getPaymentAdapter(), provider: getPaymentProvider(), save: saveCard },
): Promise<CardSaveOutcome> {
  let result: unknown;
  try {
    result = await deps.adapter.handleCallback(payload);
  } catch (error) {
    if (error instanceof CallbackError) return error.code === "not_approved" ? "declined" : "rejected";
    throw error;
  }
  const card = savedCardSchema.safeParse(result);
  if (!card.success) return "rejected";
  const { cardId, created } = await deps.save(
    card.data.userId,
    deps.provider,
    card.data.cardToken,
    card.data.maskedCard,
  );
  console.info("[cards] saved", JSON.stringify({ user_id: card.data.userId, card_id: cardId, created }));
  return "saved";
}

const cardViewSchema = z.object({
  id: z.string(),
  provider: z.enum(["mock", "flitt", "tbc"]),
  masked_card: z.string().nullable(),
  created_at: z.string(),
});

/** What the wallet shows about a card. Never the token. */
export type CardView = z.infer<typeof cardViewSchema>;

/** The user's active cards, without the token. */
export async function listCards(
  userId: string,
  deps: { db: SupabaseClient } = { db: db() },
): Promise<CardView[]> {
  const { data, error } = await deps.db
    .from("cards")
    .select("id, provider, masked_card, created_at")
    .eq("user_id", userId)
    .eq("status", "active")
    .order("created_at", { ascending: false });
  if (error) throw new Error(`listing cards failed (${error.code})`);
  return z
    .array(cardViewSchema)
    .parse(data ?? [])
    .map((card) => ({ ...card, created_at: toIso(card.created_at) }));
}

/** The provider's hosted card page. The card is saved later, by the callback. */
export async function startCardSave(
  userId: string,
  deps: { adapter: PaymentAdapter } = { adapter: getPaymentAdapter() },
): Promise<{ redirectUrl: string }> {
  return deps.adapter.startCardSave(userId);
}

/** Marks the user's card removed. Throws not_found for a card that isn't theirs or isn't active. */
export async function removeCard(
  userId: string,
  cardId: string,
  deps: { db: SupabaseClient } = { db: db() },
): Promise<void> {
  const { data, error } = await deps.db
    .from("cards")
    .update({ status: "removed" })
    .eq("id", cardId)
    .eq("user_id", userId)
    .eq("status", "active")
    .select("id");
  if (error) throw new Error(`removing the card failed (${error.code})`);
  if (!data || data.length === 0) throw new WalletError("not_found");
}

/** The id of the user's active card, or null. */
export async function getActiveCardId(
  userId: string,
  deps: { db: SupabaseClient } = { db: db() },
): Promise<string | null> {
  return (await findActiveCard(deps.db, userId))?.id ?? null;
}

/** The decrypted token of the user's active card. Server-side charging only. */
export async function getActiveCardToken(
  userId: string,
  deps: { db: SupabaseClient } = { db: db() },
): Promise<{ cardId: string; provider: ActiveCardRow["provider"]; token: string } | null> {
  const card = await findActiveCard(deps.db, userId);
  if (!card) return null;
  return { cardId: card.id, provider: card.provider, token: decryptToken(card.card_token_enc) };
}
