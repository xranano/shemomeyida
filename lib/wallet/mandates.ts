import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { db } from "@/lib/db";
import type { Mandate, Tetri } from "@/lib/contracts";
import { getActiveCardId } from "./cards";
import { isFutureIso, toIso, WalletError } from "./errors";

// Mandates: the user's spending rules. Creating and revoking one is human-only;
// the routes check that with requireHuman().

const COLUMNS = "id, user_id, monthly_limit, allowed_shops, expires_at, status";

const mandateRow = z.object({
  id: z.string(),
  user_id: z.string(),
  monthly_limit: z.number().int(),
  allowed_shops: z.array(z.string()),
  expires_at: z.string(),
  status: z.enum(["active", "revoked"]),
});

export const createMandateInput = z.object({
  monthly_limit: z.number().int().positive(),
  allowed_shops: z.array(z.string().min(1)).min(1),
  expires_at: z.string().refine(isFutureIso, "must be an ISO date in the future"),
});
export type CreateMandateInput = z.infer<typeof createMandateInput>;

export const revokeMandateInput = z.object({ id: z.string().min(1), status: z.literal("revoked") });

export type MandateView = Mandate & { spent_this_month?: Tetri; remaining_this_month?: Tetri };

export type MandateBudget = { monthly_limit: Tetri; spent_this_month: Tetri; remaining: Tetri };

function toMandate(row: unknown): Mandate {
  const m = mandateRow.parse(row);
  return { ...m, expires_at: toIso(m.expires_at) };
}

async function spentThisMonth(client: SupabaseClient, mandateId: string): Promise<Tetri> {
  const { data, error } = await client.rpc("mandate_spent_this_month", { p_mandate_id: mandateId });
  if (error) throw new Error(`reading the month's spending failed (${error.code})`);
  return z.coerce.number().int().parse(data);
}

/** All the user's mandates, newest first. The active one also carries this month's spending. */
export async function listMandates(
  userId: string,
  deps: { db: SupabaseClient } = { db: db() },
): Promise<MandateView[]> {
  const { data, error } = await deps.db
    .from("mandates")
    .select(COLUMNS)
    .eq("user_id", userId)
    .order("created_at", { ascending: false });
  if (error) throw new Error(`listing mandates failed (${error.code})`);
  const mandates = (data ?? []).map(toMandate);
  return Promise.all(
    mandates.map(async (mandate): Promise<MandateView> => {
      if (mandate.status !== "active") return mandate;
      const spent = await spentThisMonth(deps.db, mandate.id);
      return {
        ...mandate,
        spent_this_month: spent,
        remaining_this_month: Math.max(0, mandate.monthly_limit - spent),
      };
    }),
  );
}

/** The user's active, unexpired mandate, or null. */
export async function getActiveMandate(
  userId: string,
  deps: { db: SupabaseClient } = { db: db() },
): Promise<Mandate | null> {
  const { data, error } = await deps.db
    .from("mandates")
    .select(COLUMNS)
    .eq("user_id", userId)
    .eq("status", "active")
    .gt("expires_at", new Date().toISOString())
    .maybeSingle();
  if (error) throw new Error(`reading the active mandate failed (${error.code})`);
  return data ? toMandate(data) : null;
}

/** What is left of this month's limit under the active mandate, or null when there is none. */
export async function getMandateBudget(
  userId: string,
  deps: { db: SupabaseClient } = { db: db() },
): Promise<MandateBudget | null> {
  const mandate = await getActiveMandate(userId, deps);
  if (!mandate) return null;
  const spent = await spentThisMonth(deps.db, mandate.id);
  return {
    monthly_limit: mandate.monthly_limit,
    spent_this_month: spent,
    remaining: Math.max(0, mandate.monthly_limit - spent),
  };
}

/**
 * Signs a new mandate on the user's active card. Human-only.
 * Revokes the current one first (which also pauses its active orders).
 */
export async function createMandate(
  userId: string,
  input: CreateMandateInput,
  deps: { db: SupabaseClient } = { db: db() },
): Promise<Mandate> {
  const cardId = await getActiveCardId(userId, deps);
  if (!cardId) throw new WalletError("no_card");

  const { data: current, error: currentError } = await deps.db
    .from("mandates")
    .select("id")
    .eq("user_id", userId)
    .eq("status", "active");
  if (currentError) throw new Error(`reading the active mandate failed (${currentError.code})`);
  for (const row of z.array(z.object({ id: z.string() })).parse(current ?? [])) {
    await revokeMandate(userId, row.id, deps);
  }

  const { data, error } = await deps.db
    .from("mandates")
    .insert({
      user_id: userId,
      card_id: cardId,
      monthly_limit: input.monthly_limit,
      allowed_shops: input.allowed_shops,
      expires_at: new Date(input.expires_at).toISOString(),
      status: "active",
    })
    .select(COLUMNS)
    .single();
  if (error || !data) throw new Error(`creating the mandate failed (${error?.code ?? "no row"})`);
  return toMandate(data);
}

/** Revokes the user's mandate and pauses its active orders. Human-only. Revoking twice is a no-op. */
export async function revokeMandate(
  userId: string,
  mandateId: string,
  deps: { db: SupabaseClient } = { db: db() },
): Promise<Mandate> {
  const { data, error } = await deps.db
    .from("mandates")
    .update({ status: "revoked" })
    .eq("id", mandateId)
    .eq("user_id", userId)
    .select(COLUMNS)
    .maybeSingle();
  if (error) throw new Error(`revoking the mandate failed (${error.code})`);
  if (!data) throw new WalletError("not_found");

  const { error: pauseError } = await deps.db
    .from("standing_orders")
    .update({ status: "paused" })
    .eq("mandate_id", mandateId)
    .eq("user_id", userId)
    .eq("status", "active");
  if (pauseError) throw new Error(`pausing the mandate's orders failed (${pauseError.code})`);

  return toMandate(data);
}
