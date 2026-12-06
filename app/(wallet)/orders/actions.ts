"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { WalletError } from "@/lib/wallet/errors";
import { transitionInput, transitionOrder, type OrderAction } from "@/lib/wallet/orders";
import { requirePageUser } from "@/lib/auth";

export type Move = OrderAction;

/** Moves an order through U3's state machine as the human. Stale buttons land on ?error=stale. */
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
  // The phone confirm screen (/orders/<id>) stays on its own page and shows the result there.
  if (formData.get("from") === "detail") {
    revalidatePath(`/orders/${parsed.data.id}`);
    redirect(`/orders/${parsed.data.id}${error ? `?error=${error}` : ""}`);
  }
  redirect(error ? `/orders?error=${error}` : "/orders");
}
