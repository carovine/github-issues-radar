import { RateLimitError, type createGitHubClient } from "../github/client.js";
import { logger } from "../logger.js";
import { computeFilterCombos, computeSince } from "./filters.js";
import { getActiveSubscriptionPrefs, markChecked, syncFilters, upsertIssues, type Db } from "./upsert.js";

const MAX_PAGES = 3; // 300 newest issues per combo per run

export interface PollSummary {
  combos: number;
  succeeded: number;
  failed: number;
  issuesUpserted: number;
  stoppedEarly: boolean; // true if a rate limit made us stop before finishing every combo
}

// `deps` are passed in (not imported) so this can run against a fake GitHub client in tests.
export interface PollDeps {
  db: Db;
  client: Pick<ReturnType<typeof createGitHubClient>, "searchIssues">;
  now?: () => Date;
}

export async function runPoll({ db, client, now = () => new Date() }: PollDeps): Promise<PollSummary> {
  const summary: PollSummary = { combos: 0, succeeded: 0, failed: 0, issuesUpserted: 0, stoppedEarly: false };

  // 1. FAN-OUT: unique (language, label) pairs across all active subscriptions.
  const subscriptions = await getActiveSubscriptionPrefs(db);
  const combos = computeFilterCombos(subscriptions);
  const filters = await syncFilters(db, combos);
  summary.combos = filters.length;
  logger.info(`poll start: ${subscriptions.length} active subscriptions -> ${filters.length} unique filters`);

  // 2. One search per unique filter, one at a time (no concurrency: friendlier to rate limits).
  for (const filter of filters) {
    const label = `${filter.language} / ${filter.label}`;
    // Bookmark = when we STARTED this search, not when it finished. Anything created
    // while we were running is then picked up by the next run, never skipped.
    const startedAt = now();
    const since = computeSince(filter.lastChecked, startedAt);

    try {
      const result = await client.searchIssues(
        { language: filter.language, label: filter.label, createdAfter: since },
        MAX_PAGES,
      );
      const count = await upsertIssues(db, result.issues, filter.language);
      // Only after the issues are safely stored do we move the bookmark. If we crash
      // before this line, the next run simply re-fetches: safe, because upserts are idempotent.
      await markChecked(db, filter.id, startedAt);

      summary.succeeded++;
      summary.issuesUpserted += count;
      logger.info(`${label}: ${count} issues stored (${result.totalCount} matches total since ${since.toISOString()})`);
    } catch (err) {
      if (err instanceof RateLimitError) {
        // The quota is gone and the wait is too long. Stop cleanly; unchecked combos go first next run.
        logger.warn(`${label}: ${err.message}. Stopping early.`);
        summary.stoppedEarly = true;
        break;
      }
      // Any other failure affects only this combo: log it, leave its bookmark alone, carry on.
      summary.failed++;
      logger.error(`${label}: failed`, err instanceof Error ? `${err.name}: ${err.message}` : String(err));
    }
  }
  return summary;
}
