import type { MatchingIssue } from "./match.js";

export type DigestIssue = Pick<MatchingIssue, "repo" | "title" | "url" | "labels">;

// Issue titles and repo names are written by strangers on the internet. Inserted into
// HTML as-is, a title like <script>... or "><img onerror=...> would be injected into
// the email. Escaping turns the five special characters into harmless text.
export function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;") // must come first
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

// GitHub's issue links always start with this. Anything else is not put in an href.
export function safeIssueUrl(url: string): string {
  return url.startsWith("https://github.com/") ? url : "https://github.com";
}

export function digestEmail(input: { issues: DigestIssue[]; unsubscribeUrl: string; unsubscribeApiUrl: string }) {
  const { issues, unsubscribeUrl, unsubscribeApiUrl } = input;
  const count = issues.length;
  // The subject has no user-supplied text, only a number.
  const subject = `GitHub Issues Radar: ${count} new ${count === 1 ? "issue" : "issues"} for you`;

  const text = [
    "New open, unassigned issues matching your preferences:",
    "",
    ...issues.flatMap((i) => [`- ${i.title}`, `  ${i.repo}  ${safeIssueUrl(i.url)}`, ""]),
    "Issues can be claimed at any time, so open the ones you like soon.",
    "",
    `Unsubscribe: ${unsubscribeUrl}`,
  ].join("\n");

  const items = issues
    .map(
      (i) => `<li style="margin-bottom:14px;">
  <a href="${escapeHtml(safeIssueUrl(i.url))}" style="font-size:15px;color:#1f6feb;text-decoration:none;">${escapeHtml(i.title)}</a><br>
  <span style="font-size:12px;color:#656d76;">${escapeHtml(i.repo)} &middot; ${escapeHtml(i.labels.slice(0, 5).join(", "))}</span>
</li>`,
    )
    .join("\n");

  const html = `
<div style="font-family: Arial, sans-serif; max-width: 560px; margin: 0 auto; color: #1f2328;">
  <h2>${count} new ${count === 1 ? "issue" : "issues"} for you</h2>
  <p>Open and unassigned, matching your preferences. Issues can be claimed at any time, so open the ones you like soon.</p>
  <ul style="padding-left:18px;">
${items}
  </ul>
  <p style="font-size: 12px; color: #656d76;">You're receiving this because you subscribed to GitHub Issues Radar. <a href="${escapeHtml(unsubscribeUrl)}">Unsubscribe</a></p>
</div>`.trim();

  // One-click unsubscribe (RFC 8058): mail apps show their own "Unsubscribe" button and
  // POST to this URL. Gmail and Yahoo expect this from bulk senders.
  const headers = {
    "List-Unsubscribe": `<${unsubscribeApiUrl}>`,
    "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
  };
  return { subject, html, text, headers };
}
