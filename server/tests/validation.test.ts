import { describe, it, expect } from "vitest";
import { subscribeSchema } from "../src/api/validation.js";

const valid = { email: "dev@example.com", languages: ["python"], labels: ["bug"] };

describe("subscribeSchema", () => {
  it("normalizes the email: trims and lowercases", () => {
    const result = subscribeSchema.parse({ ...valid, email: "  Dev@Example.COM " });
    expect(result.email).toBe("dev@example.com");
  });

  it("rejects malformed emails", () => {
    for (const email of ["", "nope", "a@b", "@example.com", "a b@example.com", "a@@example.com"]) {
      expect(subscribeSchema.safeParse({ ...valid, email }).success, email).toBe(false);
    }
  });

  it("rejects an email longer than 254 characters", () => {
    const long = "a".repeat(250) + "@example.com";
    expect(subscribeSchema.safeParse({ ...valid, email: long }).success).toBe(false);
  });

  it("rejects languages and labels that are not on the whitelist", () => {
    expect(subscribeSchema.safeParse({ ...valid, languages: ["cobol"] }).success).toBe(false);
    expect(subscribeSchema.safeParse({ ...valid, labels: ['bug" is:closed'] }).success).toBe(false);
  });

  it("rejects empty selections", () => {
    expect(subscribeSchema.safeParse({ ...valid, languages: [] }).success).toBe(false);
    expect(subscribeSchema.safeParse({ ...valid, labels: [] }).success).toBe(false);
  });

  it("lowercases choices and removes duplicates", () => {
    const result = subscribeSchema.parse({
      ...valid,
      languages: ["Python", "python", "C++"],
      labels: ["Good First Issue", "good first issue"],
    });
    expect(result.languages).toEqual(["python", "c++"]);
    expect(result.labels).toEqual(["good first issue"]);
  });

  it("rejects values of the wrong type", () => {
    expect(subscribeSchema.safeParse({ ...valid, languages: "python" }).success).toBe(false);
    expect(subscribeSchema.safeParse({ ...valid, email: 42 }).success).toBe(false);
    expect(subscribeSchema.safeParse(null).success).toBe(false);
  });
});
