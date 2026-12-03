/**
 * Shared environment helpers (no framework imports — safe for server,
 * browser, edge, and tests). Supabase URL normalization lives here so the
 * server and browser client factories share one definition of "configured".
 */

/** Trim and strip optional surrounding quotes from .env values (common mis-copy). */
export function normalizeEnvValue(value: string | undefined): string {
  if (!value) return '';
  let v = value.trim();
  if (
    (v.startsWith('"') && v.endsWith('"')) ||
    (v.startsWith("'") && v.endsWith("'"))
  ) {
    v = v.slice(1, -1).trim();
  }
  return v;
}

/**
 * True for empty values and for the `your-project` placeholder shipped in
 * `.env.example` — i.e. Supabase was never really configured. Treat these as
 * "no backend" so callers take their local fallbacks immediately instead of
 * issuing doomed network requests against a dead domain.
 */
export function isPlaceholderSupabaseUrl(url: string | null | undefined): boolean {
  if (!url) return true;
  const v = url.trim().toLowerCase().replace(/\/$/, '');
  if (!v) return true;
  return v.includes('your-project') || v.includes('example.com');
}

/**
 * Resolve the client-visible Supabase key (F7 — publishable/secret key
 * migration, pattern C8). Supabase is retiring the legacy `anon` JWT in
 * favor of publishable keys (`sb_publishable_…`), so the new name wins
 * when set; the legacy name remains the fallback until the production
 * window completes the swap. Returns `''` when neither is configured
 * (same "unconfigured" contract as `normalizeEnvValue`). Empty or
 * whitespace-only new-name values fall through to the legacy name.
 *
 * Safe in browser bundles: both names are `NEXT_PUBLIC_`, so Next.js
 * inlines whichever is set at build time.
 */
export function getSupabasePublishableKey(): string {
  return (
    normalizeEnvValue(process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) ||
    normalizeEnvValue(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
  );
}

/**
 * Resolve the server-only Supabase secret key (F7). The new
 * `SUPABASE_SECRET_KEY` (`sb_secret_…`) wins when set; the legacy
 * service-role names remain fallbacks, in the order the admin/config
 * getters have always used (`SUPABASE_SERVICE_ROLE_KEY`, then the
 * `SUPABASE_SERVICE_KEY` alias). Returns `''` when nothing is set.
 *
 * SERVER ONLY: non-public env names are never inlined into browser
 * bundles, so calling this from client code always yields `''` there —
 * which is the desired fail-closed behavior, not a configuration.
 */
export function getSupabaseSecretKey(): string {
  return (
    normalizeEnvValue(process.env.SUPABASE_SECRET_KEY) ||
    normalizeEnvValue(process.env.SUPABASE_SERVICE_ROLE_KEY) ||
    normalizeEnvValue(process.env.SUPABASE_SERVICE_KEY)
  );
}

/**
 * Normalize a Supabase URL env value: trim, strip quotes/trailing slash.
 * Returns `null` when unconfigured or a placeholder.
 */
export function normalizeSupabaseUrl(
  value: string | undefined | null,
): string | null {
  if (!value) return null;
  const v = normalizeEnvValue(value).replace(/\/$/, '');
  if (isPlaceholderSupabaseUrl(v)) return null;
  return v;
}
