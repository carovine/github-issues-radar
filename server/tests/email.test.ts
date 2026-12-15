  import { describe, it, expect } from "vitest";
  import { buildConfirmUrl, buildUnsubscribeUrl, confirmationEmail } from "../src/email/templates.js";

describe("email links", () => {
  it("builds the confirm and unsubscribe URLs", () => {
    expect(buildConfirmUrl("https://radar.example.com", "tok")).toBe("https://radar.example.com/api/confirm?token=tok");
    expect(buildUnsubscribeUrl("https://radar.example.com", "tok")).toBe("https://radar.example.com/api/unsubscribe?token=tok");
  });

  it("tolerates a trailing slash in BASE_URL", () => {
    expect(buildConfirmUrl("https://radar.example.com/", "tok")).toBe("https://radar.example.com/api/confirm?token=tok");
  });

  it("percent-encodes the token", () => {
    expect(buildConfirmUrl("http://x", "a b&c")).toContain("token=a%20b%26c");
  });
});

describe("confirmationEmail", () => {
  it("contains both links in the html and the text versions", () => {
    const links = { confirmUrl: "https://x/api/confirm?token=c", unsubscribeUrl: "https://x/api/unsubscribe?token=u" };
    const mail = confirmationEmail(links);
    for (const body of [mail.html, mail.text]) {
      expect(body).toContain(links.confirmUrl);
      expect(body).toContain(links.unsubscribeUrl);
    }
  });
});
