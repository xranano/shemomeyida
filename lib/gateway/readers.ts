import type { Mandate, Product, StandingOrder, Tetri } from "@/lib/contracts";

// What the gateway needs to read to make a decision. Each reader is its own small
// interface so a check (or a test) only depends on the data it really uses.

/** A catalog row as the shop stores it. `visible = false` means the listing is switched off. */
export type CatalogProduct = Product & { visible: boolean };

/** A standing order plus how many purchases it has already made. */
export type StandingOrderState = StandingOrder & { purchases_made: number };

export interface MandateReader {
  /** The user's active mandate, or null when there is none. */
  activeMandate(userId: string): Promise<Mandate | null>;
}

export interface ProductReader {
  product(productId: string): Promise<CatalogProduct | null>;
}

export interface StandingOrderReader {
  standingOrder(orderId: string): Promise<StandingOrderState | null>;
}

export interface SpendReader {
  /** Money already charged (or being charged) on this mandate this calendar month. */
  spentThisMonth(mandateId: string): Promise<Tetri>;
}

export type GatewayReaders = MandateReader & ProductReader & StandingOrderReader & SpendReader;
