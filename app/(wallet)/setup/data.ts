import { db } from "@/lib/db";

export type SavedCard = {
  maskedCard: string | null;
  provider: "mock" | "flitt" | "tbc";
  createdAt: string;
};

/** The user's active card for display. Never selects the token. */
export async function getSavedCard(userId: string): Promise<SavedCard | null> {
  const { data, error } = await db()
    .from("cards")
    .select("masked_card, provider, created_at")
    .eq("user_id", userId)
    .eq("status", "active")
    .maybeSingle();
  if (error) throw new Error(`cards lookup failed (${error.code})`);
  if (!data) return null;
  return { maskedCard: data.masked_card, provider: data.provider, createdAt: data.created_at };
}
