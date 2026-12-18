// A tiny logger. Its one non-obvious job: if a secret ever ends up inside a
// message (for example in an error string from a library), it is replaced
// before printing. Rule of thumb remains: never pass secrets to the logger.
//
// It reads the secrets straight from the environment when it logs, instead of
// importing config.ts: that way importing the logger never requires a full
// .env (tests and CI don't have one).
const SECRET_ENV_VARS = ["DATABASE_URL", "GITHUB_TOKEN", "RESEND_API_KEY"];

function redact(text: string): string {
  let out = text;
  for (const name of SECRET_ENV_VARS) {
    const secret = process.env[name];
    if (secret) out = out.split(secret).join("[redacted]");
  }
  return out;
}

function write(level: "INFO" | "WARN" | "ERROR", message: string, meta?: unknown) {
  const suffix = meta === undefined ? "" : " " + (typeof meta === "string" ? meta : JSON.stringify(meta));
  const line = `${new Date().toISOString()} ${level} ${message}${suffix}`;
  (level === "ERROR" ? console.error : console.log)(redact(line));
}

export const logger = {
  info: (message: string, meta?: unknown) => write("INFO", message, meta),
  warn: (message: string, meta?: unknown) => write("WARN", message, meta),
  error: (message: string, meta?: unknown) => write("ERROR", message, meta),
};
