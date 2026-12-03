import { describe, it, expect, beforeEach, afterEach } from "vitest";
import {
  getSupabasePublishableKey,
  getSupabaseSecretKey,
} from "./env";

// F7: dual-key resolution for the Supabase publishable/secret migration.
// Values are deliberately NOT key-shaped; only precedence is under test.
const PUBLISHABLE = "publishable-test-value";
const ANON = "anon-test-value";
const SECRET = "secret-test-value";
const SERVICE_ROLE = "role-test-value";
const SERVICE_ALIAS = "alias-test-value";

const KEYS = [
  "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  "SUPABASE_SECRET_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
  "SUPABASE_SERVICE_KEY",
];

describe("Supabase key resolution (F7)", () => {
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

  describe("getSupabasePublishableKey", () => {
    it("prefers the publishable key over the legacy anon key", () => {
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = PUBLISHABLE;
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = ANON;
      expect(getSupabasePublishableKey()).toBe(PUBLISHABLE);
    });

    it("falls back to the legacy anon key when no publishable key is set", () => {
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = ANON;
      expect(getSupabasePublishableKey()).toBe(ANON);
    });

    it("falls through when the publishable key is empty or whitespace", () => {
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "   ";
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = ANON;
      expect(getSupabasePublishableKey()).toBe(ANON);
    });

    it("returns '' when neither name is set", () => {
      expect(getSupabasePublishableKey()).toBe("");
    });

    it("normalizes surrounding quotes and whitespace (normalizeEnvValue)", () => {
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY =
        '  "' + PUBLISHABLE + '"  ';
      expect(getSupabasePublishableKey()).toBe(PUBLISHABLE);
    });
  });

  describe("getSupabaseSecretKey", () => {
    it("prefers the secret key over both legacy service-role names", () => {
      process.env.SUPABASE_SECRET_KEY = SECRET;
      process.env.SUPABASE_SERVICE_ROLE_KEY = SERVICE_ROLE;
      process.env.SUPABASE_SERVICE_KEY = SERVICE_ALIAS;
      expect(getSupabaseSecretKey()).toBe(SECRET);
    });

    it("falls back to SUPABASE_SERVICE_ROLE_KEY, then the SERVICE_KEY alias", () => {
      process.env.SUPABASE_SERVICE_ROLE_KEY = SERVICE_ROLE;
      process.env.SUPABASE_SERVICE_KEY = SERVICE_ALIAS;
      expect(getSupabaseSecretKey()).toBe(SERVICE_ROLE);

      delete process.env.SUPABASE_SERVICE_ROLE_KEY;
      expect(getSupabaseSecretKey()).toBe(SERVICE_ALIAS);
    });

    it("falls through when the secret key is empty", () => {
      process.env.SUPABASE_SECRET_KEY = "";
      process.env.SUPABASE_SERVICE_ROLE_KEY = SERVICE_ROLE;
      expect(getSupabaseSecretKey()).toBe(SERVICE_ROLE);
    });

    it("returns '' when no secret name is set", () => {
      expect(getSupabaseSecretKey()).toBe("");
    });
  });
});
