import { RateLimitError, type IssueStatus } from "../github/client.js";

// "Freshness check": issues can be claimed or closed between the moment we polled them
// and the moment we are about to email them. Before sending, we ask GitHub whether each
// issue is STILL open and unassigned, so people aren't sent things that are already taken.

export type Availability = "available" | "unavailable" | "unknown";

export interface IssueRef {
  id: string; // our database id
  repo: string; // "owner/name"
  url: string; // https://github.com/owner/name/issues/123
}

// The issue number is the last part of its URL. Only real issue URLs are accepted
// (a pull request URL, or anything unexpected, gives null).
export function parseIssueNumber(url: string): number | null {
  const match = /^https:\/\/github\.com\/[^/]+\/[^/]+\/issues\/(\d+)$/.exec(url);
  return match ? Number(match[1]) : null;
}

// null means GitHub says the issue is gone (deleted, transferred away, no longer visible).
export function classifyStatus(status: IssueStatus | null): "available" | "unavailable" {
  return status !== null && status.state === "open" && !status.assigned ? "available" : "unavailable";
}

type StatusSource = { getIssueStatus(repo: string, issueNumber: number): Promise<IssueStatus | null> };
type Log = { warn(message: string, meta?: unknown): void };

// Builds a checker for ONE notifier run. Three properties worth knowing:
//  1. It is cached per issue: many subscribers share the same issues, but each is looked up once.
//  2. It is BEST-EFFORT: if GitHub can't be asked (network error, quota gone), the answer is
//     "unknown" and the issue is still sent. A broken check must never stop notifications.
//  3. After running out of quota it stops asking altogether instead of failing on every issue.
export function createFreshnessChecker(source: StatusSource, log: Log = { warn() {} }) {
  const cache = new Map<string, Promise<Availability>>();
  let outOfQuota = false;

  async function lookup(issue: IssueRef): Promise<Availability> {
    const number = parseIssueNumber(issue.url);
    if (number === null || outOfQuota) return "unknown";
    try {
      return classifyStatus(await source.getIssueStatus(issue.repo, number));
    } catch (err) {
      if (err instanceof RateLimitError) {
        outOfQuota = true;
        log.warn("freshness check: out of GitHub quota, remaining issues will be sent unchecked");
      } else {
        log.warn(`freshness check failed for issue ${issue.id}`, err instanceof Error ? err.message : String(err));
      }
      return "unknown";
    }
  }

  return function check(issue: IssueRef): Promise<Availability> {
    let result = cache.get(issue.id);
    if (!result) {
      result = lookup(issue);
      cache.set(issue.id, result);
    }
    return result;
  };
}
