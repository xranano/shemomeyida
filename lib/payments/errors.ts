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
