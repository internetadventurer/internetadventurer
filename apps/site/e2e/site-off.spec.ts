/**
 * The disabled public site, end to end through the self-hosted server: the administrator switches it off in
 * Admin › Settings, a visitor gets only the logo (every public page sends them back to it), sign-in still works, the
 * administrator keeps the whole site, and switching it back on restores everything. Not @smoke: it changes a setting.
 */
import { expect, type Page, test } from "@playwright/test";

async function signIn(page: Page, who: "owner" | "eve" | "max") {
  await page.request.post("/_fake/next-user", { data: { who } });
  await page.goto("/api/authentication/foursquare");
  await page.waitForLoadState("networkidle");
}
async function setDisabled(page: Page, on: boolean) {
  await page.goto("/administration/settings");
  const box = page.getByTestId("admin-settings").getByLabel("Disable the public site");
  if ((await box.isChecked()) !== on) await box.setChecked(on);
  await page.getByTestId("admin-settings").getByRole("button", { name: /^Save/ }).click();
  await expect(page.getByTestId("settings-note")).toContainText("Saved.");
}

test("disable the public site: visitors see only the logo, members keep everything, and it switches back", async ({ page, browser }) => {
  await signIn(page, "owner");
  const visitor = await (await browser.newContext({ serviceWorkers: "block" })).newPage();
  try {
    await setDisabled(page, true);
    // the routing middleware remembers the switch for 15 seconds: wait for it to see the change
    await expect.poll(async () => { await visitor.goto("/community"); return new URL(visitor.url()).pathname; }, { timeout: 30_000, intervals: [2_000] }).toBe("/");
    await expect(visitor.getByRole("img", { name: "Internet Adventurer" })).toBeVisible();
    await expect(visitor.locator("body")).toHaveText("");                         // the logo, nothing else
    expect((await visitor.request.get("/games", { maxRedirects: 0 })).status()).toBe(307);
    expect(await (await visitor.request.get("/robots.txt")).text()).toContain("Disallow: /\n");
    await visitor.goto("/authentication/login");                                 // signing in still works
    await expect(visitor.getByRole("heading", { name: "Welcome back" })).toBeVisible();
    await visitor.getByRole("link", { name: "Community" }).first().click();       // links inside the app lead back to the logo
    await expect(visitor.getByTestId("site-off")).toBeVisible();
    await expect(visitor).toHaveURL(/\/$/);
    await page.goto("/community");                                               // the administrator keeps the site
    await expect(page.getByRole("heading", { name: /Explorers/ }).first()).toBeVisible();
  } finally {
    await setDisabled(page, false);
  }
  await expect.poll(async () => { await visitor.goto("/community"); return new URL(visitor.url()).pathname; }, { timeout: 30_000, intervals: [2_000] }).toBe("/community");
  await expect(visitor.getByRole("heading", { name: /Explorers/ }).first()).toBeVisible();
});
