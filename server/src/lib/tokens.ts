import { randomBytes } from "node:crypto";

// A token is the only "password" a confirm/unsubscribe link has, so it must be
// impossible to guess. randomBytes uses the operating system's cryptographically
// secure generator (Math.random is NOT safe for this). 32 bytes = 256 bits of
// randomness; base64url makes it safe to put in a URL, and it is always 43 characters.
export function generateToken(): string {
  return randomBytes(32).toString("base64url");
}

const TOKEN_FORMAT = /^[A-Za-z0-9_-]{43}$/;

// Cheap shape check BEFORE touching the database: anything that is not exactly
// what generateToken() produces (wrong length, odd characters, an array from
// ?token=a&token=b, undefined...) can't be a real token.
export function isWellFormedToken(value: unknown): value is string {
  return typeof value === "string" && TOKEN_FORMAT.test(value);
}
