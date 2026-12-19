import type { DbPool } from "../db/types.js";
import type { SendEmail } from "../email/resend.js";
import { buildUnsubscribeApiUrl, buildUnsubscribeUrl } from "../email/templates.js";
import { logger } from "../logger.js";
import { LOOKBACK_MS } from "../poller/filters.js";
import { digestEmail } from "./digest.js";
import type { Availability, IssueRef } from "./freshness.js";
import { claimIssues, findUnsentMatches, getActiveSubscribers, type ActiveSubscriber } from "./match.js";

// Only issues from the last 2 days are worth emailing (same window the poller looks back over).
const MAX_ISSUE_AGE_MS = LOOKBACK_MS;

export interface NotifierDeps {
  db: DbPool;
  sendEmail: SendEmail;
  baseUrl: string;
  now?: () => Date;
  // Optional "is this issue still open and unassigned?" check (see freshness.ts).
  // Without it, every match is sent as found.
  checkFreshness?: (issue: IssueRef) => Promise<Availability>;
}

export interface NotifySummary {
  subscribers: number;
  emailsSent: number;
  issuesSent: number;
  issuesDropped: number; // found closed or assigned at the last moment, so left out of the email
  failed: number;
}

export async function runNotifier(deps: NotifierDeps): Promise<NotifySummary> {
  const now = deps.now ?? (() => new Date());
  const summary: NotifySummary = { subscribers: 0, emailsSent: 0, issuesSent: 0, issuesDropped: 0, failed: 0 };
  const subscribers = await getActiveSubscribers(deps.db);
  summary.subscribers = subscribers.length;
  const createdAfter = new Date(now().getTime() - MAX_ISSUE_AGE_MS);

  // One subscriber at a time. A failure for one is logged and never stops the others.
  for (const sub of subscribers) {
    try {
      const { sent, dropped } = await notifyOne(deps, sub, createdAfter);
      summary.issuesDropped += dropped;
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

// FIND, CHECK, then CLAIM-SEND-COMMIT.
//   1. find this subscriber's unsent matching issues
//   2. freshness check: drop the ones that are no longer open and unassigned. This makes
//      network calls, so it happens BEFORE the transaction: a transaction must stay short.
//   3. inside one transaction: claim the issues (insert into sent_notifications), send ONE email,
//      and COMMIT only if the email was accepted. Otherwise ROLLBACK un-claims everything.
// We claim the dropped issues too. They are "handled" (no longer worth sending); if they stayed
// unclaimed they would be found again on every run and crowd the newest-20 window forever.
//
// What each failure means:
//   - the email provider rejects the send     -> rollback, nothing recorded, retried next run (no loss)
//   - we crash AFTER the send, BEFORE commit  -> rollback, so the next run re-sends: a duplicate email.
//     We accept that tiny window on purpose: for a notification, a rare duplicate is better than a lost one.
//   - two runs overlap                        -> the second blocks on the unique key until the first
//     finishes, then finds the rows taken and sends nothing.
async function notifyOne(
  { db, sendEmail, baseUrl, checkFreshness }: NotifierDeps,
  sub: ActiveSubscriber,
  createdAfter: Date,
): Promise<{ sent: number; dropped: number }> {
  const candidates = await findUnsentMatches(db, sub, createdAfter);
  if (candidates.length === 0) return { sent: 0, dropped: 0 };

  const unavailable = new Set<string>();
  if (checkFreshness) {
    for (const issue of candidates) {
      if ((await checkFreshness(issue)) === "unavailable") unavailable.add(issue.id);
    }
  }

  const client = await db.connect();
  try {
    await client.query("BEGIN");

    const claimed = await claimIssues(client, sub.id, candidates.map((c) => c.id));
    const toSend = candidates.filter((c) => claimed.has(c.id) && !unavailable.has(c.id));
    const dropped = candidates.filter((c) => claimed.has(c.id) && unavailable.has(c.id)).length;

    if (toSend.length > 0) {
      await sendEmail({
        to: sub.email,
        ...digestEmail({
          issues: toSend,
          unsubscribeUrl: buildUnsubscribeUrl(baseUrl, sub.unsubscribeToken),
          unsubscribeApiUrl: buildUnsubscribeApiUrl(baseUrl, sub.unsubscribeToken),
        }),
      });
    }

    await client.query("COMMIT");
    return { sent: toSend.length, dropped };
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {}); // if even this fails, the connection is gone anyway
    throw err;
  } finally {
    client.release();
  }
}
