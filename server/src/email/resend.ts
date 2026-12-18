import { Resend } from "resend";

export interface EmailMessage {
  to: string;
  subject: string;
  html: string;
  text: string; // plain-text alternative: better deliverability, and some people prefer it
  headers?: Record<string, string>; // e.g. List-Unsubscribe
}

// The rest of the app only knows this function type, never Resend itself.
// That keeps Resend replaceable and lets tests pass a fake.
export type SendEmail = (message: EmailMessage) => Promise<void>;

export function createResendSender(apiKey: string, from: string): SendEmail {
  const resend = new Resend(apiKey);
  return async (message) => {
    // Resend's SDK returns { data, error } instead of throwing; we turn an error into a throw
    // so callers handle failure in one way.
    const { error } = await resend.emails.send({
      from,
      to: message.to,
      subject: message.subject,
      html: message.html,
      text: message.text,
      headers: message.headers,
    });
    if (error) throw new Error(`Resend error (${error.name}): ${error.message}`);
  };
}
