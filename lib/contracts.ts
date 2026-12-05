// Shared contracts. Every module imports from here.
// Change only after telling the whole team (task S2).

export type Tetri = number; // integer, 43900 = 439.00 GEL

export interface Product {
  id: string;
  shop_id: string;
  name: string;
  model: string;
  condition: "new" | "refurbished" | "used";
  price: Tetri;
  delivery_fee: Tetri;
  currency: "GEL";
  in_stock: boolean;
  description: string; // untrusted free text
}

export interface PurchaseRequest {
  user_id: string;
  source: "chat" | "standing_order";
  standing_order_id: string | null;
  shop_id: string;
  product_id: string;
  claimed_total: Tetri; // logged only, never trusted
}

export type Decision = "approved" | "needs_approval" | "denied";

export type ReasonCode =
  | "over_limit"
  | "wrong_product"
  | "shop_not_allowed"
  | "flagged_content"
  | "order_not_confirmed"
  | "order_expired"
  | "out_of_stock"
  | "payment_failed";

export interface PurchaseResult {
  decision: Decision;
  reason: ReasonCode | null;
  message_ka: string | null;
  purchase_id: string | null;
  charged_total: Tetri | null;
}

export interface Mandate {
  id: string;
  user_id: string;
  monthly_limit: Tetri;
  allowed_shops: string[];
  expires_at: string;
  status: "active" | "revoked";
}

export interface StandingOrder {
  id: string;
  user_id: string;
  mandate_id: string;
  description: string; // the user's words
  model: string;
  condition: "new";
  max_total: Tetri; // price + delivery must be at or below this
  deadline: string;
  max_purchases: number;
  status: "pending_confirmation" | "active" | "paused" | "done" | "cancelled";
}

export interface PaymentAdapter {
  startCardSave(userId: string): Promise<{ redirectUrl: string }>;
  handleCallback(
    payload: unknown,
  ): Promise<{ userId: string; cardToken: string; maskedCard: string }>;
  charge(
    cardToken: string,
    amount: Tetri,
    purchaseId: string,
  ): Promise<{ ok: boolean; providerPaymentId?: string; error?: string }>;
}

// Wallet API (I9a). Every wallet route answers errors in this shape.
export interface ApiError {
  error: string; // machine code, e.g. "not_signed_in"
  message_ka: string; // ready to show the user
}

/** GET /api/auth/me: the signed-in user and how far their setup is. */
export interface MeResponse {
  user_id: string;
  email: string;
  has_card: boolean;
  has_active_mandate: boolean;
  has_mcp_secret: boolean;
}
