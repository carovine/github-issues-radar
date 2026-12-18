import { config } from "../config.js";
import { logger } from "../logger.js";
import { pool, closePool } from "../db/pool.js";
import { createResendSender } from "../email/resend.js";
import { runNotifier } from "./index.js";

// Entry point for `npm run notify` (runs right after the poller in the scheduled workflow).
async function main() {
  if (!config.RESEND_API_KEY) {
    logger.error("RESEND_API_KEY is required to send digests");
    process.exitCode = 1;
    return;
  }
  const summary = await runNotifier({
    db: pool,
    sendEmail: createResendSender(config.RESEND_API_KEY, config.EMAIL_FROM),
    baseUrl: config.BASE_URL,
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
