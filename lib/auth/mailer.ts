import { sendEmail } from "@/lib/email/send";
import { accountConfirmation, passwordReset, type EmailMessage } from "@/lib/email/templates";
import { AuthUnavailableError, type AuthMailer } from "./ports";

/** AuthMailer on Nino's Gmail sender (lib/email). A failed send becomes "try again later" on the form. */
export function gmailAuthMailer(): AuthMailer {
  async function send(email: string, message: EmailMessage) {
    const result = await sendEmail(email, message);
    if (!result.ok) throw new AuthUnavailableError("auth email could not be sent");
  }
  return {
    sendSignupConfirmation: (email, link) => send(email, accountConfirmation({ confirm_url: link })),
    sendPasswordReset: (email, link) => send(email, passwordReset({ reset_url: link })),
  };
}
