import type pg from "pg";
import type { GitHubIssue } from "../github/client.js";
import type { FilterCombo, SubscriptionPrefs } from "./filters.js";

// Anything with a .query(sql, params) method: the pool in production, or a stand-in in tests.
export type Db = Pick<pg.Pool, "query">;

export interface FilterRow extends FilterCombo {
  id: string; // BIGSERIAL comes back from pg as a string
  lastChecked: Date | null;
}

// Preferences of everyone who should be getting emails: confirmed AND not unsubscribed.
export async function getActiveSubscriptionPrefs(db: Db): Promise<SubscriptionPrefs[]> {
  const result = await db.query<SubscriptionPrefs>(
    `SELECT languages, labels
       FROM subscriptions
      WHERE verified_at IS NOT NULL AND unsubscribed_at IS NULL`,
  );
  return result.rows;
}

// Make sure a `filters` row exists for every combo, then return those rows.
// Oldest-checked first (never-polled first): if a run has to stop early on a rate
// limit, the combos that waited longest go first next time, so none are starved.
export async function syncFilters(db: Db, combos: FilterCombo[]): Promise<FilterRow[]> {
  if (combos.length === 0) return [];
  const languages = combos.map((c) => c.language);
  const labels = combos.map((c) => c.label);

  // unnest() turns two parallel arrays into rows: one parameterized statement for any number of combos.
  await db.query(
    `INSERT INTO filters (language, label)
     SELECT * FROM unnest($1::text[], $2::text[])
     ON CONFLICT (language, label) DO NOTHING`,
    [languages, labels],
  );
  const result = await db.query<{ id: string; language: string; label: string; last_checked: Date | null }>(
    `SELECT f.id, f.language, f.label, f.last_checked
       FROM filters f
       JOIN unnest($1::text[], $2::text[]) AS wanted(language, label)
         ON f.language = wanted.language AND f.label = wanted.label
      ORDER BY f.last_checked ASC NULLS FIRST, f.id`,
    [languages, labels],
  );
  return result.rows.map((r) => ({ id: r.id, language: r.language, label: r.label, lastChecked: r.last_checked }));
}

// While we page through results, a brand-new issue can shift items between pages,
// so the same issue may appear twice in one batch. Postgres refuses to upsert the
// same row twice in a single statement, so we de-duplicate first.
export function dedupeByGithubId(issues: GitHubIssue[]): GitHubIssue[] {
  return [...new Map(issues.map((i) => [i.githubId, i])).values()];
}

const COLUMNS_PER_ROW = 7;
const BATCH_SIZE = 100;

// UPSERT = INSERT, and if the row already exists (same github_id) UPDATE it instead.
// This is what makes the poller IDEMPOTENT: running it twice never creates duplicates.
// All values travel as parameters ($1, $2, ...). Only the placeholder numbers are
// generated into the SQL text, never any data, so there is no injection risk.
export async function upsertIssues(db: Db, issues: GitHubIssue[], language: string): Promise<number> {
  const unique = dedupeByGithubId(issues);
  for (let start = 0; start < unique.length; start += BATCH_SIZE) {
    const batch = unique.slice(start, start + BATCH_SIZE);
    const params: unknown[] = [];
    const rows = batch.map((issue, row) => {
      const o = row * COLUMNS_PER_ROW;
      params.push(issue.githubId, issue.repo, issue.title, issue.url, language, issue.labels, issue.createdAt);
      return `($${o + 1}::bigint, $${o + 2}, $${o + 3}, $${o + 4}, $${o + 5}, $${o + 6}::text[], $${o + 7}::timestamptz)`;
    });
    await db.query(
      `INSERT INTO issues (github_id, repo, title, url, language, labels, created_at)
       VALUES ${rows.join(", ")}
       ON CONFLICT (github_id) DO UPDATE
         SET title = EXCLUDED.title, labels = EXCLUDED.labels`, // titles and labels can change after creation
      params,
    );
  }
  return unique.length;
}

export async function markChecked(db: Db, filterId: string, checkedAt: Date): Promise<void> {
  await db.query("UPDATE filters SET last_checked = $1 WHERE id = $2", [checkedAt, filterId]);
}
