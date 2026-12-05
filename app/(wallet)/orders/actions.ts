"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { WalletError } from "@/lib/wallet/errors";
import { transitionInput, transitionOrder, type OrderAction } from "@/lib/wallet/orders";
import { DEMO_USER_ID } from "./data";

export type Move = OrderAction;

/** Moves an order through U3's state machine as the human. Stale buttons land on ?error=stale. */
export async function orderAction(formData: FormData) {
  const parsed = transitionInput.safeParse({ id: formData.get("id"), action: formData.get("move") });
  if (!parsed.success) redirect("/orders?error=stale");

  let error: "stale" | "db" | null = null;
  try {
    // TODO(U3): use the signed-in user instead of the demo user.
    await transitionOrder(DEMO_USER_ID, parsed.data.id, parsed.data.action, "human");
  } catch (e) {
    error = e instanceof WalletError && (e.code === "bad_transition" || e.code === "not_found") ? "stale" : "db";
    if (error === "db") console.error("[orders] transition failed", e instanceof Error ? e.message : "unknown");
  }
  revalidatePath("/orders");
  revalidatePath("/");
  redirect(error ? `/orders?error=${error}` : "/orders");
}
