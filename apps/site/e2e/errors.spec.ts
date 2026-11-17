/** The "lost explorer" error pages: the in-app 404, and the static 404.html and 500.html. Read-only, safe against production. */
import { expect, test } from "@playwright/test";

const watch = (page: import("@playwright/test").Page) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => { if (/Content.Security.Policy/i.test(m.text())) errors.push(m.text()); });
  return errors;
};

test("an unknown page is off the map, guesses the typo and offers places to go @smoke", async ({ page }) => {
  const errors = watch(page);
  await page.goto("/atals");
  await expect(page.getByRole("heading", { name: "You've wandered off the map" })).toBeVisible();
  await expect(page.getByTestId("did-you-mean")).toContainText("/atlas");
  await expect(page.getByRole("navigation", { name: "Places to go instead" }).getByRole("link")).toHaveCount(4);
  await expect(page.getByTestId("fact")).not.toBeEmpty();
  await expect(page).toHaveTitle(/^Off the map · /);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  await page.getByRole("link", { name: "Games" }).last().click();
  await expect(page).toHaveURL(/\/games$/);
  await expect(page).not.toHaveTitle(/Off the map/);
  expect(errors).toEqual([]);
});

test("a missing file gets the static 404 page with the same scene @smoke", async ({ page }) => {
  const errors = watch(page);
  const r = await page.goto("/assets/no-such-file.js");
  expect(r?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "You've wandered off the map" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Places to go instead" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("the static 500 page hides unfilled references @smoke", async ({ page }) => {
  const errors = watch(page);
  await page.goto("/500.html");
  await expect(page.getByRole("heading", { name: "Our expedition hit a storm" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
  await expect(page.getByTestId("error-ref")).toHaveCount(0);
  await expect(page.getByText("::vercel:")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("the 500 page's reference copies with feedback", async ({ page, context, browserName }) => {
  test.skip(browserName !== "chromium", "clipboard permissions are Chromium-only in Playwright");
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.route("**/500.html", async (route) => {
    const body = (await (await route.fetch()).text()).replaceAll("::vercel:REQUEST_ID::", "iad1::test-ref-42")
      .replaceAll("::vercel:ERROR_CODE::", "FUNCTION_INVOCATION_TIMEOUT");
    await route.fulfill({ status: 500, body, contentType: "text/html" });
  });
  await page.goto("/500.html");
  await expect(page.getByTestId("error-ref")).toHaveText("iad1::test-ref-42");
  await expect(page.getByTestId("route-error")).toHaveText("Error FUNCTION_INVOCATION_TIMEOUT");
  await page.getByRole("button", { name: "Copy error reference" }).click();
  await expect(page.getByRole("status")).toHaveText("Copied");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("iad1::test-ref-42");
});

test("reduced motion keeps the compass still", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/off-the-map");
  await expect(page.getByRole("heading", { name: "You've wandered off the map" })).toBeVisible();
  expect(await page.locator(".lost-needle").evaluate((el) => el.getAnimations().length)).toBe(0);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/off-the-map-again");
  expect(await page.locator(".lost-needle").evaluate((el) => el.getAnimations().length)).toBe(1);
});
