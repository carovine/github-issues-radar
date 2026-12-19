import { config } from "../config.js";
import { logger } from "../logger.js";
import { pool, closePool } from "../db/pool.js";
import { createResendSender } from "../email/resend.js";
import { createGitHubClient } from "../github/client.js";
import { createFreshnessChecker } from "./freshness.js";
import { runNotifier } from "./index.js";

// Entry point for `npm run notify` (runs right after the poller in the scheduled workflow).
async function main() {
  if (!config.RESEND_API_KEY) {
    logger.error("RESEND_API_KEY is required to send digests");
    process.exitCode = 1;
    return;
  }

  // The freshness check needs GitHub. Without a token it is skipped (unauthenticated
  // GitHub allows only 60 requests/hour), and digests are sent exactly as before.
  let checkFreshness;
  if (config.GITHUB_TOKEN) {
    // The client logs every response at info level; with one request per issue that is far
    // too chatty here, so only its warnings are passed through.
    const github = createGitHubClient({ token: config.GITHUB_TOKEN, logger: { info() {}, warn: logger.warn } });
    checkFreshness = createFreshnessChecker(github, logger);
  } else {
    logger.warn("GITHUB_TOKEN not set: skipping the 'still open and unassigned?' check");
  }

  const summary = await runNotifier({
    db: pool,
    sendEmail: createResendSender(config.RESEND_API_KEY, config.EMAIL_FROM),
    baseUrl: config.BASE_URL,
    checkFreshness,
  });
  logger.info("notify finished", summary);
}

// Per-subscriber failures are handled inside runNotifier; reaching .catch means something
// fundamental broke (database unreachable), so exit non-zero and the workflow shows red.
main()
  .catch((err) => {
    logger.error("notify crashed", err instanceof Error ? `${err.name}: ${err.message}` : String(err));
    process.exitCode = 1;
  })
  .finally(closePool);
