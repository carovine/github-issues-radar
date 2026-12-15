import { describe, it, expect } from "vitest";
import { generateToken, isWellFormedToken } from "../src/lib/tokens.js";

describe("generateToken", () => {
  it("produces 43 URL-safe characters (32 random bytes, base64url)", () => {
    expect(generateToken()).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it("never repeats (1000 tokens, all different)", () => {
    const tokens = new Set(Array.from({ length: 1000 }, generateToken));
    expect(tokens.size).toBe(1000);
  });

  it("generates tokens that pass its own format check", () => {
    expect(isWellFormedToken(generateToken())).toBe(true);
  });
});

describe("isWellFormedToken", () => {
  const good = "a".repeat(43);

  it("accepts exactly 43 base64url characters", () => {
    expect(isWellFormedToken(good)).toBe(true);
    expect(isWellFormedToken("A-_" + "b".repeat(40))).toBe(true);
  });

  it("rejects wrong lengths", () => {
    expect(isWellFormedToken("a".repeat(42))).toBe(false);
    expect(isWellFormedToken("a".repeat(44))).toBe(false);
    expect(isWellFormedToken("")).toBe(false);
  });

  it("rejects characters outside base64url, including SQL-looking input", () => {
    expect(isWellFormedToken("a".repeat(42) + "+")).toBe(false);
    expect(isWellFormedToken("a".repeat(42) + "=")).toBe(false);
    expect(isWellFormedToken("' OR 1=1 --" + "a".repeat(32))).toBe(false);
  });

  it("rejects non-strings (e.g. ?token=a&token=b gives an array)", () => {
    expect(isWellFormedToken([good, good])).toBe(false);
    expect(isWellFormedToken(undefined)).toBe(false);
    expect(isWellFormedToken(123)).toBe(false);
  });
});
