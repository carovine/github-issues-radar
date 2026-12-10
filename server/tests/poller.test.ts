import { describe, it, expect } from "vitest";
import { computeFilterCombos, computeSince, LOOKBACK_MS, OVERLAP_MS } from "../src/poller/filters.js";
import { dedupeByGithubId } from "../src/poller/upsert.js";

describe("computeFilterCombos (fan-out)", () => {
  it("collapses overlapping subscriptions into unique combos", () => {
    const combos = computeFilterCombos([
      { languages: ["python", "go"], labels: ["bug"] }, //          python/bug, go/bug
      { languages: ["python"], labels: ["bug", "easy"] }, //        python/bug (dup), python/easy
    ]);
    expect(combos).toEqual([
      { language: "go", label: "bug" },
      { language: "python", label: "bug" },
      { language: "python", label: "easy" },
    ]); // 3 searches, not the 4 a per-user approach would make
  });

  it("builds the full cross product for one subscription", () => {
    expect(computeFilterCombos([{ languages: ["rust", "go"], labels: ["bug", "help wanted"] }])).toHaveLength(4);
  });

  it("returns nothing when there are no subscriptions", () => {
    expect(computeFilterCombos([])).toEqual([]);
  });

  it("returns the same order regardless of input order", () => {
    const a = computeFilterCombos([{ languages: ["go", "rust"], labels: ["bug"] }]);
    const b = computeFilterCombos([{ languages: ["rust", "go"], labels: ["bug"] }]);
    expect(a).toEqual(b);
  });
});

describe("computeSince (incremental polling)", () => {
  const now = new Date("2026-11-21T12:00:00Z");

  it("looks back a limited window the first time", () => {
    expect(computeSince(null, now).getTime()).toBe(now.getTime() - LOOKBACK_MS);
  });

  it("goes back a little before last_checked to cover search-index lag", () => {
    const last = new Date("2026-11-21T11:00:00Z");
    expect(computeSince(last, now).getTime()).toBe(last.getTime() - OVERLAP_MS);
  });

  it("never looks back further than the window, even if last_checked is ancient", () => {
    const ancient = new Date("2026-10-01T00:00:00Z");
    expect(computeSince(ancient, now).getTime()).toBe(now.getTime() - LOOKBACK_MS);
  });
});

describe("dedupeByGithubId", () => {
  const issue = (githubId: number, title: string) => ({
    githubId, repo: "o/r", title, url: "u", labels: [], createdAt: "2026-11-21T00:00:00Z",
  });

  it("keeps one entry per github id (pagination can repeat an issue)", () => {
    const result = dedupeByGithubId([issue(1, "a"), issue(2, "b"), issue(1, "a again")]);
    expect(result.map((i) => i.githubId)).toEqual([1, 2]);
  });
});
