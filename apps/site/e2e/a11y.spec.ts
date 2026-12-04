/** Accessibility: axe checks key pages against WCAG 2.2 A and AA, in light and dark. Safe against production too:
 * BASE_URL=https://internetadventurer.com pnpm e2e a11y. A failure names the rule, the element and how to fix it. */
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const PAGES = ["/", "/community", "/privacy-policy", "/terms-of-use", "/built-with", "/open", "/open/governance", "/platform",
  "/platform/documentation", "/legal", "/data", "/authentication/login", "/authentication/signup"];

for (const dark of [false, true]) for (const path of PAGES) {
  test(`${path} meets WCAG 2.2 AA${dark ? " (dark)" : ""} @smoke`, async ({ page }) => {
    // judge the settled page: with reduced motion, nothing is caught halfway through fading in as it scrolls into view
    // and the theme comes from the device, as it does for a visitor who hasn't pinned one
    await page.emulateMedia({ reducedMotion: "reduce", colorScheme: dark ? "dark" : "light" });
    await page.goto(path);
    await page.getByRole("main").first().waitFor();
    await page.waitForLoadState("networkidle");
    const { violations } = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .exclude(".maplibregl-canvas")   // a map's pixels; the map's text alternative is checked instead
      .analyze();
    const report = violations.map((v) => `${v.id} (${v.impact}): ${v.help}\n  ${v.nodes.slice(0, 3).map((n) => `${n.target.join(" ")}: ${n.any[0]?.message ?? n.all[0]?.message ?? ""}`).join("\n  ")}`);
    expect(report, report.join("\n")).toEqual([]);
  });
}

test("the skip link moves focus to the page's content @smoke", async ({ page }) => {
  await page.goto("/open");
  await page.getByRole("main").first().waitFor();
  await page.keyboard.press("Tab");
  const skip = page.getByRole("link", { name: "Skip to content" });
  await expect(skip).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("#main")).toBeFocused();
});
