import express, { type ErrorRequestHandler } from "express";
import { logger } from "../logger.js";
import type { AppDeps } from "./deps.js";
import { subscribeRouter } from "./routes/subscribe.js";
import { confirmRouter } from "./routes/confirm.js";
import { unsubscribeRouter } from "./routes/unsubscribe.js";

export function createApp(deps: AppDeps) {
  const app = express();
  app.set("trust proxy", deps.trustProxy ?? 0);
  app.disable("x-powered-by");
  app.use(express.json({ limit: "10kb" })); // a signup is tiny; refuse big bodies

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true });
  });
  app.use("/api/subscribe", subscribeRouter(deps));
  app.use("/api/confirm", confirmRouter(deps));
  app.use("/api/unsubscribe", unsubscribeRouter(deps));
  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "Not found" });
  });

  // Last resort. Express 5 sends errors thrown or rejected inside async handlers here.
  // Client mistakes (bad JSON, body too large) keep their 4xx status; everything else
  // is a generic 500 so internals never leak to the caller.
  const onError: ErrorRequestHandler = (err, _req, res, _next) => {
    const status = typeof err?.status === "number" && err.status >= 400 && err.status < 500 ? err.status : 500;
    if (status === 500) logger.error("request failed", err instanceof Error ? err.message : String(err));
    res.status(status).json({ error: status === 500 ? "Internal server error" : "Bad request" });
  };
  app.use(onError);

  return app;
}
