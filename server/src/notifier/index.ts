import type { DbPool } from "../db/types.js";
import type { SendEmail } from "../email/resend.js";
import { buildUnsubscribeApiUrl, buildUnsubscribeUrl } from "../email/templates.js";
import { logger } from "../logger.js";
import { LOOKBACK_MS } from "../poller/filters.js";
import { digestEmail } from "./digest.js";
import { claimIssues, findUnsentMatches, getActiveSubscribers, type ActiveSubscriber } from "./match.js";

// Only issues from the last 2 days are worth emailing (same window the poller looks back over).
const MAX_ISSUE_AGE_MS = LOOKBACK_MS;

export interface NotifierDeps {
  db: DbPool;
  sendEmail: SendEmail;
  baseUrl: string;
  now?: () => Date;
}

export interface NotifySummary {
  subscribers: number;
  emailsSent: number;
  issuesSent: number;
  failed: number;
}

export async function runNotifier({ db, sendEmail, baseUrl, now = () => new Date() }: NotifierDeps): Promise<NotifySummary> {
  const summary: NotifySummary = { subscribers: 0, emailsSent: 0, issuesSent: 0, failed: 0 };
  const subscribers = await getActiveSubscribers(db);
  summary.subscribers = subscribers.length;
  const createdAfter = new Date(now().getTime() - MAX_ISSUE_AGE_MS);

  // One subscriber at a time. A failure for one is logged and never stops the others.
  for (const sub of subscribers) {
    try {
      const sent = await notifyOne(db, sendEmail, baseUrl, sub, createdAfter);
      if (sent > 0) {
        summary.emailsSent++;
        summary.issuesSent += sent;
        logger.info(`digest sent to subscription ${sub.id}: ${sent} issues`); // id only, never the address
      }
    } catch (err) {
      summary.failed++;
      logger.error(`digest for subscription ${sub.id} failed`, err instanceof Error ? err.message : String(err));
    }
  }
  return summary;
}

// CLAIM, SEND, COMMIT: all inside one database transaction.
//   1. find this subscriber's unsent matching issues
//   2. claim them (insert into sent_notifications)
//   3. send ONE email
//   4. COMMIT only if the email was accepted; otherwise ROLLBACK, which un-claims
//      everything, so the next run simply tries again.
// What each failure means:
//   - the email provider rejects the send     -> rollback, nothing recorded, retried next run (no loss)
//   - we crash AFTER the send, BEFORE commit  -> rollback, so the next run re-sends: a duplicate email.
//     We accept that tiny window on purpose: for a notification, a rare duplicate is better than a lost one.
//   - two runs overlap                        -> the second blocks on the unique key until the first
//     finishes, then finds the rows taken and sends nothing.
async function notifyOne(
  db: DbPool,
  sendEmail: SendEmail,
  baseUrl: string,
  sub: ActiveSubscriber,
  createdAfter: Date,
): Promise<number> {
  const client = await db.connect();
  try {
    await client.query("BEGIN");

    const candidates = await findUnsentMatches(client, sub, createdAfter);
    const claimed = await claimIssues(client, sub.id, candidates.map((c) => c.id));
    const toSend = candidates.filter((c) => claimed.has(c.id));
    if (toSend.length === 0) {
      await client.query("ROLLBACK");
      return 0;
    }

    // (A "is this issue still unassigned?" freshness check would slot in right here.)
    await sendEmail({
      to: sub.email,
      ...digestEmail({
        issues: toSend,
        unsubscribeUrl: buildUnsubscribeUrl(baseUrl, sub.unsubscribeToken),
        unsubscribeApiUrl: buildUnsubscribeApiUrl(baseUrl, sub.unsubscribeToken),
      }),
    });

    await client.query("COMMIT");
    return toSend.length;
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {}); // if even this fails, the connection is gone anyway
    throw err;
  } finally {
    client.release();
  }
}
