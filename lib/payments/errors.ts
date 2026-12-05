// Errors a PaymentAdapter's handleCallback() may throw, for any provider.
//   bad_signature: the callback is not from the provider. Save nothing.
//   bad_payload:   fields are missing or malformed. Save nothing.
//   not_approved:  a genuine callback for a card save that did not succeed.
export type CallbackErrorCode = "bad_signature" | "bad_payload" | "not_approved";

export class CallbackError extends Error {
  constructor(readonly code: CallbackErrorCode) {
    super(`payment callback rejected: ${code}`);
    this.name = "CallbackError";
  }
}

// Codes a PaymentAdapter's charge() returns in `error` when `ok` is false, for any provider.
//   card_declined:        the card or its bank refused the charge.
//   card_token_invalid:   the saved token is unknown, expired or deactivated. The user saves the card again.
//   provider_timeout:     no answer within the timeout. Never retried with a new id.
//   provider_unreachable: the request did not reach the provider.
// A provider may also return other short, token-free strings; chargeOnce() treats them as a generic failure.
export type ChargeErrorCode = "card_declined" | "card_token_invalid" | "provider_timeout" | "provider_unreachable";
