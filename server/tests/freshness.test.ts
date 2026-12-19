import { describe, it, expect, vi } from "vitest";
import { RateLimitError } from "../src/github/client.js";
import { classifyStatus, createFreshnessChecker, parseIssueNumber } from "../src/notifier/freshness.js";

const issue = (id: string, n = Number(id)) => ({ id, repo: "octo/repo", url: `https://github.com/octo/repo/issues/${n}` });

describe("parseIssueNumber", () => {
  it("extracts the number from an issue URL", () => {
    expect(parseIssueNumber("https://github.com/octo/repo/issues/123")).toBe(123);
  });

  it("rejects pull requests, other hosts and malformed URLs", () => {
    expect(parseIssueNumber("https://github.com/octo/repo/pull/123")).toBeNull();
    expect(parseIssueNumber("https://evil.example/octo/repo/issues/123")).toBeNull();
    expect(parseIssueNumber("https://github.com/octo/repo/issues/abc")).toBeNull();
    expect(parseIssueNumber("https://github.com/octo/repo/issues/123/extra")).toBeNull();
    expect(parseIssueNumber("")).toBeNull();
  });
});

describe("classifyStatus", () => {
  it("is available only when open AND unassigned", () => {
    expect(classifyStatus({ state: "open", assigned: false })).toBe("available");
    expect(classifyStatus({ state: "open", assigned: true })).toBe("unavailable");
    expect(classifyStatus({ state: "closed", assigned: false })).toBe("unavailable");
    expect(classifyStatus(null)).toBe("unavailable"); // issue no longer exists
  });
});

describe("createFreshnessChecker", () => {
  it("looks each issue up only once, however many subscribers ask", async () => {
    const getIssueStatus = vi.fn(async () => ({ state: "open" as const, assigned: false }));
    const check = createFreshnessChecker({ getIssueStatus });

    expect(await check(issue("1"))).toBe("available");
    expect(await check(issue("1"))).toBe("available");
    expect(await Promise.all([check(issue("1")), check(issue("1"))])).toEqual(["available", "available"]);
    expect(getIssueStatus).toHaveBeenCalledTimes(1);
  });

  it("reports unavailable for closed, assigned or vanished issues", async () => {
    const statuses = { 1: { state: "closed" as const, assigned: false }, 2: { state: "open" as const, assigned: true }, 3: null };
    const check = createFreshnessChecker({ getIssueStatus: async (_repo, n) => statuses[n as 1 | 2 | 3] });
    expect(await check(issue("1"))).toBe("unavailable");
    expect(await check(issue("2"))).toBe("unavailable");
    expect(await check(issue("3"))).toBe("unavailable");
  });

  it("answers 'unknown' (so the issue is still sent) when GitHub cannot be asked", async () => {
    const warn = vi.fn();
    const check = createFreshnessChecker({ getIssueStatus: async () => { throw new Error("network down"); } }, { warn });
    expect(await check(issue("1"))).toBe("unknown");
    expect(warn).toHaveBeenCalled();
  });

  it("stops asking GitHub after the quota runs out", async () => {
    const getIssueStatus = vi.fn(async () => { throw new RateLimitError("quota gone", new Date()); });
    const check = createFreshnessChecker({ getIssueStatus });

    expect(await check(issue("1"))).toBe("unknown");
    expect(await check(issue("2"))).toBe("unknown");
    expect(await check(issue("3"))).toBe("unknown");
    expect(getIssueStatus).toHaveBeenCalledTimes(1); // not once per issue
  });

  it("does not call GitHub at all for a URL it can't parse", async () => {
    const getIssueStatus = vi.fn();
    const check = createFreshnessChecker({ getIssueStatus });
    expect(await check({ id: "1", repo: "octo/repo", url: "https://example.com/x" })).toBe("unknown");
    expect(getIssueStatus).not.toHaveBeenCalled();
  });
});
