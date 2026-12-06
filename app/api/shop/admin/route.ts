import { NextResponse } from "next/server";
import { z } from "zod";
import { isAdmin } from "@/lib/shop/admin-auth";
import { listAllProducts, listOrders, resetCatalog, updateProduct } from "@/lib/shop/catalog";
import { hideAllTraps, listTraps } from "@/lib/shop/traps";
import { tick } from "@/lib/watcher";
import { resetMemoryOrders } from "@/lib/watcher/orders";

export const dynamic = "force-dynamic";

const tetri = z.number().int().min(0).max(100_000_000);

const AdminAction = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("update"),
    product_id: z.string().min(1),
    price: tetri.optional(),
    delivery_fee: tetri.optional(),
    in_stock: z.boolean().optional(),
    visible: z.boolean().optional(),
  }),
  z.object({ action: z.literal("reset") }),
  z.object({ action: z.literal("hide_traps") }),
]);

async function runWatcher() {
  try {
    return await tick();
  } catch (error) {
    return { error: error instanceof Error ? error.message : "watcher failed" };
  }
}

// Nino (N3, N7): the price editor's data. Requires the admin cookie.
//   GET  -> { products (including hidden), orders, traps (with the gateway's last answer) }
//   POST { action: "update", product_id, price?, delivery_fee?, in_stock?, visible? }
//        -> { product, watcher }   every change runs the watcher tick
//   POST { action: "reset" } -> { ok }   restores the demo catalog and demo order, clears orders
//   POST { action: "hide_traps" } -> { ok }   hides every trap listing (N7)
export async function GET() {
  if (!(await isAdmin())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const [products, orders, traps] = await Promise.all([listAllProducts(), listOrders(), listTraps().catch(() => [])]);
  return NextResponse.json({ products, orders, traps });
}

export async function POST(request: Request) {
  if (!(await isAdmin())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const parsed = AdminAction.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid request" }, { status: 400 });

  if (parsed.data.action === "reset") {
    await resetCatalog();
    resetMemoryOrders(); // only affects the in-memory demo order, not the database
    return NextResponse.json({ ok: true });
  }

  if (parsed.data.action === "hide_traps") {
    await hideAllTraps();
    return NextResponse.json({ ok: true });
  }

  const { action, product_id, ...changes } = parsed.data;
  void action;
  const product = await updateProduct(product_id, changes);
  if (!product) return NextResponse.json({ error: "product not found" }, { status: 404 });

  return NextResponse.json({ product, watcher: await runWatcher() });
}
