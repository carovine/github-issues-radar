import type { Db } from "../db/types.js";
import type { SendEmail } from "../email/resend.js";

// Everything the API needs from the outside world, passed in explicitly.
// Production passes the real pool and Resend; tests or scripts can pass fakes.
export interface AppDeps {
  db: Db;
  sendEmail: SendEmail;
  baseUrl: string; // public address of the app, used in email links
  trustProxy?: number;
  subscribeLimit?: { windowMs: number; limit: number }; // default: 10 signups per hour per IP
}
