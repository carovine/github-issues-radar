import { Router } from "express";
import { isWellFormedToken } from "../../lib/tokens.js";
import { unsubscribeByToken } from "../subscriptions.js";
import type { AppDeps } from "../deps.js";

// GET /api/unsubscribe?token=...  One click, no login, as the spec asks.
// Trade-off worth knowing: a GET that changes state can be triggered by an email
// scanner that pre-fetches links. Accepted for simplicity; the stricter alternative
// is a confirmation page that sends a POST.
export function unsubscribeRouter({ db }: AppDeps): Router {
  const router = Router();
  router.get("/", async (req, res) => {
    const token = req.query.token;
    const ok = isWellFormedToken(token) && (await unsubscribeByToken(db, token));
    res.redirect(`/unsubscribe?status=${ok ? "ok" : "invalid"}`);
  });
  return router;
}
