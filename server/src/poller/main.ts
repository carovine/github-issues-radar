import { config } from "../config.js";
import { logger } from "../logger.js";
import { pool, closePool } from "../db/pool.js";
import { createGitHubClient } from "../github/client.js";
import { runPoll } from "./index.js";

// Entry point for `npm run poll` (and later the GitHub Actions workflow).
async function main() {
  if (!config.GITHUB_TOKEN) {
    logger.error("GITHUB_TOKEN is required to run the poller");
    process.exitCode = 1;
    return;
  }
  const client = createGitHubClient({ token: config.GITHUB_TOKEN, logger });
  const summary = await runPoll({ db: pool, client });
  logger.info("poll finished", summary);
}

// Per-combo problems are handled inside runPoll. Reaching .catch means something
// fundamental broke (database unreachable, bad config), so exit non-zero and the workflow shows red.
main()
  .catch((err) => {
    logger.error("poll crashed", err instanceof Error ? `${err.name}: ${err.message}` : String(err));
    process.exitCode = 1;
  })
  .finally(closePool);
