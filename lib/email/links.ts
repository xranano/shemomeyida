// Nino (N6): sign and verify single-use, expiring action links.
export type LinkAction = "confirm_order" | "approve_purchase" | "reject_purchase";

export interface LinkPayload {
  action: LinkAction;
  target_id: string;
  expires_at: number; // unix seconds
}
