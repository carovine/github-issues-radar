import { describe, it, expect } from "vitest";
import { digestEmail, escapeHtml, safeIssueUrl } from "../src/notifier/digest.js";

const links = { unsubscribeUrl: "https://x/unsubscribe?token=u", unsubscribeApiUrl: "https://x/api/unsubscribe?token=u" };
const issue = (over = {}) => ({
  repo: "octo/repo",
  title: "Fix the thing",
  url: "https://github.com/octo/repo/issues/1",
  labels: ["bug", "good first issue"],
  ...over,
});

describe("escapeHtml", () => {
  it("escapes the five special characters, ampersand first", () => {
    expect(escapeHtml(`<a href="x">Tom & 'Jerry'</a>`)).toBe("&lt;a href=&quot;x&quot;&gt;Tom &amp; &#39;Jerry&#39;&lt;/a&gt;");
  });
});

describe("safeIssueUrl", () => {
  it("keeps github.com issue links and replaces anything else", () => {
    expect(safeIssueUrl("https://github.com/a/b/issues/1")).toBe("https://github.com/a/b/issues/1");
    expect(safeIssueUrl("javascript:alert(1)")).toBe("https://github.com");
    expect(safeIssueUrl("https://evil.example/phish")).toBe("https://github.com");
  });
});

describe("digestEmail", () => {
  it("neutralizes HTML in titles, repo names and labels written by strangers", () => {
    const mail = digestEmail({
      ...links,
      issues: [issue({ title: `<script>alert(1)</script>`, repo: `a"><img src=x onerror=alert(1)>/b`, labels: [`<b>x</b>`] })],
    });
    expect(mail.html).not.toContain("<script>");
    expect(mail.html).not.toContain("<img");
    expect(mail.html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
  });

  it("uses a subject with only a count, singular and plural", () => {
    expect(digestEmail({ ...links, issues: [issue()] }).subject).toBe("GitHub Issues Radar: 1 new issue for you");
    expect(digestEmail({ ...links, issues: [issue(), issue()] }).subject).toBe("GitHub Issues Radar: 2 new issues for you");
  });

  it("lists every issue in the text version, with its link", () => {
    const mail = digestEmail({ ...links, issues: [issue({ title: "First" }), issue({ title: "Second", url: "https://github.com/o/r/issues/2" })] });
    expect(mail.text).toContain("- First");
    expect(mail.text).toContain("- Second");
    expect(mail.text).toContain("https://github.com/o/r/issues/2");
  });

  it("has an unsubscribe link in both versions and the one-click headers", () => {
    const mail = digestEmail({ ...links, issues: [issue()] });
    expect(mail.html).toContain(links.unsubscribeUrl);
    expect(mail.text).toContain(links.unsubscribeUrl);
    expect(mail.headers["List-Unsubscribe"]).toBe(`<${links.unsubscribeApiUrl}>`);
    expect(mail.headers["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
  });
});
