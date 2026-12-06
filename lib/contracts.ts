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
  request_id?: string; // I2: idempotency key; the same key from the same user never charges twice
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
  | "payment_failed"
  | "mandate_inactive" // I1: no mandate, or it is revoked or expired
  | "rate_limited"; // I8: too many purchase requests from this user in the last minute

export interface PurchaseResult {
  decision: Decision;
  reason: ReasonCode | null;
  message_ka: string | null;
  message_en: string | null; // I1: same message in English, so the agent never invents one
  purchase_id: string | null;
  charged_total: Tetri | null;
}

// One line in the wallet's live feed (GET /api/wallet/activity, U4).
export interface ActivityEvent {
  id: string; // purchase id, or the approval id for approved_by_user
  kind:
    | "purchase"
    | "denied"
    | "approval_needed"
    | "approved_by_user"
    | "rejected_by_user"
    | "payment_failed";
  at: string; // ISO: the purchase's updated_at, or the approval's decided_at
  source: "chat" | "standing_order";
  standing_order_id: string | null;
  product_id: string;
  product_name: string;
  shop_id: string;
  total: Tetri | null; // charged_total, or else the catalog's price + delivery_fee now
  reason: ReasonCode | null;
  message_ka: string | null;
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
  error: string; // machine code, e.g. "unauthorized"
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
