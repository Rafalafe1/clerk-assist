// WCAG 2.1 AA checks that need a real browser: contrast (1.4.3, 1.4.11), reflow at 320px (1.4.10),
// text resize (1.4.4), and a keyboard-only walk (2.1.1, 2.4.7). Synthetic seed data only.
import { createRequire } from "node:module";
import { expect, test, type Page } from "@playwright/test";

const axePath = createRequire(import.meta.url).resolve("axe-core/axe.min.js");
const VIEWS = ["#home", "#queue", "#upload", "#filing-CC-01", "#accessibility"];

async function axe(page: Page): Promise<string[]> {
  await page.addScriptTag({ path: axePath });
  return page.evaluate(async () => {
    const w = window as unknown as { axe: { run: (c: unknown, o: unknown) => Promise<{ violations: { id: string; impact: string; nodes: { target: string[] }[] }[] }> } };
    const r = await w.axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] } });
    return r.violations.map((v) => `${v.id} (${v.impact}) x${v.nodes.length}: ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}`);
  });
}

async function open(page: Page, hash: string) {
  await page.goto(`/${hash}`);
  await page.locator("main h1").first().waitFor();
  await page.waitForLoadState("networkidle");
}

for (const scheme of ["light", "dark"] as const) {
  test.describe(`${scheme} mode`, () => {
    test.use({ colorScheme: scheme });
    for (const v of VIEWS)
      test(`axe with contrast: ${v}`, async ({ page }) => {
        await open(page, v);
        if (v.startsWith("#filing")) await page.getByRole("tab", { name: /filing text/i }).click();
        expect(await axe(page)).toEqual([]);
      });
  });
}

test("reflows at 320 px wide with no sideways page scroll (1.4.10)", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  for (const v of VIEWS) {
    await open(page, v);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(over, v).toBeLessThanOrEqual(1);
  }
});

test("largest text size keeps every view usable (1.4.4)", async ({ page }) => {
  await open(page, "#home");
  await page.getByText("Display", { exact: true }).click();
  await page.getByRole("button", { name: "Extra large text" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-text-size", "xlarge");
  for (const v of VIEWS) {
    await open(page, v);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(over, v).toBeLessThanOrEqual(1);
  }
});

test("keyboard only: skip link, visible focus, decide on a filing", async ({ page }) => {
  await open(page, "#queue");
  // Start from the top of the document, as a keyboard user arriving on the page would.
  await page.bringToFront();
  await page.evaluate(() => {
    const a = document.createElement("a");
    a.href = "#";
    a.id = "e2e-start";
    document.body.prepend(a);
    a.focus();
    a.remove();
  });
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: /skip to main content/i })).toBeFocused();
  await page.keyboard.press("Enter");
  // Tab until the first filing link, checking every stop has a visible focus indicator (2.4.7).
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press("Tab");
    const info = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement;
      const cs = getComputedStyle(el);
      return { href: el.getAttribute("href") ?? "", outline: cs.outlineStyle !== "none" && parseFloat(cs.outlineWidth) >= 2 };
    });
    expect(info.outline).toBe(true);
    if (info.href.startsWith("#filing-")) break;
  }
  await page.keyboard.press("Enter");
  await expect(page.locator("main h1")).toBeFocused();
  const notes = page.getByRole("tab", { name: /notes/i });
  await notes.focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("tab", { name: /filing text/i })).toHaveAttribute("aria-selected", "true");
});
