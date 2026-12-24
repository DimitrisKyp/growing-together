import "server-only";
import { sendEmail } from "./email";
import { sendPush } from "./push";
import type { PushMessage } from "./push-rules";

export type Recipient = { userId: string; email: string; channel: "push" | "email" };
export type Message = { push: PushMessage; email: { subject: string; text: string } };

// Without a device that takes notifications, it becomes an email.
export async function notify({ userId, email, channel }: Recipient, message: Message) {
  if (channel === "push" && (await sendPush({ userId }, message.push)) > 0) return;
  await sendEmail({ to: email, ...message.email });
}
