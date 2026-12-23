import "server-only";
import { env } from "./env";

export type Email = { to: string; subject: string; text: string };

// Plain text only: no HTML means nothing a user typed (a name, say) can turn into a fake button or link.
export async function sendEmail(email: Email): Promise<void> {
  if (env.EMAIL_TRANSPORT === "console") {
    console.info(`\n----- Email to ${email.to}: ${email.subject}\n${email.text}\n-----\n`);
    return;
  }

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: env.EMAIL_FROM, to: [email.to], subject: email.subject, text: email.text }),
    signal: AbortSignal.timeout(10_000),
  });
  // The error leaves out the address and the text: both are personal data, and errors end up in logs.
  if (!response.ok) throw new Error(`Resend did not accept the email (HTTP ${response.status})`);
}
