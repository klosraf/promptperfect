import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { getAnonKey } from "./supabaseRequestIdentity";

// F7: getAnonKey keeps its name and null contract for callers, but the
// resolved value now follows the shared publishable-first precedence.
const KEYS = [
  "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
];

describe("getAnonKey (F7 precedence)", () => {
  let saved: Record<string, string | undefined>;

  beforeEach(() => {
    saved = {};
    for (const k of KEYS) {
      saved[k] = process.env[k];
      delete process.env[k];
    }
  });

  afterEach(() => {
    for (const k of KEYS) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  });

  it("prefers the publishable key over the legacy anon key", () => {
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "publishable-test-value";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-test-value";
    expect(getAnonKey()).toBe("publishable-test-value");
  });

  it("falls back to the legacy anon key", () => {
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-test-value";
    expect(getAnonKey()).toBe("anon-test-value");
  });

  it("returns null when neither name is set", () => {
    expect(getAnonKey()).toBeNull();
  });
});
