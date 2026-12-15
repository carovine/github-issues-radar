import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { logger } from "../../logger.js";
import { generateToken } from "../../lib/tokens.js";
import { buildConfirmUrl, buildUnsubscribeUrl, confirmationEmail } from "../../email/templates.js";
import { subscribeSchema } from "../validation.js";
import { upsertSubscription } from "../subscriptions.js";
import type { AppDeps } from "../deps.js";

// The same answer whether the address is new, pending, or already subscribed, so the
// form can't be used to discover who is signed up (account enumeration).
const GENERIC_OK = { message: "Check your inbox to confirm your subscription." };

export function subscribeRouter({ db, sendEmail, baseUrl, subscribeLimit }: AppDeps): Router {
  const router = Router();

  // Each signup can trigger an email, so limit how often one IP may call this.
  // (Counters live in memory: fine for a single server instance.)
  const limiter = rateLimit({
    windowMs: subscribeLimit?.windowMs ?? 60 * 60 * 1000,
    limit: subscribeLimit?.limit ?? 10,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    message: { error: "Too many signup attempts. Please try again later." },
  });

  router.post("/", limiter, async (req, res) => {
    const parsed = subscribeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: "Invalid input",
        details: parsed.error.issues.map((i) => ({ field: i.path.join("."), message: i.message })),
      });
      return;
    }
    const { email, languages, labels } = parsed.data;

    const subscription = await upsertSubscription(db, {
      email,
      languages,
      labels,
      verificationToken: generateToken(),
      unsubscribeToken: generateToken(),
    });

    // null = already confirmed and active: nothing changed, nothing to send.
    if (subscription) {
      try {
        await sendEmail({
          to: email,
          ...confirmationEmail({
            confirmUrl: buildConfirmUrl(baseUrl, subscription.verificationToken),
            unsubscribeUrl: buildUnsubscribeUrl(baseUrl, subscription.unsubscribeToken),
          }),
        });
        logger.info(`confirmation email sent for subscription ${subscription.id}`);
      } catch (err) {
        // The row is saved but the user got no email. Tell them honestly; trying again
        // rotates the token and resends. (We log the id, never the address or the token.)
        logger.error(`confirmation email failed for subscription ${subscription.id}`, err instanceof Error ? err.message : String(err));
        res.status(502).json({ error: "We couldn't send the confirmation email. Please try again." });
        return;
      }
    }
    res.json(GENERIC_OK);
  });

  return router;
}
