import { z } from "zod";
import { ALLOWED_LABELS, ALLOWED_LANGUAGES } from "../lib/constants.js";

// Validate AND normalize in one step: after parsing, the data is exactly what we store.

// trim + lowercase first, then check the shape. 254 is the maximum length of an email address.
const email = z.string().trim().toLowerCase().max(254).pipe(z.email());

// A non-empty list where every item must be on our whitelist; duplicates are removed.
// The whitelist means nothing the user types can ever reach a GitHub search query.
function oneOrMoreOf<T extends readonly [string, ...string[]]>(allowed: T) {
  return z
    .array(z.string().trim().toLowerCase().pipe(z.enum(allowed)))
    .min(1, "choose at least one")
    .max(allowed.length)
    .transform((items) => [...new Set(items)]);
}

export const subscribeSchema = z.object({
  email,
  languages: oneOrMoreOf(ALLOWED_LANGUAGES),
  labels: oneOrMoreOf(ALLOWED_LABELS),
});

export type SubscribeInput = z.infer<typeof subscribeSchema>;
