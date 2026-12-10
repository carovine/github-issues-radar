// Pure helpers for the poller (no database, no network, no clock), so they are easy to test.

export interface FilterCombo {
  language: string;
  label: string;
}

export interface SubscriptionPrefs {
  languages: string[];
  labels: string[];
}

// How far back we look the very first time a combo is polled, and the longest
// gap we ever look back across. Matches the notifier's 2-day window: issues older
// than that would never be emailed anyway, so fetching them is wasted requests.
export const LOOKBACK_MS = 2 * 24 * 60 * 60 * 1000;

// GitHub's search index lags behind reality: an issue created at 10:00 can take
// a few minutes to become searchable. If we asked for "created after the moment
// we last ran" we could skip such an issue forever. So we always re-ask for a
// small overlap. Re-fetching a known issue is harmless because writes are upserts.
export const OVERLAP_MS = 10 * 60 * 1000;

// FAN-OUT: turn many subscriptions into the smallest set of GitHub searches.
// Each subscription wants every (language x label) pair it selected. Different
// users overlap heavily, so we de-duplicate: one search per unique pair,
// no matter how many users want it.
export function computeFilterCombos(subscriptions: SubscriptionPrefs[]): FilterCombo[] {
  const unique = new Map<string, FilterCombo>();
  for (const sub of subscriptions) {
    for (const language of sub.languages) {
      for (const label of sub.labels) {
        unique.set(`${language}\u0000${label}`, { language, label });
      }
    }
  }
  // Sorted so the output is deterministic (stable logs, stable tests).
  return [...unique.values()].sort((a, b) => a.language.localeCompare(b.language) || a.label.localeCompare(b.label));
}

// INCREMENTAL: the "created after" value for one combo's next search.
export function computeSince(lastChecked: Date | null, now: Date): Date {
  const floor = now.getTime() - LOOKBACK_MS;
  if (lastChecked === null) return new Date(floor); // never polled: look back a limited window
  // Go back a little past the bookmark (overlap), but never further than the floor,
  // so a combo nobody watched for weeks doesn't trigger a huge catch-up.
  return new Date(Math.max(lastChecked.getTime() - OVERLAP_MS, floor));
}
