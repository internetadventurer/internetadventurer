/** Read-only checks that are safe against production: BASE_URL=https://internetadventurer.com pnpm e2e */
import { expect, test } from "@playwright/test";

test("health @smoke", async ({ request }) => {
  expect((await (await request.get("/api/v1/health")).json()).ok).toBe(true);
});

for (const [path, heading] of [["/", "Everywhere you.ve been"], ["/community", "Explorers"], ["/privacy-policy", "Privacy Policy"],
  ["/terms-of-use", "Terms of Use"], ["/built-with", "How Internet Adventurer is made"], ["/open", "Your life in places, and the open guide to every place"],
  ["/open/philosophy", "Why I'm building this"], ["/open/community", "A community you choose to join"], ["/open/data", "Standing on open data"],
  ["/open/platform", "How it's built, in full"], ["/open/source", "Open source, and how to help"],
  ["/open/federated", "Check-ins without a gatekeeper"], ["/open/vision", "The record of a life.s places"], ["/open/research", "An open location project, or just ask an AI"], ["/platform/documentation", "Getting started"], ["/platform", "Build on Internet Adventurer"], ["/platform/gallery", "The app gallery"], ["/platform/documentation/quickstart", "Quick start"], ["/platform/guidelines", "App guidelines"],
  ["/legal", "Where every byte comes from"], ["/data", "The canonical data and API reference"]] as const) {
  test(`public page ${path} renders @smoke`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    page.on("console", (m) => { if (/Content.Security.Policy/i.test(m.text())) errors.push(m.text()); });
    await page.goto(path);
    await expect(page.getByRole("heading", { name: new RegExp(heading) }).first()).toBeVisible();
    expect(errors).toEqual([]);
  });
}

// TanStack/query#12031: on Solid 2, solid-query rc.5 marked a successful query as failed during a transition and fetched
// it again, so every public page made each API call twice. rc.6 fixed it; this keeps it fixed.
test("a public page asks the API once per query @smoke", async ({ page }) => {
  const hits: string[] = [];
  page.on("request", (r) => { if (new URL(r.url()).pathname === "/api/v1/public/numbers") hits.push(r.url()); });
  await page.goto("/");
  await expect(page.getByTestId("home-numbers")).toBeVisible();
  await page.waitForTimeout(1500);
  expect(hits).toHaveLength(1);
});

test("built-with shows live numbers @smoke", async ({ page }) => {
  await page.goto("/built-with");
  await expect(page.getByTestId("numbers")).toContainText("checkins");
  await expect(page.getByText("Architecture at a glance")).toBeVisible();
});

test("well-known files, the app manifest and security headers @smoke", async ({ request }) => {
  const sec = await (await request.get("/.well-known/security.txt")).text();
  expect(sec).toMatch(/^Contact: mailto:/m);
  expect(sec).toMatch(/^Expires: /m);
  expect((await (await request.get("/.well-known/gpc.json")).json()).gpc).toBe(true);
  const m = await (await request.get("/manifest.webmanifest")).json();
  expect(m.icons.length).toBeGreaterThan(2);
  expect(await (await request.get("/llms.txt")).text()).toMatch(/^# Internet Adventurer/);
  expect(await (await request.get("/humans.txt")).text()).toMatch(/Site name: +Internet Adventurer/);
  const cp = await request.get("/.well-known/change-password", { maxRedirects: 0 });
  expect([301, 302, 307, 308]).toContain(cp.status());
  expect(cp.headers()["location"]).toMatch(/\/account$/);
  for (const [short, page] of [["/privacy", "/privacy-policy"], ["/terms", "/terms-of-use"]]) {   // short legal addresses
    const r = await request.get(short, { maxRedirects: 0 });
    expect(r.status(), short).toBe(308);
    expect(r.headers()["location"]).toMatch(new RegExp(`${page}$`));
  }
  const home = await request.get("/");
  expect(home.headers()["content-security-policy"]).toMatch(/default-src 'self'/);
  expect(home.headers()["content-security-policy"]).not.toMatch(/\*\.internetadventurer\.com/);   // built from configured services
  expect(home.headers()["content-security-policy-report-only"]).toMatch(/require-trusted-types-for 'script'/);
  expect((await request.get("/api/v1/health")).headers()["content-security-policy"]).toMatch(/^default-src 'none'/);
  expect(home.headers()["cross-origin-opener-policy"]).toBe("same-origin-allow-popups");   // Google sign-in popups (Drive)
});

test("search engines are kept out unless the administrator allows them @smoke", async ({ request, page }) => {
  const ix = await (await request.get("/api/v1/public/indexing")).json();
  const robots = await (await request.get("/robots.txt")).text();
  if (!ix.site) expect(robots).toMatch(/Disallow: \/\n/);
  await page.goto("/users/someone");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", ix.site && ix.people ? "index, follow" : "noindex, nofollow");
});

test("every content page has its own title, description, canonical address and structured data; the sitemap lists them @smoke", async ({ page, request }) => {
  const map = await request.get("/sitemap.xml");
  expect(map.status()).toBe(200);
  expect(await map.text()).toMatch(/<urlset xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9">/);
  await page.goto("/features");
  await expect(page).toHaveTitle("Features · Internet Adventurer");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", "https://internetadventurer.com/features");
  const ld = JSON.parse((await page.locator("#ld-json").textContent()) ?? "{}");
  expect(ld["@graph"].map((x: any) => x["@type"])).toEqual(expect.arrayContaining(["WebSite", "Organization", "WebPage", "BreadcrumbList"]));
  // moving around in the app keeps them right
  await page.goto("/games");
  await page.goto("/built-with");
  await expect(page).toHaveTitle("Built with · Internet Adventurer");
  await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", /How Internet Adventurer is made/);
});

test("member pages ask to sign in @smoke", async ({ page }) => {
  await page.goto("/checkins");
  await expect(page.getByRole("heading", { name: "Sign in to explore" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Create a free account" }).first()).toHaveAttribute("href", "/authentication/signup");
  await expect(page.getByRole("link", { name: "Sign in", exact: true }).first()).toHaveAttribute("href", "/authentication/login");
});

test("login page @smoke", async ({ page }) => {
  await page.goto("/authentication/login");
  await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
  await expect(page.getByLabel("Password")).toBeVisible();
  await expect(page.getByText("Continue with Foursquare")).toHaveCount(0);   // Foursquare is an import, not a way in
  await page.goto("/authentication/signup");
  await expect(page.getByRole("heading", { name: "Create your free account" })).toBeVisible();
});

test("admin and account APIs need a session @smoke", async ({ request }) => {
  expect((await request.get("/api/v1/admin/users")).status()).toBe(401);
  expect((await request.get("/api/v1/account/export")).status()).toBe(401);
});
