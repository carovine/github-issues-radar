import type { Db } from "../db/types.js";

export const DIGEST_CAP = 20; // most issues in a single email

export interface ActiveSubscriber {
  id: string;
  email: string;
  languages: string[];
  labels: string[];
  unsubscribeToken: string;
}

export interface MatchingIssue {
  id: string;
  repo: string;
  title: string;
  url: string;
  language: string;
  labels: string[];
}

// Everyone who should get emails: confirmed AND not unsubscribed.
export async function getActiveSubscribers(db: Db): Promise<ActiveSubscriber[]> {
  const result = await db.query<{ id: string; email: string; languages: string[]; labels: string[]; unsubscribe_token: string }>(
    `SELECT id, email, languages, labels, unsubscribe_token
       FROM subscriptions
      WHERE verified_at IS NOT NULL AND unsubscribed_at IS NULL
      ORDER BY id`,
  );
  return result.rows.map((r) => ({
    id: r.id,
    email: r.email,
    languages: r.languages,
    labels: r.labels,
    unsubscribeToken: r.unsubscribe_token,
  }));
}

// The matching rule, in SQL:
//   language: the issue's language is one the subscriber chose            (OR within languages)
//   labels:   the issue has AT LEAST ONE label the subscriber chose       (&& = array overlap)
//   and both must hold                                                    (AND between the two)
//   recency:  created after `createdAfter`
//   dedupe:   NOT EXISTS ... sent_notifications = not already emailed to THIS subscriber
// Newest first, capped, so one email never becomes a wall of text.
export async function findUnsentMatches(
  db: Db,
  sub: ActiveSubscriber,
  createdAfter: Date,
  limit = DIGEST_CAP,
): Promise<MatchingIssue[]> {
  const result = await db.query<MatchingIssue>(
    `SELECT i.id, i.repo, i.title, i.url, i.language, i.labels
       FROM issues i
      WHERE i.language = ANY($2::text[])
        AND i.labels && $3::text[]
        AND i.created_at > $4
        AND NOT EXISTS (
              SELECT 1 FROM sent_notifications s
               WHERE s.subscription_id = $1 AND s.issue_id = i.id)
      ORDER BY i.created_at DESC, i.id DESC
      LIMIT $5`,
    [sub.id, sub.languages, sub.labels, createdAfter, limit],
  );
  return result.rows;
}

// CLAIM issues for a subscriber by inserting into sent_notifications.
// The primary key (subscription_id, issue_id) is what guarantees "never twice":
//  - a row already there (or being inserted right now by a concurrent run) is skipped
//    by ON CONFLICT DO NOTHING, so it does not come back in RETURNING;
//  - we only email the issues we actually claimed.
export async function claimIssues(db: Db, subscriptionId: string, issueIds: string[]): Promise<Set<string>> {
  const result = await db.query<{ issue_id: string }>(
    `INSERT INTO sent_notifications (subscription_id, issue_id)
     SELECT $1::bigint, unnest($2::bigint[])
     ON CONFLICT DO NOTHING
     RETURNING issue_id`,
    [subscriptionId, issueIds],
  );
  return new Set(result.rows.map((r) => r.issue_id));
}
