import { Router } from "express";
import { isWellFormedToken } from "../../lib/tokens.js";
import { confirmSubscription } from "../subscriptions.js";
import type { AppDeps } from "../deps.js";

// GET /api/confirm?token=...  (the link inside the confirmation email)
// It does the work, then REDIRECTS to a result page of the web app. Redirecting also
// removes the token from the address bar and browser history.
export function confirmRouter({ db }: AppDeps): Router {
  const router = Router();
  router.get("/", async (req, res) => {
    const token = req.query.token;
    const ok = isWellFormedToken(token) && (await confirmSubscription(db, token));
    res.redirect(`/confirm?status=${ok ? "ok" : "invalid"}`);
  });
  return router;
}
