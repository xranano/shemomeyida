"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { gelToTetri } from "@/lib/money";
import { createMandate, createMandateInput } from "@/lib/wallet/mandates";
import { WalletError } from "@/lib/wallet/errors";
import { getPaymentAdapter } from "@/lib/payments/adapter";
import { requirePageUser } from "@/lib/auth";

/** Starts the provider's card-save flow and sends the browser there. */
export async function startCardSaveAction(): Promise<void> {
  // A server action is a public POST endpoint: check sign-in here too, not only on the page.
  const { userId } = await requirePageUser();
  let redirectUrl: string;
  try {
    ({ redirectUrl } = await getPaymentAdapter().startCardSave(userId));
  } catch (error) {
    console.error("[setup] card save start failed", error instanceof Error ? error.message : "unknown");
    redirect("/setup?card=start_failed");
  }
  redirect(redirectUrl);
}

/** Signs a new mandate from the setup form. Human-only: this runs from the wallet page, never from the agent. */
export async function signMandateAction(formData: FormData): Promise<void> {
  const { userId } = await requirePageUser();
  const limitGel = Number(String(formData.get("limit") ?? "").replace(/[\s,]/g, ""));
  const expiry = String(formData.get("expiry") ?? "");
  const shops = formData.getAll("shops").map(String).filter(Boolean);
  const agreed = formData.get("agree") === "on";

  if (!agreed) redirect("/setup?mandate=agree");
  if (!Number.isFinite(limitGel) || limitGel <= 0) redirect("/setup?mandate=limit");
  if (shops.length === 0) redirect("/setup?mandate=shops");
  // The date input gives YYYY-MM-DD; the mandate runs to the end of that day in Tbilisi.
  const expiresAt = /^\d{4}-\d{2}-\d{2}$/.test(expiry) ? `${expiry}T23:59:59+04:00` : "";

  const parsed = createMandateInput.safeParse({
    monthly_limit: gelToTetri(limitGel),
    allowed_shops: shops,
    expires_at: expiresAt,
  });
  if (!parsed.success) redirect("/setup?mandate=expiry");

  let outcome = "signed";
  try {
    await createMandate(userId, parsed.data);
  } catch (error) {
    outcome = error instanceof WalletError && error.code === "no_card" ? "no_card" : "failed";
    console.error("[setup] mandate sign failed", error instanceof Error ? error.message : "unknown");
  }
  revalidatePath("/setup");
  revalidatePath("/");
  redirect(`/setup?mandate=${outcome}`);
}
