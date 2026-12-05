"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import type { StandingOrder } from "@/lib/contracts";
import { DEMO_USER_ID } from "./data";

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

async function move(id: string, name: Move) {
  const { from, to } = MOVES[name];
  const patch: Record<string, unknown> = { status: to };
  if (name === "confirm") patch.confirmed_at = new Date().toISOString();

  const { data, error } = await db()
    .from("standing_orders")
    .update(patch)
    .eq("id", id)
    .eq("user_id", DEMO_USER_ID) // TODO(U3): signed-in user
    .eq("status", from)
    .select("id");

  revalidatePath("/orders");
  if (error) redirect("/orders?error=db");
  if (!data || data.length === 0) redirect("/orders?error=stale");
}

export async function orderAction(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const name = String(formData.get("move") ?? "") as Move;
  if (!id || !(name in MOVES)) redirect("/orders?error=stale");
  await move(id, name);
  redirect("/orders");
}
