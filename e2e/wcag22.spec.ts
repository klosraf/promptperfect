import { test, expect, type Locator } from '@playwright/test';

/**
 * WCAG 2.2 targeted checks (segment F10) — the automatable slice of
 * docs/audits/WCAG-22-DIRIGIDA-2026-12-03.md.
 *
 * Covered here, in a real browser against the production build:
 *  - SC 2.5.8 (Target Size, Minimum): bounding boxes of named controls
 *    that render without a session, including two controls fixed in F10
 *    (the login password-visibility toggle, 16px -> 24px, and the
 *    ProjectLinker local-scan toggle, 18px -> 24px). Controls that need
 *    an authenticated session with data (per-change Revert, version
 *    Restore) are NOT reachable here; the acta records their verdicts
 *    from computed CSS sizes instead — this spec does not pretend
 *    otherwise.
 *  - SC 2.4.11 (Focus Not Obscured, Minimum) on /app: the fixed h-14
 *    header sits above a dedicated scroll container (`main`, mt-14), so
 *    a focused element's box must start at or below the header's bottom
 *    edge (56px).
 *  - SC 2.4.11 on /s/[shareId]: the sticky share header (~65px from
 *    code) is covered by a global `scroll-padding-top: 5rem` (80px) on
 *    <html>. The share page itself needs database rows to render its
 *    header, so this spec verifies the mechanism (the computed value in
 *    the built CSS) and the acta carries the header measurement.
 *
 * The 0.5px tolerance absorbs sub-pixel rounding in boundingBox();
 * every asserted control is sized in whole pixels (24px minimums).
 */
const MIN_TARGET = 24;
const TOL = 0.5;

async function expectMinTarget(locator: Locator, label: string) {
  const box = await locator.boundingBox();
  expect(box, `${label}: expected a bounding box`).not.toBeNull();
  expect(box!.height, `${label}: height ${box!.height}px`).toBeGreaterThanOrEqual(
    MIN_TARGET - TOL,
  );
  expect(box!.width, `${label}: width ${box!.width}px`).toBeGreaterThanOrEqual(
    MIN_TARGET - TOL,
  );
}

test.beforeEach(async ({ page }) => {
  // Settle entrance animations before measuring (same as a11y.spec.ts).
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

test('2.5.8: theme toggle is at least 24x24 on the landing page', async ({
  page,
}) => {
  await page.goto('/');
  await expectMinTarget(
    page.getByRole('button', { name: /switch to (light|dark) mode/i }),
    'landing theme toggle',
  );
});

test('2.5.8: password visibility toggle is at least 24x24 on /login', async ({
  page,
}) => {
  await page.goto('/login');
  await expectMinTarget(
    page.getByRole('button', { name: /show password|hide password/i }),
    'login password toggle',
  );
});

test('2.5.8 + 2.4.11: guest workspace controls and focus under the fixed header', async ({
  page,
}) => {
  await page.goto('/app');

  await expectMinTarget(
    page.getByRole('button', { name: /switch to (light|dark) mode/i }),
    'workspace theme toggle',
  );
  await expectMinTarget(
    page.getByRole('button', { name: 'Optimize' }),
    'optimize button',
  );
  await expectMinTarget(
    page.getByRole('button', { name: /link project directory/i }),
    'project linker pick button',
  );
  // Fixed in F10 (was ~18px tall: 12px text with no minimum height).
  await expectMinTarget(
    page.getByRole('button', { name: /scan a local-disk path/i }),
    'project linker local-scan toggle',
  );

  // 2.4.11: the fixed header is h-14 (56px) and <main> is a separate
  // scroll container starting exactly below it, so a focused element
  // can never be scrolled underneath the header.
  const geometry = await page.evaluate(() => {
    const header = document.querySelector('header');
    const main = document.querySelector('main');
    return {
      headerBottom: header?.getBoundingClientRect().bottom ?? -1,
      mainTop: main?.getBoundingClientRect().top ?? -1,
    };
  });
  expect(geometry.headerBottom).toBeGreaterThan(0);
  expect(geometry.mainTop).toBeGreaterThanOrEqual(geometry.headerBottom - TOL);

  const promptBox = page.getByPlaceholder(/paste or type your prompt/i);
  await promptBox.focus();
  const box = await promptBox.boundingBox();
  expect(box, 'prompt textarea: expected a bounding box').not.toBeNull();
  expect(box!.y).toBeGreaterThanOrEqual(geometry.headerBottom - TOL);
});

test('2.4.11: document scroll padding covers the sticky share header', async ({
  page,
}) => {
  await page.goto('/');
  const scrollPaddingTop = await page.evaluate(
    () => getComputedStyle(document.documentElement).scrollPaddingTop,
  );
  // globals.css sets 5rem = 80px; the share page's sticky header
  // measures ~65px from its classes (py-4 + 32px content + border).
  expect(scrollPaddingTop).toBe('80px');
});
