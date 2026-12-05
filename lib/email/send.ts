import nodemailer from "nodemailer";

// Nino (N5): Gmail + app password.
export async function sendEmail(to: string, subject: string, html: string) {
  const transport = nodemailer.createTransport({
    service: "gmail",
    auth: { user: process.env.GMAIL_USER, pass: process.env.GMAIL_APP_PASSWORD },
  });
  await transport.sendMail({ from: process.env.GMAIL_USER, to, subject, html });
}
