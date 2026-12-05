"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requirePageUser } from "@/lib/auth";
import { WalletError } from "@/lib/wallet/errors";
import { transitionInput, transitionOrder, type OrderAction } from "@/lib/wallet/orders";

export type Move = OrderAction;

/** Moves the signed-in user's order through U3's state machine as the human. Stale buttons land on ?error=stale. */
export async function orderAction(formData: FormData) {
  // A server action is a public POST endpoint: check sign-in here too, not only on the page.
  const { userId } = await requirePageUser();
  const parsed = transitionInput.safeParse({ id: formData.get("id"), action: formData.get("move") });
  if (!parsed.success) redirect("/orders?error=stale");

  let error: "stale" | "db" | null = null;
  try {
    await transitionOrder(userId, parsed.data.id, parsed.data.action, "human");
  } catch (e) {
    error = e instanceof WalletError && (e.code === "bad_transition" || e.code === "not_found") ? "stale" : "db";
    if (error === "db") console.error("[orders] transition failed", e instanceof Error ? e.message : "unknown");
  }
  revalidatePath("/orders");
  revalidatePath("/");
  redirect(error ? `/orders?error=${error}` : "/orders");
}
