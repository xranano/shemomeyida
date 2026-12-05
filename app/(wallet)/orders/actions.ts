"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import type { StandingOrder } from "@/lib/contracts";
import { requirePageUser } from "@/lib/auth";

type Status = StandingOrder["status"];

// Each move names the only status it may start from, so a stale button cannot jump states.
const MOVES = {
  confirm: { from: "pending_confirmation", to: "active" },
  reject: { from: "pending_confirmation", to: "cancelled" },
  pause: { from: "active", to: "paused" },
  resume: { from: "paused", to: "active" },
  cancelActive: { from: "active", to: "cancelled" },
  cancelPaused: { from: "paused", to: "cancelled" },
} as const satisfies Record<string, { from: Status; to: Status }>;

export type Move = keyof typeof MOVES;

async function move(userId: string, id: string, name: Move) {
  const { from, to } = MOVES[name];
  const patch: Record<string, unknown> = { status: to };
  if (name === "confirm") patch.confirmed_at = new Date().toISOString();

  const { data, error } = await db()
    .from("standing_orders")
    .update(patch)
    .eq("id", id)
    .eq("user_id", userId) // only the signed-in user's own orders
    .eq("status", from)
    .select("id");

  revalidatePath("/orders");
  if (error) redirect("/orders?error=db");
  if (!data || data.length === 0) redirect("/orders?error=stale");
}

export async function orderAction(formData: FormData) {
  // A server action is a public POST endpoint: check sign-in here too, not only on the page.
  const { userId } = await requirePageUser();
  const id = String(formData.get("id") ?? "");
  const name = String(formData.get("move") ?? "") as Move;
  if (!id || !(name in MOVES)) redirect("/orders?error=stale");
  await move(userId, id, name);
  redirect("/orders");
}
