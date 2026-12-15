import type { Db } from "../db/types.js";

export interface SubscriptionTokens {
  id: string;
  verificationToken: string;
  unsubscribeToken: string;
}

// ONE atomic statement covers every case for a signup:
//  - new email                       -> INSERT
//  - exists, not confirmed yet       -> UPDATE (new preferences, NEW verification token)
//  - exists, was unsubscribed        -> UPDATE (back to "unconfirmed": must confirm again)
//  - exists, confirmed and active    -> the WHERE below is false: nothing changes, no row returned
// Doing this in a single statement (instead of SELECT, then INSERT/UPDATE) means two
// simultaneous signups for the same email can't race each other.
// Returns the row when we should send a confirmation email, or null when we should not.
export async function upsertSubscription(
  db: Db,
  input: { email: string; languages: string[]; labels: string[]; verificationToken: string; unsubscribeToken: string },
): Promise<SubscriptionTokens | null> {
  const result = await db.query<{ id: string; verification_token: string; unsubscribe_token: string }>(
    `INSERT INTO subscriptions (email, languages, labels, verification_token, unsubscribe_token)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (email) DO UPDATE
       SET languages = EXCLUDED.languages,
           labels = EXCLUDED.labels,
           verification_token = EXCLUDED.verification_token,
           verified_at = NULL,
           unsubscribed_at = NULL
       WHERE subscriptions.verified_at IS NULL OR subscriptions.unsubscribed_at IS NOT NULL
     RETURNING id, verification_token, unsubscribe_token`,
    [input.email, input.languages, input.labels, input.verificationToken, input.unsubscribeToken],
  );
  const row = result.rows[0];
  return row ? { id: row.id, verificationToken: row.verification_token, unsubscribeToken: row.unsubscribe_token } : null;
}

// Idempotent: clicking the confirm link twice is fine (COALESCE keeps the first timestamp).
// An unsubscribed row can't be confirmed through an old link.
// Returns true if the token matched a subscription.
export async function confirmSubscription(db: Db, token: string): Promise<boolean> {
  const result = await db.query(
    `UPDATE subscriptions
        SET verified_at = COALESCE(verified_at, now())
      WHERE verification_token = $1 AND unsubscribed_at IS NULL
      RETURNING id`,
    [token],
  );
  return (result.rowCount ?? 0) > 0;
}

// Also idempotent. Returns true if the token matched a subscription.
export async function unsubscribeByToken(db: Db, token: string): Promise<boolean> {
  const result = await db.query(
    `UPDATE subscriptions
        SET unsubscribed_at = COALESCE(unsubscribed_at, now())
      WHERE unsubscribe_token = $1
      RETURNING id`,
    [token],
  );
  return (result.rowCount ?? 0) > 0;
}
