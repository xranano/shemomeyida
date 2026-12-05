"use server";

import { redirect } from "next/navigation";
import { getPaymentAdapter } from "@/lib/payments/adapter";
import { DEMO_USER_ID } from "../orders/data";

/** Starts the provider's card-save flow and sends the browser there. */
export async function startCardSaveAction(): Promise<void> {
  let redirectUrl: string;
  try {
    // TODO(U3): use the signed-in user instead of the demo user.
    ({ redirectUrl } = await getPaymentAdapter().startCardSave(DEMO_USER_ID));
  } catch (error) {
    console.error("[setup] card save start failed", error instanceof Error ? error.message : "unknown");
    redirect("/setup?card=start_failed");
  }
  redirect(redirectUrl);
}
