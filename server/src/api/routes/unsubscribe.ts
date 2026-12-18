import { Router } from "express";
import { isWellFormedToken } from "../../lib/tokens.js";
import { unsubscribeByToken } from "../subscriptions.js";
import type { AppDeps } from "../deps.js";

// POST /api/unsubscribe?token=...
// It is a POST on purpose: a GET that changes state can be triggered by email security
// scanners that pre-fetch every link, silently unsubscribing people. Scanners don't POST.
//  - From the web page: the user opens /unsubscribe?token=..., clicks a button, the page POSTs here.
//  - From the mail client's own "Unsubscribe" button (RFC 8058 one-click): the mail provider POSTs
//    to the URL in our List-Unsubscribe header. The token is in the query string so both work.
// Idempotent: unsubscribing twice is fine.
export function unsubscribeRouter({ db }: AppDeps): Router {
  const router = Router();
  router.post("/", async (req, res) => {
    const token = req.query.token;
    const ok = isWellFormedToken(token) && (await unsubscribeByToken(db, token));
    if (!ok) {
      // Same answer for malformed and unknown tokens: nothing to learn from probing.
      res.status(404).json({ error: "This unsubscribe link is not valid." });
      return;
    }
    res.json({ message: "You have been unsubscribed." });
  });
  return router;
}
