import { config } from "../config.js";
import { logger } from "../logger.js";
import { pool, closePool } from "../db/pool.js";
import { createResendSender } from "../email/resend.js";
import { createApp } from "./app.js";

if (!config.RESEND_API_KEY) {
  logger.error("RESEND_API_KEY is required to run the API");
  process.exit(1);
}

const app = createApp({
  db: pool,
  sendEmail: createResendSender(config.RESEND_API_KEY, config.EMAIL_FROM),
  baseUrl: config.BASE_URL,
  trustProxy: config.TRUST_PROXY,
});

const server = app.listen(config.PORT, () => logger.info(`API listening on port ${config.PORT}`));

// Hosting platforms send SIGTERM on redeploy: stop accepting requests, then close the DB pool.
for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.on(signal, () => {
    logger.info(`${signal} received, shutting down`);
    server.close(() => closePool().finally(() => process.exit(0)));
  });
}
