// Links that go into emails. BASE_URL is the public address of the app.
function base(baseUrl: string): string {
  return baseUrl.replace(/\/+$/, ""); // tolerate a trailing slash in BASE_URL
}

export function buildConfirmUrl(baseUrl: string, token: string): string {
  return `${base(baseUrl)}/api/confirm?token=${encodeURIComponent(token)}`;
}

// The link people CLICK: a page of the web app that shows an "Unsubscribe" button.
// (Clicking only opens the page; the button sends the POST. See routes/unsubscribe.ts.)
export function buildUnsubscribeUrl(baseUrl: string, token: string): string {
  return `${base(baseUrl)}/unsubscribe?token=${encodeURIComponent(token)}`;
}

// The URL mail providers POST to for one-click unsubscribe (goes in the List-Unsubscribe header).
export function buildUnsubscribeApiUrl(baseUrl: string, token: string): string {
  return `${base(baseUrl)}/api/unsubscribe?token=${encodeURIComponent(token)}`;
}

// The confirmation email. It contains no user-supplied text (only two links we built),
// so there is nothing to HTML-escape here. (The digest in Phase 5 WILL contain issue
// titles written by strangers, and must escape them.)
// Per the spec every email carries an unsubscribe link; here it doubles as "this wasn't me".
export function confirmationEmail(links: { confirmUrl: string; unsubscribeUrl: string }) {
  const subject = "Confirm your GitHub Issues Radar subscription";
  const text = [
    "Thanks for signing up for GitHub Issues Radar.",
    "",
    "Confirm your email to start receiving new, open, unassigned GitHub issues that match your preferences:",
    links.confirmUrl,
    "",
    "If you didn't sign up, ignore this email or remove the subscription here:",
    links.unsubscribeUrl,
  ].join("\n");
  const html = `
<div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto; color: #1f2328;">
  <h2>Confirm your subscription</h2>
  <p>Thanks for signing up for GitHub Issues Radar. Confirm your email to start receiving new, open, unassigned GitHub issues that match your preferences.</p>
  <p><a href="${links.confirmUrl}" style="display:inline-block;padding:10px 16px;background:#1f6feb;color:#fff;text-decoration:none;border-radius:6px;">Confirm my email</a></p>
  <p style="font-size: 12px; color: #656d76;">If you didn't sign up, ignore this email or <a href="${links.unsubscribeUrl}">remove the subscription</a>.</p>
</div>`.trim();
  return { subject, html, text };
}
