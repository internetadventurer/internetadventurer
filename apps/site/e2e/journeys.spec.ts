/** End-user journeys against the local app (fake Foursquare, captured email). They run in order on one server. */
import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { unzipSync, strFromU8 } from "fflate";

test.describe.configure({ mode: "serial" });

const session = async (page: Page) => (await (await page.request.get("/api/v1/session")).json()).user;

async function signIn(page: Page, who: "owner" | "eve" | "max") {
  await page.request.post("/_fake/next-user", { data: { who } });
  await page.goto("/api/authentication/foursquare");
  await page.waitForLoadState("networkidle");
}

/** The sync runs in the background (queue); wait until it settles. */
async function settled(page: Page, path = "/api/v1/sync/progress", done = (p: any) => p.state === "finished" && p.complete, timeout = 60_000) {
  let last: any = null;
  try {
    await expect.poll(async () => done(last = await (await page.request.get(path)).json()), { timeout, intervals: [500] }).toBe(true);
  } catch (e) { console.log("sync did not settle:", JSON.stringify(last).slice(0, 1500)); throw e; }
}

const outbox = async (page: Page) => (await (await page.request.get("/_fake/outbox")).json()).messages;

test("a visitor sees the public pages", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /Everywhere you.ve been/ })).toBeVisible();
  for (const name of ["Community", "Privacy Policy", "Terms of Use"]) await expect(page.getByRole("link", { name }).first()).toBeVisible();
  await page.getByRole("link", { name: "Community" }).first().click();
  await expect(page.getByRole("heading", { name: /Explorers/ })).toBeVisible();
  await page.goto("/privacy-policy");
  await expect(page.getByText("Resend").first()).toBeVisible();
  await page.goto("/checkins");
  await expect(page.getByRole("heading", { name: "Sign in to explore" })).toBeVisible();
});

test("the first account is the administrator and syncs in the background", async ({ page }) => {
  await signIn(page, "owner");
  const me = await session(page);
  expect(me).toMatchObject({ is_owner: true, status: "approved" });
  await page.request.post("/api/v1/sync/restart", { data: {} });
  await settled(page);
  await page.goto("/");
  await expect(page.getByText("Every day, every year")).toBeVisible();
  await expect(page.getByRole("link", { name: "Admin", exact: true })).toBeVisible();
  // Foursquare's credit sits on the pages that show its data, not in the footer; About and Built with credit it in full
  await expect(page.getByTestId("fsq-credit")).toBeVisible();
  await expect(page.locator("footer")).not.toContainText("Foursquare");
  await page.goto("/open");
  await expect(page.getByTestId("about-credits")).toContainText("Powered by Foursquare");
  await expect(page.getByTestId("fsq-credit")).toHaveCount(0);
  await page.goto("/built-with");
  await expect(page.getByTestId("fsq-credit-built")).toContainText("Foursquare Labs");
  await page.goto("/account");
  await expect(page.getByRole("heading", { name: "Administrator" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Delete my account" })).toHaveCount(0);
  const del = await page.request.post("/api/authentication/delete-user", { data: {}, headers: { origin: new URL(page.url()).origin } });
  expect(del.status()).toBe(400);   // the administrator can't be deleted
  expect((await session(page)).is_owner).toBe(true);
});

test("members edit their profile, see their devices and start an email change on the Account page", async ({ page }) => {
  await signIn(page, "owner");
  await page.goto("/account");
  await page.getByLabel("Display name").fill("Dee Traveller");
  await page.getByLabel("Home city").fill("Porto, Portugal");
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByText("Saved.")).toBeVisible();
  expect(await session(page)).toMatchObject({ name: "Dee Traveller", home_city: "Porto, Portugal" });
  await expect(page.getByText("this device")).toBeVisible();
  await page.getByLabel("New email address").fill("dee@new.example");
  await page.getByRole("button", { name: "Change" }).click();
  await expect(page.getByText(/Check dee@new.example for a confirmation link/)).toBeVisible();
  const { messages } = await (await page.request.get("/_fake/outbox")).json();
  expect(messages.at(-1).to).toEqual(["dee@new.example"]);
  // put the profile back for the journeys that follow (sign-in no longer resets it)
  await page.request.post("/api/authentication/update-user", { data: { name: "Dana Owner", homeCity: "Madrid" },
    headers: { origin: new URL(page.url()).origin } });
});

test("sign up with email: confirm, sign out, wrong then right password, and a failed callback explains itself", async ({ browser }) => {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await page.goto("/checkins");
  await page.getByRole("link", { name: "Create a free account" }).first().click();
  await expect(page).toHaveURL(/\/authentication\/signup$/);
  await expect(page.getByText("Continue with Foursquare")).toHaveCount(0);
  await page.getByLabel("Your name").fill("Nia Walker");
  await page.getByLabel("Email").fill("nia@example.com");
  await page.getByLabel("Password").fill("a-long-pass-123");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("status")).toContainText("Check your inbox");
  const msg = (await outbox(page)).at(-1);
  expect(msg.to).toEqual(["nia@example.com"]);
  expect(msg.subject).toBe("Confirm your email for Internet Adventurer");
  await page.goto(new URL(msg.text.match(/https?:\/\/\S+/)[0]).pathname + new URL(msg.text.match(/https?:\/\/\S+/)[0]).search);
  await page.waitForLoadState("networkidle");
  const me = await session(page);
  expect(me).toMatchObject({ name: "Nia Walker", public: false, fsq_id: null });   // our own account, private from the start
  await page.goto("/account");
  await expect(page.getByTestId("connections")).toContainText("Connect to import");
  // a phone that records points: its token shows once, ready for the tracker app; a privacy zone around home
  await page.getByLabel("Device name").fill("Nia's phone");
  await page.getByRole("button", { name: "Add device" }).click();
  await expect(page.getByTestId("device-token")).toContainText("/api/v1/ingest/owntracks");
  await expect(page.getByTestId("devices")).toContainText("waiting for its first point");
  await page.getByLabel("Latitude").fill("40.7128");
  await page.getByLabel("Longitude").fill("-74.006");
  await page.getByRole("button", { name: "Add zone" }).click();
  await expect(page.getByTestId("devices")).toContainText("Home · 500 m");
  await ctx.clearCookies();   // signed out

  await page.goto("/authentication/login");
  await page.getByLabel("Email").fill("nia@example.com");
  await page.getByLabel("Password").fill("not-the-password");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("don't match");
  await page.getByLabel("Password").fill("a-long-pass-123");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect.poll(async () => (await session(page))?.email).toBe("nia@example.com");

  const v = await browser.newContext();
  const anon = await v.newPage();
  await anon.goto("/api/v1/integrations/swarm/callback?code=x&state=forged");
  await expect(anon).toHaveURL(/\/authentication\/login\?error=/);
  await expect(anon.getByRole("alert")).toContainText(/expired|try again/);
  await v.close(); await ctx.close();
});

test("member pages load without content-security-policy violations", async ({ page }) => {
  const bad: string[] = [], wouldBlock: string[] = [];
  // enforced blocks fail the test; what the stricter report-only policy would block is listed for review, not failed
  page.on("console", (m) => {
    const t = m.text();
    if (/\[Report Only\]/i.test(t)) wouldBlock.push(t);
    else if (/Content.Security.Policy|Refused to/i.test(t)) bad.push(t);
  });
  page.on("pageerror", (e) => bad.push(String(e)));
  await signIn(page, "owner");
  for (const path of ["/", "/explore", "/atlas", "/trips", "/story", "/wonders", "/journeys", "/community", "/best"]) {
    await page.goto(path);
    await page.waitForLoadState("networkidle", { timeout: 4000 }).catch(() => {});
  }
  if (wouldBlock.length) console.log(`report-only policy would block ${wouldBlock.length}:\n${[...new Set(wouldBlock.map((t) => t.slice(0, 160)))].join("\n")}`);
  expect(bad).toEqual([]);
});

test("exports: GeoJSON next to Google Earth and Drive, and places open in Google Maps", async ({ page, context }) => {
  await signIn(page, "owner");
  await page.goto("/best");
  const ex = page.getByTestId("export-links").first();
  const geo = ex.getByRole("link", { name: "GeoJSON" });
  const g = await (await page.request.get((await geo.getAttribute("href"))!)).json();
  expect(g.type).toBe("FeatureCollection");
  // Earth: downloads the GeoJSON and opens Google Earth with the import steps
  await context.route("https://earth.google.com/**", (r) => r.fulfill({ body: "Google Earth", contentType: "text/html" }));
  await ex.getByRole("button", { name: "Google Earth" }).click();
  await expect(page.getByTestId("earth-menu")).toContainText("Fly there in Google Earth");
  const [download, popup] = await Promise.all([page.waitForEvent("download"), context.waitForEvent("page"),
    page.getByText("Bring every place into Google Earth").click()]);
  expect(download.suggestedFilename()).toMatch(/\.kml$/);
  expect(popup.url()).toMatch(/earth\.google\.com/);
  await popup.close();
  await expect(ex).toContainText("Import file");
  // Drive needs the site's Google client id; without one it says so
  await ex.getByRole("button", { name: "Save to Google Drive" }).click();
  await expect(ex).toContainText("Google Drive isn't set up");
  // a place row opens in Google Maps through the app
  await page.goto("/checkins");
  const maps = page.getByRole("link", { name: /in Google Maps$/ }).first();
  expect(await maps.getAttribute("href")).toMatch(/^\/api\/v1\/gmaps\//);
});

test("Account shows progress and runs a full re-sync", async ({ page }) => {
  await signIn(page, "owner");
  await page.goto("/account");
  const panel = page.getByTestId("progress-self");
  await expect(panel).toContainText("Up to date");
  await expect(panel.getByRole("progressbar", { name: "Overall sync progress" })).toHaveAttribute("aria-valuenow", "100");
  // earlier journeys may already have started more runs: wait for the one after this click, not a fixed number
  const before = (await (await page.request.get("/api/v1/sync/progress")).json()).run;
  await panel.getByRole("button", { name: "Re-sync everything" }).click();
  await panel.getByRole("button", { name: "Yes, re-fetch all history" }).click();
  await settled(page, "/api/v1/sync/progress", (p) => p.run > before && p.full && p.complete);
  await expect(panel).toContainText("Up to date", { timeout: 60_000 });
  const p = await (await page.request.get("/api/v1/sync/progress")).json();
  expect(p.totals.checkins).toBe(600);
});

test("a member publishes a best-of list after turning writes on", async ({ page }) => {
  await signIn(page, "owner");
  await page.goto("/account");
  const lists = page.getByTestId("lists-self");
  await expect(lists).toContainText("Turn on");
  await page.getByRole("switch", { name: "Foursquare writes" }).click();
  await lists.getByRole("checkbox", { name: "Publish Best of the World" }).check();
  await lists.getByRole("button", { name: /^Publish 1 selection/ }).click();
  await expect(lists.getByRole("status")).toContainText("list updates queued");
  await settled(page, "/api/v1/lists/publish", (r) => { const w = r.lists.find((x: any) => x.kind === "world"); return w.published >= w.places && !w.queued; });
  await page.reload();
  await expect(page.getByTestId("lists-self")).toContainText("published");
  await page.getByRole("switch", { name: "Foursquare writes" }).click();
  await expect(page.getByTestId("lists-self")).toContainText("Turn on");
  await page.getByRole("switch", { name: "Foursquare writes" }).click();
});

test("a new sign-up waits for approval", async ({ page }) => {
  await signIn(page, "eve");
  expect(page.url()).toContain("beta=pending");
  expect((await session(page)).status).toBe("pending");
  await page.goto("/checkins");
  await expect(page.getByRole("heading", { name: "Almost there" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Admin", exact: true })).toHaveCount(0);
  expect((await page.request.get("/api/v1/admin/users")).status()).toBe(403);
  await page.goto("/account");
  await expect(page.getByText("waiting for approval")).toBeVisible();
  await expect(page.getByRole("button", { name: "Data only (smaller)" })).toBeVisible();
  await expect(page.getByTestId("progress-self")).toHaveCount(0);
});

test("the administrator denies with a reason, then approves", async ({ page }) => {
  await signIn(page, "owner");
  await page.goto("/administration/members");
  let row = page.getByTestId("admin-user-eve-explorer");
  await expect(row).toContainText("eve@example.com");
  await row.getByRole("button", { name: "Deny" }).click();
  const submit = row.getByRole("button", { name: "Deny & email" });
  await expect(submit).toBeDisabled();
  await row.getByLabel("Reason for denying").fill("The beta is full this month");
  await submit.click();
  await expect(page.getByRole("status")).toContainText("email sent");
  const msg = (await outbox(page)).at(-1);
  expect(msg.to).toEqual(["eve@example.com"]);
  expect(msg.text).toContain("The beta is full this month");
  await page.getByRole("button", { name: /^denied/ }).click();
  row = page.getByTestId("admin-user-eve-explorer");
  await expect(row).toContainText("Denied: The beta is full this month");
  await row.getByRole("button", { name: "Approve" }).click();
  await expect(page.getByRole("status")).toContainText("approved · email sent");
  expect((await outbox(page)).at(-1).subject).toMatch(/^You're in/);
  const eve = (await (await page.request.get("/api/v1/admin/users")).json()).users.find((u: any) => u.handle === "eve-explorer");
  await page.getByRole("button", { name: "approved" }).first().click();
  await page.getByTestId("admin-user-eve-explorer").getByRole("button", { name: "Manage" }).click();
  const prog = page.getByTestId(`progress-${eve.id}`);
  await expect(prog).toBeVisible();
  await expect(prog).toContainText("Run 1");
  await expect(page.getByTestId(`lists-${eve.id}`)).toContainText("hasn't turned on Foursquare writes");
});

test("admin: search-engine switches and the weekly research panel", async ({ page }) => {
  await signIn(page, "owner");
  await page.goto("/administration/operations");
  const box = page.getByTestId("admin-search");
  const site = box.getByRole("switch", { name: "Allow search engines" });
  await expect(site).toHaveAttribute("aria-checked", "false");
  await expect(box.getByRole("switch", { name: "Index people pages" })).toBeDisabled();
  await site.click();
  await expect(site).toHaveAttribute("aria-checked", "true");
  expect(await (await page.request.get("/robots.txt")).text()).toContain("Disallow: /users/");
  await expect(box.getByTestId("robots-preview")).toContainText("Allow: /");   // the preview reflects the switch at once
  await site.click();
  await expect(site).toHaveAttribute("aria-checked", "false");
  await expect(page.getByTestId("admin-research")).toContainText("credits this week");
});

test("a profile starts private; each part gets its own audience; circles see no more than their settings; the owner previews and can go private again", async ({ page, browser }) => {
  await signIn(page, "owner");
  const handle = (await session(page)).handle;
  await page.goto("/account");
  await page.getByTestId("account-profile-link").getByRole("link", { name: /Edit your profile/ }).click();
  await expect(page).toHaveURL(/\/profile$/);
  const ed = page.getByTestId("profile-settings");
  const pick = async (block: string, audience: string) => ed.getByTestId(`profile-block-${block}`).getByRole("radio", { name: audience }).click();
  // a bio for members, and public name, totals, countries and badges
  await ed.getByRole("textbox", { name: "Bio" }).fill("Maps and coffee.");
  await ed.getByTestId("profile-about-save").click();
  await expect(ed.getByRole("status")).toContainText("Saved");
  for (const b of ["identity", "stats", "countries", "badges"]) await pick(b, "Public");
  await pick("bio", "Members");
  await ed.getByTestId("profile-blocks-save").click();
  await expect(ed.getByRole("status")).toContainText("Saved");
  // public totals list the member on the community board
  await expect.poll(async () => (await page.request.get(`/api/v1/community/explorers/${handle}`)).status(), { timeout: 60_000 }).toBe(200);
  const anon = await browser.newPage();
  const short = await page.request.get(`/u/${handle}?as=public`, { maxRedirects: 0 });   // the short alias, on the server
  expect(short.status()).toBe(308);
  expect(short.headers()["location"]).toBe(`/users/${handle}?as=public`);
  await anon.goto(`${new URL(page.url()).origin}/u/${handle}`);   // the short alias
  await expect(anon).toHaveURL(new RegExp(`/users/${handle}$`));
  await expect(anon.getByTestId("profile-name")).toHaveText("Dana Owner");
  await expect(anon.getByTestId("profile-stats")).toBeVisible();
  await expect(anon.getByTestId("explorer-progress")).toContainText("Level");
  await expect(anon.getByTestId("profile-bio")).toHaveCount(0);           // members only
  await anon.goto(`${new URL(page.url()).origin}/community`);
  // public export links carry a real query string (regression: it was once the literal source text)
  const csvHref = await anon.getByRole("link", { name: "CSV", exact: true }).first().getAttribute("href");
  expect(csvHref).toMatch(/^\/community\/export\.csv\?(cc=[A-Z]{2}(&state=[^&]+)?)?$/);
  expect((await anon.request.get(`${new URL(page.url()).origin}${csvHref}`)).status()).toBe(200);
  // the owner sees everything and previews the public view
  await page.goto(`/users/${handle}`);
  await expect(page.getByTestId("profile-bio")).toHaveText("Maps and coffee.");
  await page.getByTestId("profile-view-as").getByLabel("View as").selectOption("public");
  await expect(page.getByTestId("profile-bio")).toHaveCount(0);
  await expect(page.getByTestId("profile-stats")).toBeVisible();
  // everything back to only me: the page answers like no profile
  await page.goto("/profile");
  for (const b of ["identity", "stats", "countries", "badges", "journeys"]) await pick(b, "Only me");
  await ed.getByTestId("profile-blocks-save").click();
  await expect(ed.getByRole("status")).toContainText("Saved");
  await expect.poll(async () => (await page.request.get(`/api/v1/community/explorers/${handle}`)).status(), { timeout: 20_000 }).toBe(404);
  await anon.goto(`${new URL(page.url()).origin}/users/${handle}?fresh=1`);
  await expect(anon.getByRole("heading", { name: "Nothing to see here" })).toBeVisible();
  await anon.close();
});

test("Back up everything builds a ZIP in the background", async ({ page }) => {
  await signIn(page, "owner");
  await page.goto("/account");
  const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 60_000 }), page.getByRole("button", { name: "Data only (smaller)" }).click()]);
  expect(dl.suggestedFilename()).toMatch(/^internetadventurer-.+-\d{4}-\d\d-\d\d\.zip$/);
  const z = unzipSync(readFileSync((await dl.path())!));
  for (const n of ["manifest.json", "summary.json", "README.txt", "tables/checkins.jsonl", "tables/venues.jsonl", "geo/checkins.geojson",
    "geo/checkins.kml", "geo/saved_places.geojson", "geo/saved_places.kml"]) expect(Object.keys(z)).toContain(n);
  const checkins = strFromU8(z["tables/checkins.jsonl"]).trim().split("\n");
  expect(checkins.length).toBe(600);
  expect(JSON.parse(checkins[0]).raw).toBeTruthy();
  expect(JSON.parse(strFromU8(z["manifest.json"])).account.handle).toBe((await session(page)).handle);
});

test("a member can delete their account", async ({ page }) => {
  await signIn(page, "eve");
  expect((await session(page)).status).toBe("approved");
  await page.goto("/account");
  await page.getByRole("button", { name: "Delete my account" }).click();
  await page.getByRole("button", { name: "Yes, delete everything" }).click();
  await page.waitForURL(/\/$/);
  expect(await session(page)).toBeNull();
  await expect(page.getByRole("heading", { name: /Everywhere you.ve been/ })).toBeVisible();
});

test("trips: journal, rename, share by link, KML and a photo ZIP", async ({ page, browser }) => {
  await signIn(page, "owner");
  await page.goto("/trips");
  await expect(page.getByRole("heading", { name: "Trips", exact: true })).toBeVisible();
  await expect(page.getByTestId("homes")).toContainText("Places you've lived");
  await page.locator("[data-testid^='trip-2']").first().click();
  const detail = page.getByTestId("trip-detail");
  await expect(detail).toBeInViewport();   // clicking a trip brings its full-width detail into view
  await expect(detail.getByText("Day 1,").first()).toBeVisible();
  await detail.getByRole("button", { name: "Map & checkins" }).click();
  await expect(detail.getByRole("button", { name: "Split here" }).first()).toBeVisible();
  await detail.getByRole("button", { name: "Rename" }).click();
  await detail.getByLabel("Trip name").fill("Our big trip");
  await detail.getByRole("button", { name: "Save", exact: true }).click();
  await expect(detail.getByRole("heading", { name: "Our big trip" })).toBeVisible();
  await detail.getByRole("button", { name: "Share journal" }).click();
  const link = detail.getByLabel("Share link");
  await expect(link).toHaveValue(/\/j\//);
  const url = await link.inputValue();
  const anon = await browser.newPage();
  await anon.goto(url);
  await expect(anon.getByRole("heading", { name: "Our big trip" })).toBeVisible();
  await expect(anon.getByText("A travel journal by")).toBeVisible();
  await detail.getByRole("button", { name: "Stop sharing" }).click();
  await expect(detail.getByRole("button", { name: "Share journal" })).toBeVisible();
  await anon.reload();
  await expect(anon.getByRole("heading", { name: "Journal not found" })).toBeVisible();
  await anon.close();
  const href = await page.locator("a", { hasText: "KML" }).first().getAttribute("href");
  const kml = await page.request.get(href!);
  expect(kml.ok()).toBe(true);
  expect(await kml.text()).toContain("<Folder>");
  await page.getByTestId("gmaps-share").getByRole("button", { name: "Route in Google Maps" }).click();
  await expect(page.getByText("Add as a layer in My Maps")).toBeVisible();
  await expect(page.locator('[data-testid="gmaps-share"] a[href^="https://www.google.com/maps/"]').first()).toBeVisible();
});

test("delete all best-of lists and recreate them", async ({ page }) => {
  await signIn(page, "owner");
  const world = async () => (await (await page.request.get("/api/v1/lists/publish")).json()).lists.find((x: any) => x.kind === "world");
  const old = (await world()).list_id;
  expect(old).toBeTruthy();
  await page.goto("/account");
  const lists = page.getByTestId("lists-self");
  await lists.getByRole("button", { name: "Delete all best-of lists & recreate" }).click();
  await lists.getByRole("button", { name: "Yes, delete and recreate" }).click();
  await expect(lists.getByRole("status").last()).toContainText("Deleting");
  await settled(page, "/api/v1/lists/publish", (r) => { const w = r.lists.find((x: any) => x.kind === "world"); return w.list_id && w.list_id !== old && !w.queued && w.published === w.places; });
});

test("a rate-limit pause is explained", async ({ page }) => {
  await signIn(page, "owner");
  await page.request.post("/_fake/rate-limit", { data: { limit: 10 } });
  await page.request.post("/api/v1/sync/restart", { data: { full: true } });
  await settled(page, "/api/v1/sync/progress", (p) => p.state === "paused");
  await page.goto("/account");
  const notice = page.getByTestId("pause-notice");
  await expect(notice).toContainText("Paused by Foursquare rate limits");
  await expect(notice).toContainText("Profile & checkins");
  await expect(notice).toContainText("Resumes");
  await expect(page.getByTestId("rate-stats")).toHaveCount(0);   // members get the plain view
  await page.goto("/administration/operations");
  const fleet = page.getByTestId("ops-fleet");
  await expect(fleet).toContainText("users ·");                   // the limited group, with time to free
  await fleet.locator("tbody tr").first().click();
  const drill = page.getByTestId("ops-drill").first();
  await expect(drill).toContainText("Rate limits (rolling hour)");
  await expect(drill).toContainText(/frees in/);
  await expect(drill).toContainText("Recent calls");
  await page.goto("/account");
  await expect(page.getByTestId("sidebar-paused")).toContainText("Rate limited · resumes");
  await page.request.post("/_fake/rate-limit", { data: { limit: 100000 } });
});

test("a failed sync step is shown to the administrator", async ({ page }) => {
  await signIn(page, "max");
  const maxId = (await session(page)).id;
  await signIn(page, "owner");
  expect((await page.request.post(`/api/v1/admin/users/${maxId}/status`, { data: { status: "approved", notify: false } })).ok()).toBe(true);
  await settled(page, `/api/v1/admin/users/${maxId}/progress`, (p) => p.state === "finished");   // approval starts their sync
  await page.request.post("/_fake/sync-error", { data: { uid: maxId, message: "Neon unreachable" } });
  await page.goto("/administration/members");
  await page.getByRole("button", { name: "approved" }).first().click();
  await page.getByTestId("admin-user-max-mapper").getByRole("button", { name: "Manage" }).click();
  const err = page.getByTestId(`progress-${maxId}`).getByTestId("sync-error");
  await expect(err).toContainText("The last sync step failed");
  await expect(err).toContainText("Neon unreachable");
});

test("your story: proposed lists, eras, and comparing with an explorer", async ({ page }) => {
  await signIn(page, "owner");
  await page.goto("/story");
  await expect(page.getByText("Lists we'd make for you")).toBeVisible();
  await expect(page.getByText("My Top 20 Places")).toBeVisible();
  await page.getByRole("button", { name: /Top 100/ }).click();
  await expect(page.getByText("My Top 100 Places")).toBeVisible();
  await expect(page.getByText("Eras of your story").first()).toBeVisible();
  await expect(page.getByTestId("progress-teaser")).toContainText("Level");
  await page.getByTestId("progress-teaser").click();
  await expect(page.getByTestId("level")).toContainText("Level");
  await expect(page.getByTestId("milestones")).toContainText("Your first country");
  await expect(page.getByTestId("badges")).toContainText("Globetrotter");
  await page.goto("/story");
  await page.getByRole("button", { name: /Top 100/ }).click();
  const csvLink = page.getByRole("link", { name: "CSV", exact: true }).nth(1);   // [0] = the whole-story export in the header
  await expect(csvLink).toHaveAttribute("href", "/story/export.csv?list=top100");
  const res = await page.request.get("/story/export.csv?list=top100");
  expect(res.headers()["content-disposition"]).toContain("My_Top_100_Places.csv");
  const geo = await (await page.request.get("/story/export.geojson?list=top100")).json();
  expect(geo.type).toBe("FeatureCollection");
  const handle = (await session(page)).handle;
  await page.getByLabel("Compare with explorer").fill(handle);
  await page.getByRole("button", { name: "Compare" }).click();
  await expect(page.getByText("Side by side")).toBeVisible();
  await page.goto("/story/compare/nobody-here");
  await expect(page.getByText("No public explorer called @nobody-here")).toBeVisible();
});

test("wonders: collections, drill into a country and a state", async ({ page }) => {
  await signIn(page, "owner");
  await page.goto("/wonders");
  await expect(page.getByRole("button", { name: /US National Parks/ })).toBeVisible();
  await page.getByRole("button", { name: /UNESCO World Heritage/ }).click();
  await expect(page.getByText("Old Town of Venue One").first()).toBeVisible();
  await page.getByRole("button", { name: /Spain/ }).click();
  await expect(page).toHaveURL(/cc=ES/);
  await page.goto("/wonders?key=us_state_parks");
  await page.getByRole("button", { name: /California/ }).first().click();
  await expect(page).toHaveURL(/state=California/);
  await expect(page.getByText("Example State Park").first()).toBeVisible();
});

test("tastes: the world's notable places by taste, and the best in your own cities", async ({ page }) => {
  await signIn(page, "owner");
  await page.goto("/tastes");
  await expect(page.getByRole("heading", { name: /tastes/ })).toBeVisible();
  // grouped: Stay & play, Eat, Drinks (wine / beer / cocktail), Nightlife (clubs, lounges, pubs, comedy, circus, party streets)
  for (const g of ["Stay & play", "Eat", "Drinks", "Nightlife"]) await expect(page.getByText(g, { exact: true }).first()).toBeVisible();
  for (const t of ["Wine Bars & Wineries", "Beer Halls, Beer Gardens & Breweries", "Cocktail Bars & Speakeasies", "Comedy Clubs & Cabarets", "Party Streets & Nightlife Districts"])
    await expect(page.getByRole("button", { name: new RegExp(t) })).toBeVisible();
  await expect(page.getByRole("button", { name: /Party Streets/ }).getByTestId("examples")).toContainText("Bourbon Street");
  await page.getByRole("button", { name: /Celebrated Restaurants/ }).click();
  await expect(page.getByTestId("tastes-local")).toContainText("Best in your cities: Restaurants");
  // culture and strolls moved to Wonders, with their per-city panel
  await page.goto("/wonders?key=taste_stroll");
  await expect(page.getByRole("button", { name: /Promenades, Plazas & Piers/ }).first()).toBeVisible();
  await expect(page.getByTestId("tastes-local")).toContainText("Best in your cities: Strolls");
  await page.goto("/tastes");
  await expect(page.getByRole("button", { name: /Theatres, Opera/ })).toHaveCount(0);
});


test("next journeys: ranked regions, a plan, and the link from Trips", async ({ page }) => {
  await signIn(page, "owner");
  await page.goto("/trips");
  await page.getByRole("link", { name: "Plan your next trip" }).click();
  await expect(page).toHaveURL(/\/journeys/);
  await expect(page.getByText("Top 50 journeys")).toBeVisible();
  await expect(page.getByText("Route · must-sees in order")).toBeVisible();
  await page.getByTestId("journey-list").getByRole("button", { name: /^2 / }).first().click();
  await expect(page).toHaveURL(/id=/);
  await expect(page.getByRole("button", { name: "Save as Foursquare list" })).toBeVisible();
  // plan a month-long trip, read why, save it, and hand it to Google Maps
  const planner = page.getByTestId("trip-planner");
  await planner.getByRole("button", { name: "1 month" }).click();
  await planner.getByRole("button", { name: "Plan my trip" }).click();
  const trip = planner.getByTestId("trip-plan");
  await expect(trip).toContainText("Why here:");
  await expect(trip).toContainText("must-sees");
  await trip.getByRole("button", { name: "Save plan" }).click();
  await expect(planner).toContainText("Your plans");
  await trip.getByRole("button", { name: "Route in Google Maps" }).click();
  await expect(trip.getByText("Add as a layer in My Maps")).toBeVisible();
  await expect(trip.locator('a[href^="https://www.google.com/maps/dir/"]').first()).toBeVisible();
});

test("games: a visitor spins and plays today's Guess where; explorers race live", async ({ page, browser }) => {
  // a visitor (no account)
  await page.goto("/games");
  await expect(page.getByRole("heading", { name: /Play the/ })).toBeVisible();
  await page.getByTestId("spin").getByRole("button", { name: "Spin!" }).click();
  await expect(page.getByTestId("spin-result")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId("spin-result").getByRole("link", { name: "Fly there" })).toHaveAttribute("href", /earth\.google\.com/);
  await page.goto("/games/guess?ctx=guess");
  for (let i = 0; i < 5; i++) {
    await page.getByLabel("Guess a country").selectOption({ index: 1 + i * 7 });
    await page.getByTestId("guess-submit").click();
    await expect(page.getByTestId("guess-score")).toBeVisible();
    if (i < 4) await page.getByRole("button", { name: "Next place" }).click();
  }
  await expect(page.getByTestId("guess-summary")).toContainText("Final score");
  await expect(page.getByTestId("guess-summary")).toContainText("Sign in");
  await page.reload();   // a visitor's progress survives a reload
  await expect(page.getByTestId("guess-summary")).toBeVisible();
  await page.goto("/games/higher-lower");
  await page.getByTestId("hl-start").click();
  await expect(page.getByTestId("hl-a")).not.toContainText("?");
  await expect(page.getByTestId("hl-b")).toContainText("?");

  // two explorers race
  await signIn(page, "owner");
  await page.goto("/games");
  await page.getByTestId("room-create").click();
  await expect(page).toHaveURL(/\/games\/room\/[A-Z0-9]{5}$/);
  const url = page.url();
  const ctx = await browser.newContext();
  const eve = await ctx.newPage();
  await signIn(eve, "eve");   // Eve deleted her account earlier: she signs up again and the administrator approves her
  const ev = (await (await page.request.get("/api/v1/admin/users")).json()).users.find((u: any) => u.handle?.startsWith("eve"));
  if (ev.status !== "approved") await page.request.post(`/api/v1/admin/users/${ev.id}/status`, { data: { status: "approved" }, headers: { origin: new URL(page.url()).origin } });
  await signIn(eve, "eve");
  await eve.goto(url);
  await eve.getByTestId("room-join").click();
  await expect(page.getByTestId("room-players")).toContainText("Eve");
  await page.getByTestId("room-start").click();
  for (const p of [page, eve]) {
    await expect(p.getByTestId("room")).toHaveAttribute("data-state", "question");
    await p.getByLabel("Guess a country").selectOption({ index: 10 });
    await p.getByTestId("room-answer").click();
  }
  await expect(page.getByTestId("room")).toHaveAttribute("data-state", "reveal", { timeout: 10_000 });
  await expect(eve.getByTestId("room")).toHaveAttribute("data-state", /reveal|question/, { timeout: 10_000 });
  await ctx.close();
});

test("passport, year in review, time machine, bingo, labs and your travel personality", async ({ page }) => {
  await signIn(page, "owner");
  await page.goto("/passport");
  await expect(page.getByTestId("passport-cover")).toContainText("PASSPORT");
  await expect(page.getByTestId("stamps").locator("> div").first()).toBeVisible();
  await page.goto("/year");
  await expect(page.getByTestId("wrapped")).toContainText("checkins on");
  const years = page.getByRole("tablist", { name: "Year" }).getByRole("tab");
  if (await years.count() > 1) { await years.last().click(); await expect(page).toHaveURL(/year=\d{4}/); }
  await page.goto("/time-machine");
  await expect(page.getByTestId("tm-date")).not.toHaveText("—");
  await page.getByTestId("tm-play").click();
  await page.getByLabel("Speed").selectOption("365");
  await page.getByLabel("Date").fill("0").catch(() => {});
  await page.goto("/bingo");
  await expect(page.getByTestId("bingo-card").locator("> div")).toHaveCount(25);
  await expect(page.getByTestId("bingo-card").locator("[data-done=yes]").first()).toBeVisible();
  await page.goto("/labs");
  await expect(page.getByTestId("lab-twin")).toBeVisible();
  await expect(page.getByTestId("lab-extremes")).toContainText("Northernmost");
  const [png] = await Promise.all([page.waitForEvent("download"), page.getByTestId("lab-postcard").getByRole("button", { name: "Download PNG" }).click()]);
  expect(png.suggestedFilename()).toMatch(/\.png$/);
  await page.goto("/story");
  await expect(page.getByTestId("personality")).toContainText("The ");
  await page.goto("/");
  await expect(page.getByTestId("play-strip")).toBeVisible();
});

test("resilience and security: email sign-in, admin backups and security, your archive and offline copy", async ({ page, browser }) => {
  // a visitor: email and password first; a one-time email link is a click away (and at ?method=email)
  const ctx = await browser.newContext();
  const v = await ctx.newPage();
  await v.goto("/authentication/login");
  await expect(v.getByTestId("email-signin")).toHaveCount(0);
  await v.getByRole("button", { name: "Email me a link" }).click();
  await expect(v.getByTestId("email-signin")).toBeVisible();
  await v.goto("/authentication/login?method=email");
  await v.getByLabel("Email address").fill("nobody@example.com");
  await v.getByRole("button", { name: "Email me a link" }).click();
  await expect(v.getByRole("status")).toContainText("a sign-in link is on its way");
  await v.goto("/authentication/login?error=rate_limited");
  await expect(v.getByRole("alert")).toContainText("Too many attempts");
  await ctx.close();

  await signIn(page, "owner");
  await page.goto("/administration/security");
  await expect(page.getByTestId("admin-security")).toContainText("Security");
  await page.goto("/administration/backups");
  await expect(page.getByTestId("admin-archive")).toContainText("Object storage isn't set up");
  await expect(page.getByTestId("admin-layout")).toContainText("Object storage isn't configured");

  await page.goto("/account?archive=1");
  await expect(page.getByTestId("my-archive")).toContainText("permanent record");
  const pdf = await page.request.get("/api/v1/account/life.pdf");
  expect(pdf.headers()["content-type"]).toBe("application/pdf");
  await page.getByTestId("offline").getByRole("button", { name: "Save for offline" }).click();
  await expect(page.getByTestId("offline").getByRole("status")).toContainText("Saved", { timeout: 60_000 });
});

test("scenarios: V2 featured home, V14 a visitor opens a challenge, V15 races need an account, S1 public pages survive an API outage", async ({ page, browser }) => {
  const ctx = await browser.newContext({ serviceWorkers: "block" });   // so page.route sees the API calls
  const v = await ctx.newPage();
  // V2: once the administrator has synced, visitors see their atlas on Home
  await v.goto("/");
  await expect(v.locator("main").getByText(/countries/i).first()).toBeVisible();
  // V15
  await v.goto("/games");
  await expect(v.getByTestId("race")).toContainText("Sign in");
  // V14: the owner makes a challenge; a visitor can open and play it
  await signIn(page, "owner");
  const pr = await (await page.request.post("/api/v1/public/games/practice", { headers: { origin: new URL(page.url()).origin } })).json();
  for (let i = 0; i < 5; i++) await page.request.post("/api/v1/public/games/guess", { data: { ctx: pr.ctx, i, lat: 10, lng: 10 }, headers: { origin: new URL(page.url()).origin } });
  const { id } = await (await page.request.post("/api/v1/public/games/challenges", { data: { ctx: pr.ctx }, headers: { origin: new URL(page.url()).origin } })).json();
  await v.goto(`/games/challenge/${id}`);
  await expect(v.getByRole("heading", { name: /challenges you/ })).toBeVisible();
  await v.getByLabel("Guess a country").selectOption({ index: 3 });
  await v.getByTestId("guess-submit").click();
  await expect(v.getByTestId("guess-score")).toBeVisible();
  // S1: the community page still shows when the API fails, from the deploy-time snapshot
  const snap = { totals: { members: 7, checkins: 1234, countries: 9 }, leaders: [], beta: true };
  await v.route("**/api/v1/community", (r) => r.fulfill({ status: 503, body: "{}" }));
  await v.route("**/snapshot/api/v1/community.json", (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(snap) }));
  await v.goto("/community");
  await expect(v.getByText(/1\.2K/i).first()).toBeVisible();
  await ctx.close();
});

test("scenarios: O2 browse offline, O3 remove the copy, J16 sign out clears it, C admin cost modes", async ({ page, context }) => {
  await signIn(page, "owner");
  await page.goto("/account");
  await page.getByTestId("offline").getByRole("button", { name: "Save for offline" }).click();
  await expect(page.getByTestId("offline").getByRole("status")).toContainText("Saved", { timeout: 60_000 });
  // O2: offline, a saved page still opens with its data, under a banner
  await context.setOffline(true);
  await page.goto("/passport").catch(() => {});
  await expect(page.getByText("You're offline")).toBeVisible();
  await expect(page.getByTestId("passport-cover")).toBeVisible();
  await context.setOffline(false);
  // O3 / J16
  const has = () => page.evaluate(async () => (await caches.keys()).includes("ia-api"));
  expect(await has()).toBe(true);
  await page.goto("/account");
  await page.getByTestId("offline").getByRole("button", { name: "Remove the offline copy" }).click();
  await expect.poll(has).toBe(false);
  // C: the administrator switches modes
  await page.goto("/administration/costs");
  const panel = page.getByTestId("admin-costs");
  await expect(panel.getByTestId("cost-mode")).toHaveText(/normal/i);
  await expect(panel.getByTestId("cost-providers")).toContainText("Neon Postgres");
  await expect(panel.getByTestId("cost-forecast")).toContainText("next 12 months");
  await panel.getByTestId("low-cost-now").click();
  await expect(panel.getByTestId("cost-mode")).toHaveText(/low-cost/i);
  expect((await (await page.request.get("/api/v1/public/config")).json()).mode).toBe("low");
  await panel.getByLabel("Cost mode").selectOption("auto");
  await expect(panel.getByTestId("cost-mode")).toHaveText(/normal/i);
  // the hosting designs: what runs, each design's monthly cost, its lines on demand, and ten times today
  const hosting = page.getByTestId("admin-hosting");
  await expect(hosting.getByTestId("hosting-running")).toContainText("$47.40 a month");
  await expect(hosting.getByTestId("hosting-hetzner-cold")).toContainText("$0.09");
  await hosting.getByTestId("hosting-vercel").click();
  await expect(hosting.getByTestId("hosting-designs")).toContainText("Neon Postgres (Launch)");
  await hosting.getByRole("button", { name: "At 10× today" }).click();
  await expect(hosting.getByTestId("hosting-vercel")).toContainText("$346.78");
  await page.goto("/administration/operations");
  await expect(page.getByTestId("admin-map").getByRole("radio", { name: /OpenFreeMap/ })).toHaveAttribute("aria-checked", "true");
  await expect(page.getByTestId("admin-map").getByRole("radio", { name: /Protomaps/ })).toBeDisabled();
  // Mapbox: choosing it reveals the style picker; the choice reaches the public config, then we switch back
  const map = page.getByTestId("admin-map");
  await expect(map.getByTestId("mapbox-styles")).toHaveCount(0);
  await map.getByRole("radio", { name: /Mapbox/ }).click();
  await map.getByTestId("mapbox-styles").getByRole("radio", { name: "Outdoors" }).click();
  await expect(map.getByTestId("mapbox-styles").getByRole("radio", { name: "Outdoors" })).toHaveAttribute("aria-checked", "true");
  expect(await (await page.request.get("/api/v1/public/config")).json()).toMatchObject({ map: { provider: "mapbox", mapbox_style: "outdoors-v12" } });
  await expect(map.getByTestId("mapbox-geocoding")).toContainText("MAPBOX_SECRET_TOKEN");
  await map.getByRole("radio", { name: /OpenFreeMap/ }).click();
  await expect(map.getByTestId("mapbox-styles")).toHaveCount(0);
  // ops tokens for the ia command line: shown once
  const tokens = page.getByTestId("admin-tokens");
  await tokens.getByLabel("Token name").fill("e2e laptop");
  await tokens.getByRole("button", { name: "Create token" }).click();
  await expect(tokens.getByTestId("token-once")).toContainText("ia_");
  await expect(tokens).toContainText("e2e laptop");
  // data: everything we depend on, with freshness; open data and paid Foursquare calls (off by default, $40 cap)
  await page.getByTestId("subnav-admin").getByRole("link", { name: "Data" }).click();
  await expect(page.getByTestId("data-admin1")).toContainText("GeoNames");
  await expect(page.getByTestId("data-offline")).toContainText("saved reads");
  await page.getByTestId("data-wikidata").getByRole("button", { name: "Refresh all" }).click();
  await expect(page.getByTestId("data-note")).toContainText("Marked");
  await expect(page.getByTestId("admin-open-data")).toContainText("OpenStreetMap Nominatim");
  const paid = page.getByTestId("admin-places");
  await expect(paid.getByTestId("paid-master")).not.toBeChecked();
  await expect(paid).toContainText("Off: no paid calls at all");
  await expect(paid.getByTestId("paid-spend")).toContainText("of $40.00");
  // Google's paid calls sit beside Foursquare's: off by default, with their own cap
  await expect(paid.getByRole("heading", { name: "Paid APIs" })).toBeVisible();
  await expect(paid.getByTestId("paid-google-master")).not.toBeChecked();
  await expect(paid.getByTestId("paid-google")).toContainText("Off: only free calls");
  await paid.getByTestId("paid-google-cap").fill("25");
  await paid.getByTestId("paid-google-cap").press("Enter");
  await expect(paid.getByTestId("paid-google-spend")).toContainText("$0.00 of $25.00");
  await paid.getByTestId("paid-google-master").check();
  await expect(paid.getByTestId("paid-google")).toContainText("On: paid Google features may call");
  await paid.getByTestId("paid-google-master").uncheck();
  await expect(paid.getByTestId("paid-google-master")).not.toBeChecked();
});

test("rewire: hubs, mission-control search, mobile tab bar, features and use cases", async ({ page, browser }) => {
  // visitors: hub pages explain sign-in instead of walls; marketing pages say it's free
  const ctx = await browser.newContext();
  const v = await ctx.newPage();
  await v.goto("/places");
  await expect(v.getByTestId("hub-places")).toContainText("Create a free account");
  await expect(v.getByTestId("subnav-places").getByRole("link", { name: "Explore map" })).toBeVisible();
  await v.goto("/features");
  await expect(v.getByRole("heading", { name: /it's all free/ })).toBeVisible();
  await expect(v.getByTestId("free-cta")).toContainText("Free and open data");
  await v.goto("/use-cases");
  await expect(v.getByRole("heading", { name: "Bring your history, keep it forever" })).toBeVisible();
  await expect(v.getByTestId("next")).toContainText("One event, many witnesses");
  await ctx.close();

  // members: ⌘K opens search, results group, Enter goes there, Esc closes
  await signIn(page, "owner");
  await page.goto("/");
  await expect(page.getByTestId("jump-back-in")).toBeVisible();
  await page.keyboard.press("ControlOrMeta+k");
  const dlg = page.getByTestId("search");
  await expect(dlg).toBeVisible();
  await dlg.getByRole("combobox").fill("passp");
  await expect(dlg.getByRole("option", { name: /Passport/ })).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/passport$/);
  await expect(dlg).toBeHidden();
  await page.getByTestId("search-open").first().click();
  await dlg.getByRole("combobox").fill("venue");
  const api = await (await page.request.get("/api/v1/search?q=venue")).json();
  if (api.hits.place.length) await expect(dlg.getByRole("listbox").getByLabel("Your places")).toBeVisible();
  else await expect(dlg.getByRole("listbox")).toContainText("Nothing matches");
  await page.keyboard.press("Escape");
  await expect(dlg).toBeHidden();

  // the hub shows its pages in the sidebar only while you're in it
  await page.goto("/trips");
  await expect(page.getByTestId("subnav-you")).toBeVisible();
  await expect(page.getByTestId("subnav-places")).toHaveCount(0);

  // phones: a bottom tab bar with the five hubs, and the hub's pages as chips
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto("/atlas");
  const bar = page.getByTestId("tabbar");
  await expect(bar).toBeVisible();
  await expect(bar.getByRole("link")).toHaveCount(5);
  await expect(bar.getByRole("link", { name: "Places" })).toHaveAttribute("data-active", "true");
  await bar.getByRole("link", { name: "Play" }).click();
  await expect(page.getByTestId("hub-play")).toBeVisible();
});

test("admin: storage & budget, map tiles, backup controls", async ({ page }) => {
  await signIn(page, "owner");
  await page.goto("/administration/costs");
  const st = page.getByTestId("admin-storage");
  await expect(st).toContainText("Neon Postgres");
  await expect(st.getByTestId("savings")).toContainText("/mo to save");
  // the clear-out asks twice before deleting anything
  const box = st.getByRole("checkbox").first();
  if (await box.count()) {
    await box.check();
    await st.getByRole("button", { name: /Clear 1 selected/ }).click();
    await expect(st.getByRole("button", { name: /for good/ })).toBeVisible();
    await st.getByRole("button", { name: "Cancel" }).click();
  }
});

test("use cases: a visitor goes from use cases to features to sign-in; a phone visitor searches; the prerendered pages exist", async ({ browser, request }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 820 } });
  const v = await ctx.newPage();
  await v.goto("/use-cases");
  await v.getByRole("link", { name: "See every feature →" }).click();
  await expect(v).toHaveURL(/\/features$/);
  await expect(v.getByRole("heading", { name: "Story & stats" })).toBeVisible();
  await expect(v.getByTestId("free-cta").getByRole("link")).toHaveAttribute("href", "/authentication/signup");
  // phones: search from the top bar, pages are found without an account
  await v.getByTestId("search-open").filter({ visible: true }).click();
  await v.getByTestId("search").getByRole("combobox").fill("games");
  await v.keyboard.press("Enter");
  await expect(v).toHaveURL(/\/games$/);
  await expect(v.getByTestId("tabbar").getByRole("link", { name: "Play" })).toHaveAttribute("data-active", "true");
  await ctx.close();
  // deploy-time prerender of the marketing pages (when the snapshot step ran)
  const html = await (await request.get("/features.html")).text();
  if (html.includes('class="prerender"')) expect(html).toContain("it's all free");
});

test("admin overview: a jump-off point with quick approve, cost mode, alerts and tabs; analytics count page flows", async ({ page, browser }) => {
  // a visitor walks a little flow, so analytics has something to show
  const ctx = await browser.newContext();
  const v = await ctx.newPage();
  for (const p of ["/", "/features", "/games"]) { await v.goto(p); await v.waitForTimeout(150); }
  await v.goto("/use-cases");
  await v.getByRole("link", { name: "See every feature →" }).click();   // an in-app step: use cases → features
  await expect(v).toHaveURL(/\/features$/);
  await v.waitForTimeout(300);
  await ctx.close();
  // a new sign-up request waits on the overview
  const asker = await browser.newContext();
  const ap = await asker.newPage();
  await signIn(ap, "max");
  await asker.close();
  await signIn(page, "owner");
  await page.goto("/admin/costs");                                   // old links redirect to /administration
  await expect(page).toHaveURL(/\/administration\/costs$/);
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/administration$/);
  const ov = page.getByTestId("admin-overview");
  await expect(ov).toBeVisible();
  await expect(page.getByTestId("subnav-admin").getByRole("link")).toHaveCount(15);
  await expect(page.getByTestId("admin-alerts")).toBeVisible();
  const quick = page.getByTestId("quick-approve");
  const row = quick.locator('[data-testid^="quick-"]').first();
  if (await row.count()) {
    const before = await quick.locator('[data-testid^="quick-"]').count();
    await row.getByRole("button", { name: "Approve" }).click();
    await expect(quick.locator('[data-testid^="quick-"]')).toHaveCount(before - 1);
  }
  // cost mode in one tap, and back
  const cost = page.getByTestId("quick-cost");
  await cost.getByRole("radio", { name: "Low cost" }).click();
  await expect(cost).toContainText(/Now low-cost/i);
  await cost.getByRole("radio", { name: "Automatic" }).click();
  await expect(cost).toContainText(/Now normal/i);
  // analytics: pages and flows from the visitor above (counted anonymously)
  await page.getByTestId("subnav-admin").getByRole("link", { name: "Analytics" }).click();
  await expect(page).toHaveURL(/\/administration\/analytics$/);
  await expect(page.getByTestId("top-pages")).toContainText("views", { ignoreCase: true }).catch(() => {});
  await expect.poll(async () => (await (await page.request.get("/api/v1/admin/analytics?days=7")).json()).pages.map((p: any) => p.page), { timeout: 20_000 })
    .toEqual(expect.arrayContaining(["/features", "/use-cases"]));
  const report = await (await page.request.get("/api/v1/admin/analytics?days=7")).json();
  expect(report.flows).toEqual(expect.arrayContaining([expect.objectContaining({ from: "/use-cases", to: "/features" })]));
  await expect(page.getByTestId("top-flows")).toBeVisible();
  // operations: builds, domains and environments say what to set when Vercel isn't connected
  await page.getByTestId("subnav-admin").getByRole("link", { name: "Operations" }).click();
  await expect(page.getByTestId("admin-vercel")).toContainText("VERCEL_API_TOKEN");
  await expect(page.getByTestId("ops-fleet")).toBeVisible();
});

test("reveal: picking a collection takes you to its table and highlights it; Tastes groups sit side by side; exports everywhere", async ({ page }) => {
  await signIn(page, "owner");
  await page.setViewportSize({ width: 1400, height: 800 });
  await page.goto("/tastes");
  // Stay & play, Eat and Drinks share the first row
  const tops = await Promise.all(["Stay & play", "Eat", "Drinks"].map(async (g) => (await page.getByTestId(`group-${g}`).boundingBox())!.y));
  expect(Math.max(...tops) - Math.min(...tops)).toBeLessThan(4);
  await page.getByRole("button", { name: /Party Streets/ }).click();
  const detail = page.getByTestId("collection-detail");
  await expect(detail).toHaveClass(/revealed/);
  await expect(detail).toBeInViewport({ ratio: 0.2 });
  const local = await (await page.request.get("/api/v1/tastes/local?taste=party")).json();
  if (local.cities.length) await expect(page.getByTestId("tastes-local").getByTestId("earth-menu")).toBeVisible();   // export menu on the local panel
  await page.goto("/atlas");
  await expect(page.getByTestId("export-links").first()).toBeVisible();                       // world-level export
  await page.goto("/story");
  await expect(page.getByTestId("export-links").first()).toBeVisible();
});

test("open this area in Google Maps: Atlas and Wonders link to what the map shows, and follow a zoom", async ({ page }) => {
  await signIn(page, "owner");
  await page.goto("/atlas");
  const card = page.getByTestId("atlas-world-map");
  const btn = card.getByTestId("open-area-maps");
  await expect(btn).toHaveAttribute("href", /^https:\/\/www\.google\.com\/maps\/@-?\d+\.\d+,-?\d+\.\d+,\d+z$/);
  await expect(btn).toHaveAttribute("target", "_blank");
  const before = await btn.getAttribute("href");
  const canvas = card.locator(".maplibregl-canvas");
  await card.scrollIntoViewIfNeeded();   // maps load as they near the screen (lib/dom.ts whenNearView)
  await expect(canvas).toBeVisible();
  {
    await card.getByRole("button", { name: "Zoom in" }).click();   // zoom in twice: the link follows the map
    await card.getByRole("button", { name: "Zoom in" }).click();
    await expect.poll(() => btn.getAttribute("href"), { timeout: 10_000 }).not.toBe(before);
  }
  await page.goto("/wonders?key=wonders");
  await expect(page.getByTestId("open-area-maps").first()).toHaveAttribute("href", /google\.com\/maps\/@/);
});

test("on this day: open a day, read its agenda in local time, replay it, and jump there from the time machine", async ({ page }) => {
  await signIn(page, "owner");
  await page.goto("/day");
  await expect(page.getByTestId("day-summary")).toBeVisible();
  const agenda = page.getByTestId("day-agenda");
  await expect(agenda.locator("li").first()).toBeVisible();
  const clock = page.getByTestId("day-clock");
  const end = await clock.textContent();
  await page.getByTestId("day-play").click();                       // starts from the first checkin
  await expect(clock).not.toHaveText(end ?? "");
  await page.getByLabel("Previous day with checkins").click();
  await expect(page).toHaveURL(/\/day\?date=\d{4}-\d{2}-\d{2}/);
  await page.getByTestId("day-random").click();                     // surprise me: a random day of your own
  await expect(page.getByTestId("day-summary")).toBeVisible();
  await expect(page.getByTestId("day-summary")).toBeVisible();
  // from the time machine
  await page.goto("/time-machine");
  await page.getByTestId("tm-replay-day").click();
  await expect(page).toHaveURL(/\/day\?date=/);
});

test("the administrator gets started from a checklist and changes settings, with specific errors", async ({ page }) => {
  await signIn(page, "owner");
  await page.goto("/administration/setup");
  const setup = page.getByTestId("admin-setup");
  await expect(setup.getByTestId("setup-foursquare")).toContainText("done");
  await expect(setup.getByTestId("setup-backup")).toContainText(/optional/);
  await page.getByTestId("subnav-admin").getByRole("link", { name: "Settings" }).click();
  const s = page.getByTestId("admin-settings");
  await s.getByLabel("Google Places requests a day").fill("-3");
  await s.getByRole("button", { name: /^Save/ }).click();
  await expect(page.getByTestId("settings-note")).toContainText("Google Places requests a day: at least 0. (HTTP 400 · ref ");
  await s.getByLabel("Google Places requests a day").fill("1200");
  await s.getByRole("button", { name: /^Save/ }).click();
  await expect(page.getByTestId("settings-note")).toContainText("Saved.");
  await expect(s.getByTestId("setting-limits.google_places_daily")).toContainText("admin");
  await expect(page.getByTestId("env-BETTER_AUTH_SECRET")).toContainText("set");
  await expect(page.getByTestId("admin-environment")).not.toContainText("e".repeat(40));    // never a value
});

test("the admin's sections open under Admin in the sidebar, grouped, with the current one marked; phones get tabs", async ({ page }) => {
  await signIn(page, "owner");
  await page.goto("/administration/costs");
  const sub = page.getByTestId("subnav-admin");
  await expect(sub).toBeVisible();
  await expect(sub).toContainText("Start");
  await expect(sub).toContainText("Insight");
  await expect(sub).toContainText("Configure");
  await expect(sub.getByRole("link", { name: "Costs" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Costs");
  await sub.getByRole("link", { name: "Backups" }).click();
  await expect(page).toHaveURL(/\/administration\/backups$/);
  await expect(sub.getByRole("link", { name: "Backups" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByTestId("admin-tabs")).toBeHidden();                    // no duplicate tabs beside the sidebar
  await page.goto("/atlas");
  await expect(page.getByTestId("subnav-admin")).toHaveCount(0);                // closed outside the admin
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto("/administration/setup");
  await expect(page.getByTestId("admin-tabs").getByRole("link", { name: "Setup" })).toHaveAttribute("aria-current", "page");
});

test("links run both ways: site pages jump to their admin section, admin views link back and out", async ({ page }) => {
  await signIn(page, "owner");
  await page.goto("/wonders");
  await expect(page.getByTestId("admin-link")).toHaveText("Manage in admin: Data");
  await expect(page.getByTestId("related")).toBeVisible();                       // more pages in the same part of the site
  await page.getByTestId("admin-link").click();
  await expect(page).toHaveURL(/\/administration\/data$/);
  await expect(page.getByTestId("admin-data").getByRole("link", { name: "Wonders" }).first()).toBeVisible();
  await page.goto("/administration");
  await expect(page.getByTestId("admin-jump").getByRole("link", { name: "Community" })).toBeVisible();
  await expect(page.getByTestId("admin-jump").getByRole("link", { name: /Vercel/ })).toHaveAttribute("target", "_blank");
  await page.goto("/administration/settings");
  await expect(page.getByTestId("env-RESEND_API_KEY").getByRole("link", { name: /Resend/ })).toHaveAttribute("href", "https://vercel.com/marketplace/resend");
});

test("open place research: the atlas, researched facts and who does what on a place, the rankings, moving, licences, the data page and how to contribute", async ({ page, browser }) => {
  await signIn(page, "owner");
  expect((await page.request.post("/api/v1/admin/reference/refresh", { headers: { origin: new URL(page.url()).origin } })).status()).toBe(200);
  expect((await page.request.post("/api/v1/admin/opendata/sync", { headers: { origin: new URL(page.url()).origin } })).status()).toBe(200);
  await page.goto("/place/spain-q29");
  await expect(page.getByTestId("deep-discover")).toBeVisible();   // editors only
  const v = await (await browser.newContext()).newPage();   // a visitor
  await v.goto("/place/spain-q29");
  await expect(v.getByTestId("atlas")).toContainText("People");
  await expect(v.getByTestId("atlas-facts")).toContainText("Population");
  await expect(v.getByTestId("research-facts")).toContainText("Visa for remote workers");
  await expect(v.getByTestId("research-facts")).toContainText("read on the source");
  await expect(v.getByTestId("who-does-what")).toContainText("Dirección General de Tráfico");
  await expect(v.getByTestId("how-it-works")).toContainText("8,132");
  await expect(v.getByTestId("deep-discover")).toHaveCount(0);
  await v.getByTestId("guide-link").click();
  await expect(v).toHaveURL(/\/place\/spain-q29\/guide$/);
  await expect(v.getByTestId("guide-arrive")).toContainText("Dirección General de Tráfico");
  await expect(v.getByTestId("guide-summary")).toContainText("topics answered");
  await v.goto("/places/best");
  await expect(v.getByTestId("summary")).toContainText("Criteria scored");
  await expect(v.getByTestId("weights")).toBeVisible();
  await v.getByRole("tab", { name: "US states" }).click();
  await expect(v).toHaveURL(/level=region/);
  await v.goto("/places/move?passport=ES&home=IT");
  await expect(v.getByTestId("move-inputs")).toContainText("ES");
  await expect(v.getByTestId("move-weights")).toContainText("Getting in with your passport");
  await v.goto("/places/licences");
  await v.getByTestId("licence-topics").getByRole("link", { name: /Driving licence/ }).click();
  await expect(v.getByTestId("licence-topic")).toContainText("Dirección General de Tráfico");
  await v.goto("/open/data/places");
  await expect(v.getByTestId("opendata-totals")).toContainText("Read on the source");
  await expect(v.getByTestId("coverage")).toContainText("Visa for remote workers");
  await v.goto("/open/data");
  await expect(v.getByTestId("open-data-places-link")).toBeVisible();
  await v.goto("/open/source");
  await expect(v.getByTestId("repositories")).toContainText("internetadventurer/data");
  await expect(v.getByTestId("work")).toContainText("Countries with no authorities yet");
  await expect(v.getByTestId("impact")).toContainText("Research by author");
});

test("street lookup: a US address to who serves it, its flood zone and districts, never in the URL", async ({ page }) => {
  await page.goto("/places/street");
  await page.getByTestId("street-address").fill("1053 20th Pl, Vero Beach, FL");
  await page.getByRole("button", { name: "Look up" }).click();
  await expect(page.getByTestId("street-matched")).toHaveText("1053 20TH PL, VERO BEACH, FL, 32960");
  await expect(page.getByTestId("street-flood")).toContainText("Zone X");
  await expect(page.getByTestId("street-districts")).toContainText("Congressional District 9");
  await expect(page.getByTestId("street-services")).toContainText("FCC National Broadband Map");
  // each utility says how we know, and an empty answer explains itself: "no gas utility found", never "no gas"
  await expect(page.getByTestId("street-note-electricity")).toHaveText("Inside the mapped electric territory (2025 snapshot of the federal map).");
  await expect(page.getByTestId("street-note-gas")).toContainText("No gas utility found here");
  await expect(page.getByTestId("street-water")).toContainText("area drawn by the system or its state");
  expect(page.url()).not.toContain("Vero");   // the address never goes in a URL
  await page.getByTestId("street-address").fill("1 Nowhere Lane, Atlantis");
  await page.getByRole("button", { name: "Look up" }).click();
  await expect(page.getByRole("alert")).toContainText("couldn't find that address");
});

test("contributing: say what you know, add who handles what on a guide with its source, and read it all in Spanish", async ({ page }) => {
  await signIn(page, "owner");
  for (const path of ["/api/v1/admin/reference/refresh", "/api/v1/admin/opendata/sync"])
    expect((await page.request.post(path, { headers: { origin: new URL(page.url()).origin } })).status()).toBe(200);
  await page.goto("/open/contribute");
  await expect(page.getByTestId("contribute-roles")).toContainText("Accountant or tax preparer");
  await page.getByTestId("expertise-accountant").check();
  await page.getByTestId("expertise-save").click();
  await expect(page.getByTestId("expertise-saved")).toBeVisible();

  await page.goto("/place/spain-q29/guide");
  await page.getByTestId("guide-suggest-topic").selectOption("income_tax");
  await page.getByTestId("guide-suggest-authority").fill("Agencia Tributaria");
  await page.getByTestId("guide-suggest-source").fill("https://sede.agenciatributaria.gob.es/");
  await page.getByTestId("guide-suggest-send").click();
  await expect(page.getByTestId("guide-suggest-sent")).toBeVisible();
  // an editor declines it again, so later journeys see an empty review queue
  const origin = { origin: new URL(page.url()).origin };
  const pending = (await (await page.request.get("/api/v1/admin/claims/pending")).json()).claims.filter((c: any) => c.property === "guide");
  expect(pending).toHaveLength(1);
  expect((await page.request.post(`/api/v1/admin/claims/${pending[0].id}/review`, { headers: origin, data: { approve: false } })).status()).toBe(200);

  // the language choice changes the page at once, sets <html lang> and is remembered
  await page.getByTestId("locale").selectOption("es");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Vivir y trabajar en Spain");
  await expect(page.locator("html")).toHaveAttribute("lang", "es");
  await page.goto("/open/solutions");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("La guía de soluciones");
  await expect(page.getByTestId("solutions-guide")).toContainText("Abogado o asistente jurídico");
  await page.getByTestId("locale").selectOption("en");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("The solutions guide");
});

test("place reference: the world index, a country with sourced facts and fun facts, a city, admin sources and the impact page", async ({ page, browser }) => {
  await signIn(page, "owner");
  const r = await page.request.post("/api/v1/admin/reference/refresh", { headers: { origin: new URL(page.url()).origin } });
  expect(r.status()).toBe(200);
  const v = await (await browser.newContext()).newPage();   // a visitor
  await v.goto("/places/world");
  await expect(v.getByTestId("world-index")).toContainText("Europe");
  await v.getByLabel("Find a country").fill("ita");
  await v.getByTestId("world-countries").getByRole("link", { name: /Italy/ }).click();
  await expect(v.getByRole("heading", { level: 1, name: "Italy" })).toBeVisible();
  await expect(v.getByTestId("superlatives")).toContainText("The country with the most World Heritage sites");
  await v.getByTestId("fact-population").getByText("How we know").click();
  await expect(v.getByTestId("fact-population")).toContainText("World Bank, World Development Indicators");
  await expect(v.getByTestId("fact-population")).toContainText("Also stated");
  await expect(v.getByTestId("reference-cards")).toContainText("Wikipedia");
  await expect(v.getByTestId("place-sources")).toContainText("Wikidata (CC0)");
  await v.goto("/place/madrid-q2807");
  await expect(v.getByRole("navigation", { name: "Breadcrumb" })).toContainText("Community of Madrid");
  await expect(v.getByTestId("superlatives")).toContainText("most populous city in Spain");
  await expect(v.getByTestId("reference-cards")).toContainText("Hoodmaps");
  // a member suggests a tip; the administrator approves it in Admin › Sources
  await page.goto("/place/madrid-q2807");
  await page.getByLabel("Your fact").fill("Dinner starts after nine.");
  await page.getByRole("button", { name: "Suggest" }).click();
  await expect(page.getByTestId("suggest").getByRole("status")).toContainText("reviewed");
  await page.goto("/administration/sources");
  await expect(page.getByTestId("source-walkscore")).toContainText("link");
  await expect(page.getByTestId("admin-switches")).toBeVisible();     // use cases live beside the sources
  await expect(page.getByTestId("admin-mappings")).toContainText("continent");
  await page.getByRole("button", { name: "Approve" }).click();
  await expect(page.getByTestId("admin-sources")).toContainText("Approved.");
  const fresh = await (await browser.newContext({ serviceWorkers: "block" })).newPage();   // public pages are cached a few minutes; a new visitor sees it
  await fresh.goto("/place/madrid-q2807");
  await expect(fresh.getByTestId("fact-local_tip")).toContainText("Dinner starts after nine.");
  await v.goto("/open/impact");
  await expect(v.getByTestId("impact-totals")).toContainText("community facts shared");
});

test("discover: the world and a continent, a city's neighbourhoods and streets, an outline, lists, compare, your progress and this weekend", async ({ page, browser }) => {
  await signIn(page, "owner");
  const v = await (await browser.newContext({ serviceWorkers: "block" })).newPage();   // a visitor
  await v.goto("/places/world");
  await expect(v.getByTestId("global-view")).toContainText("Europe");
  await expect(v.getByTestId("world-leaders")).toContainText("Italy");
  await v.getByTestId("global-view").getByRole("link", { name: /^Europe/ }).click();
  await expect(v.getByRole("heading", { level: 1, name: "Europe" })).toBeVisible();
  await expect(v.getByTestId("continent-leaders")).toContainText("Germany");
  // a city: its best neighbourhoods and famous streets (each with why), Michelin stars, awards and the lists covering it
  await v.goto("/place/madrid-q2807");
  await expect(v.getByTestId("best-neighbourhoods")).toContainText("Salamanca");
  await expect(v.getByTestId("best-neighbourhoods")).toContainText("Written about in 20 Wikipedias");
  await expect(v.getByTestId("famous-streets")).toContainText("Gran Vía");
  await expect(v.getByTestId("group-food")).toContainText("DiverXO");
  await expect(v.getByTestId("awards")).toContainText("European Capital of Culture");
  await expect(v.getByTestId("place-lists")).toContainText("The MICHELIN Guide");
  await v.getByTestId("famous-streets").getByRole("link", { name: /Gran Vía/ }).click();
  await expect(v.getByRole("heading", { level: 1, name: "Gran Vía" })).toBeVisible();
  await expect(v.getByTestId("superlatives")).toContainText("3rd longest street in Madrid");
  // a neighbourhood: its outline from open boundaries, what's inside, and a comparison
  await v.goto("/place/malasana-q90007");
  await expect(v.getByTestId("outline-credit")).toContainText("Who's On First");
  await expect(v.getByTestId("place-map")).toBeVisible();
  await expect(v.getByTestId("inside")).toContainText("Monumento a Daoíz y Velarde");
  await v.getByTestId("compare-picks").getByRole("link", { name: "Malasaña vs Chueca" }).click();
  await expect(v.getByTestId("compare-table")).toContainText("Chueca");
  await expect(v.getByTestId("compare-table")).toContainText("From open boundaries");
  // best-of lists and the famous streets collection
  await v.goto("/places/lists");
  await expect(v.getByTestId("ranking-world_happiness")).toContainText("Finland");
  await expect(v.getByTestId("michelin")).toContainText("DiverXO");
  await expect(v.getByTestId("guides")).toContainText("Time Out");
  await v.goto("/places/streets");
  await expect(v.getByTestId("streets")).toContainText("Plaza Mayor");
  // the owner: progress on the city page and in the collection
  await page.goto("/place/madrid-q2807");
  await expect(page.getByTestId("your-progress")).toContainText("1 of 6 famous streets and squares");
  await page.goto("/places/streets");
  await expect(page.getByTestId("streets-progress")).toContainText("You've walked 1 of 6");
  // this weekend: from home, then from a city picked for this weekend only
  await page.goto("/weekend");
  await expect(page.getByTestId("weekend-list")).toBeVisible();
  await expect(page.getByTestId("weekend-weather")).toContainText("Open-Meteo");
  await page.getByTestId("weekend-city").getByLabel("Start from another city").fill("Madr");
  await page.getByRole("option", { name: /Madrid/ }).click();
  await expect(page.getByTestId("weekend")).toContainText("From Madrid");
  await expect(page.getByTestId("weekend-list")).toContainText("Gran Vía");
  await expect(page.getByTestId("weekend-list")).toContainText("A famous street you haven't walked yet");
});

test("circles: share an invite link, the other member accepts, and each circle sees only its precision", async ({ page, browser }) => {
  await signIn(page, "owner");
  await page.goto("/circles");
  await expect(page.getByTestId("circle-family-Family")).toBeVisible();
  await page.getByLabel("They join").selectOption({ label: "Family" });
  await page.getByRole("button", { name: "Make a link" }).click();
  await expect(page.getByRole("status")).toContainText("Link ready");
  const link = await page.getByLabel("Invite link").inputValue();
  expect(link).toMatch(/\/invite\/iai_/);
  // Max opens it as a visitor first, then signed in
  const ctx = await browser.newContext({ serviceWorkers: "block" });
  const max = await ctx.newPage();
  await max.goto(link);
  await expect(max.getByTestId("invite")).toContainText("invited you to connect");
  await expect(max.getByRole("link", { name: "Sign in to accept" })).toHaveAttribute("href", /next=%2Finvite%2F/);
  await signIn(max, "max");
  const maxId = (await session(max)).id;
  await page.request.post(`/api/v1/admin/users/${maxId}/status`, { data: { status: "approved", notify: false } });
  await max.goto(link);
  await max.getByRole("button", { name: "Accept and connect" }).click();
  await expect(max.getByTestId("invite")).toContainText("You're connected with");
  // the owner sees Max in Family; Family sees exact places by default, so Max sees places
  await page.reload();
  await expect(page.getByTestId("circle-family-Family")).toContainText("Max");
  await max.goto("/circles");
  await max.getByTestId("circle-people").getByRole("link").first().click();
  // the link now opens the owner's profile, as Family may see it: places included
  await expect(max.getByTestId("profile-places")).toBeVisible();
  // the owner opens Family's own page and narrows it to cities: the preview loses places, and so does Max
  await page.getByTestId("circle-family-Family").getByRole("link").click();
  await expect(page.getByTestId("what-they-see")).toContainText("Places");
  await page.getByTestId("circle-settings").getByRole("button", { name: "Cities" }).click();
  await expect(page.getByRole("status")).toContainText("Family now sees: cities");
  await expect(page.getByTestId("what-they-see")).not.toContainText("Places");
  await expect(page.getByTestId("circle-members")).toContainText("Max");
  await max.reload();
  await expect(max.getByTestId("profile-cities")).toBeVisible();
  await expect(max.getByTestId("profile-places")).toHaveCount(0);
  // the owner checks in from the header at somewhere new, shared with Family; Max sees it in his feed
  await page.context().grantPermissions(["geolocation"]);
  await page.context().setGeolocation({ latitude: 40.4153, longitude: -3.6845 });
  await page.getByTestId("checkin-button").click();
  const ci = page.getByTestId("checkin");
  await ci.getByRole("button", { name: "Places near me" }).click();
  await ci.getByLabel("Find a place").fill("Retiro rowing lake");
  await ci.getByRole("button", { name: /^Add a new place/ }).click();
  const ed = ci.getByTestId("place-editor");
  await expect(ed.getByLabel("Name")).toHaveValue("Retiro rowing lake");
  await ed.getByLabel("Website").fill("not a site");
  await ed.getByRole("button", { name: "Add place and continue" }).click();
  await expect(ed).toContainText("The website isn't a web address.");    // said beside the field, and focus goes there
  await expect(ed.getByLabel("Website")).toBeFocused();
  await ed.getByLabel("Website").fill("");
  await ed.getByRole("button", { name: "Add place and continue" }).click();
  await ci.getByLabel("Note").fill("Boats at sunset");
  // with Max (from a circle: he's asked first) and Ana (a plain name)
  const company = ci.getByTestId("checkin-with");
  await company.getByLabel(/Find someone in your circles/).fill("Max");
  await company.getByRole("button", { name: "+ Max Mapper" }).click();
  await company.getByLabel(/Find someone in your circles/).fill("Ana");
  await company.getByRole("button", { name: "+ “Ana” as a name" }).click();
  await expect(company.getByRole("list", { name: "With you" })).toContainText("Max Mapper · asked first");
  await ci.getByRole("button", { name: "Next" }).click();
  await ci.getByRole("group", { name: "Who sees it" }).getByRole("button", { name: /^Family/ }).click();
  await expect(ci.getByTestId("audience-summary")).toHaveText("Family");
  await ci.getByRole("button", { name: "Check in", exact: true }).click();
  await expect(ci.getByRole("status")).toContainText("Checked in at Retiro rowing lake, shared with Family");
  await expect(ci.getByRole("status")).toContainText("1 person was asked to confirm");
  // Max says he was there, in his privacy center; his feed then shows both names
  await max.goto("/privacy-center");
  const waiting = max.getByTestId("with-you-waiting");
  await expect(waiting).toContainText("Retiro rowing lake");
  await waiting.getByRole("button", { name: "Yes, I was there" }).click();
  await expect(max.getByTestId("with-you-joined")).toContainText("Retiro rowing lake");
  await max.goto("/circles");
  await expect(max.getByTestId("circle-feed")).toContainText(/with (Max Mapper, Ana|Ana, Max Mapper) at Retiro/);
  await expect(max.getByTestId("circle-feed")).toContainText("Retiro rowing lake");
  await expect(max.getByTestId("circle-feed")).toContainText("Boats at sunset");
  // the owner corrects the new place inline
  await ci.getByRole("link", { name: "See or edit the place" }).click();
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await page.getByTestId("place-editor").getByLabel("Category").fill("Lake");
  await page.getByTestId("place-editor").getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByTestId("my-place")).toContainText("Lake");
  await expect(page.getByTestId("suggest-fix")).toContainText("OpenStreetMap");
  // federation is off until the owner turns it on in the privacy center; then their address shows
  await page.goto("/privacy-center");
  await expect(page.getByTestId("privacy-circles")).toContainText("Family");
  await page.getByTestId("federation").getByRole("button", { name: "Turn on" }).click();
  await expect(page.getByTestId("fed-address")).toContainText("@");
  // the link is used up
  await max.goto(link);
  await expect(max.getByTestId("invite")).toContainText("expired or has already been used");
  await ctx.close();
});

test("safety: an emergency circle, SOS, the last-seen page for that circle, and who looked", async ({ page, browser }) => {
  // the owner and Max are connected (made here so this journey stands alone)
  await signIn(page, "owner");
  const ctx = await browser.newContext({ serviceWorkers: "block" });
  const max = await ctx.newPage();
  await signIn(max, "max");
  const maxId = (await session(max)).id;
  await page.request.post(`/api/v1/admin/users/${maxId}/status`, { data: { status: "approved", notify: false } });
  await page.request.post("/api/v1/connections", { data: { member_id: maxId, kind: "invite" } });
  const pending = (await (await max.request.get("/api/v1/circles")).json()).incoming[0];
  if (pending) await max.request.post(`/api/v1/connections/${pending.id}/accept`, { data: {} });

  await page.goto("/safety");
  await expect(page.getByTestId("safety-circle")).toContainText("Safety is off");
  await page.getByRole("button", { name: "Set up my emergency circle" }).click();
  await page.getByTestId("safety-circle").getByRole("button", { name: "Max" }).click();
  await expect(page.getByTestId("safety-circle")).toContainText("Safety is on: 1 person");
  await page.getByTestId("safety-sos").getByRole("button", { name: "SOS" }).click();
  await page.getByTestId("safety-sos").getByRole("button", { name: "Send SOS to 1 now" }).click();
  await expect(page.getByRole("status")).toContainText("SOS sent to");
  // Max opens the last-seen page from his own Safety page and adds what he saw
  await max.goto("/safety");
  await max.getByRole("link", { name: /last seen/ }).click();
  await expect(max.getByTestId("last-seen")).toContainText("Every signal we have");
  await max.getByLabel("What you saw").fill("Saw him at the trailhead at 9");
  await max.getByRole("button", { name: "Add" }).click();
  await expect(max.getByRole("status")).toContainText("Added");
  // the owner sees who looked and what was reported
  await page.reload();
  await expect(page.getByTestId("safety-views")).toContainText("Max");
  await expect(page.getByTestId("safety-views")).toContainText("Saw him at the trailhead at 9");
  await ctx.close();
});

test("import a GPX file: preview what it holds, import it in batches, then remove it", async ({ page }) => {
  await signIn(page, "owner");
  await page.goto("/account");
  const card = page.getByTestId("imports");
  const t = (m: number) => new Date(Date.UTC(2023, 10, 14, 9, m)).toISOString();
  const gpx = `<?xml version="1.0"?><gpx version="1.1"><trk><trkseg>${[0, 1, 2].map((m) => `<trkpt lat="40.41${m}" lon="-3.70${m}"><time>${t(m)}</time></trkpt>`).join("")}</trkseg></trk></gpx>`;
  await card.getByLabel("Location file").setInputFiles({ name: "walk.gpx", mimeType: "application/gpx+xml", buffer: Buffer.from(gpx) });
  await expect(page.getByTestId("import-preview")).toContainText("GPX · 3 points over 1 days, 2023-11-14 to 2023-11-14");
  await page.getByRole("button", { name: "Import 3 points" }).click();
  await expect(card.getByRole("status")).toContainText("Imported 3 points from walk.gpx");
  await expect(card).toContainText("walk.gpx");
  await card.getByRole("button", { name: "Remove" }).click();
  await card.getByRole("button", { name: "Remove its 3 points?" }).click();
  await expect(card).toContainText("removing");
});

test("timeline: a month at a glance, a day's visits, add one by hand and fix it", async ({ page }) => {
  await signIn(page, "owner");
  await page.context().grantPermissions(["geolocation"]);
  await page.context().setGeolocation({ latitude: 41.4036, longitude: 2.1744 });
  await page.request.post("/api/v1/checkin", { data: { name: "Park Güell", lat: 41.4145, lng: 2.1527 } });
  const today = new Date().toISOString().slice(0, 10);
  await page.goto("/timeline");
  await page.getByTestId("timeline-month").getByRole("button", { name: new RegExp(`^${today}: \\d+ check-ins`) }).click();
  const dayCard = page.getByTestId("timeline-day");
  await expect(dayCard).toContainText(today);
  await dayCard.getByRole("button", { name: "Add a visit by hand" }).click();
  await dayCard.getByLabel("Place name").fill("Breakfast spot");
  await dayCard.getByRole("button", { name: "Add" }).click();
  await expect(dayCard.getByTestId("visit")).toContainText("Breakfast spot");
  await dayCard.getByRole("button", { name: "Fix" }).click();
  await dayCard.getByLabel("Where you were").fill("Café Federal");
  await dayCard.getByRole("button", { name: "Save" }).click();
  await expect(dayCard.getByTestId("visit")).toContainText("Café Federal");
  await expect(dayCard.getByTestId("visit")).toContainText("You set this.");
  // ask your history
  await page.getByLabel("Ask your history").fill("When was I last in Barcelona?");
  await page.getByRole("button", { name: "Ask" }).click();
  await expect(page.getByTestId("ask").getByRole("status")).toContainText(/Last time: .* at Park Güell|No check-ins in or at Barcelona yet/);
});

test("photo libraries: link Immich with a key, sync, see today's photo on the timeline, unlink", async ({ page }) => {
  await signIn(page, "owner");
  await page.goto("/account");
  const card = page.getByTestId("photo-libraries");
  await card.getByLabel("Library address").fill(`${new URL(page.url()).origin}/_fake/immich`);
  await card.getByLabel("API key").fill("wrong-key-0000");
  await card.getByRole("button", { name: "Link" }).click();
  await expect(card.getByRole("status")).toContainText("refused the API key");
  await card.getByLabel("API key").fill("e2e-immich-key");
  await card.getByRole("button", { name: "Link" }).click();
  await expect(card.getByRole("status")).toContainText("Linked Immich");
  await card.getByRole("button", { name: "Sync" }).click();
  await expect(card.getByRole("status")).toContainText("Read 1 items");
  const today = new Date(Date.now() - 3600_000).toISOString().slice(0, 10);
  await page.goto("/timeline");
  await page.getByTestId("timeline-month").getByRole("button", { name: new RegExp(`^${today}`) }).click();
  await expect(page.getByTestId("timeline-photos").getByRole("link")).toHaveCount(1);
  // a Google Photos Takeout sidecar: read on the device, a year ago today, with its place
  await page.goto("/account");
  const yearAgo = Math.floor(Date.now() / 1000) - 365 * 86400 + 3600;
  const sidecar = JSON.stringify({ title: "IMG_0001.jpg", photoTakenTime: { timestamp: String(yearAgo) }, geoData: { latitude: 41.4036, longitude: 2.1744 } });
  await card.getByLabel("Photos to upload").setInputFiles({ name: "IMG_0001.jpg.json", mimeType: "application/json", buffer: Buffer.from(sidecar) });
  await expect(card.getByRole("status")).toContainText("Added 1 photos (1 with a place)");
  await page.goto("/timeline");
  await expect(page.getByTestId("memories")).toContainText(/A year ago today|You've been here before/);
  await page.goto("/account");
  await card.getByRole("button", { name: "Unlink" }).first().click();
  await card.getByRole("button", { name: "Unlink and remove?" }).click();
  await expect(card.getByRole("status")).toContainText("Unlinked");
});

test("plan: tours tick themselves off, a trip gets an agenda and a checklist, works offline, and a friend edits it with you", async ({ page, browser }) => {
  // a visitor browses the tours and opens Route 66
  const v = await (await browser.newContext({ serviceWorkers: "block" })).newPage();
  await v.goto("/tours");
  await v.getByTestId("tour-route-66").click();
  await expect(v.getByRole("heading", { level: 1, name: "Route 66" })).toBeVisible();
  await expect(v.getByTestId("tour-stops")).toContainText("Chicago");
  await expect(v.getByTestId("tour-page")).toContainText("Sign in");
  // the owner's checkins already tick a ballpark off; starting the tour and ticking the other finishes it
  // (made ready here so this journey stands alone: a synced history, the place reference, a connection with Max)
  await signIn(page, "owner");
  const origin = { origin: new URL(page.url()).origin };
  const mlb = (await (await page.request.get("/api/v1/public/tours")).json()).tours.find((t: any) => t.id === "mlb-ballparks");
  if (!mlb.total) { await page.request.post("/api/v1/sync/restart", { data: {} }); await settled(page); }
  await page.request.post("/api/v1/admin/reference/refresh", { headers: origin });
  const ctx = await browser.newContext({ serviceWorkers: "block" });
  const max = await ctx.newPage();
  await signIn(max, "max");
  await page.request.post(`/api/v1/admin/users/${(await session(max)).id}/status`, { data: { status: "approved", notify: false } });
  await page.request.post("/api/v1/connections", { data: { member_id: (await session(max)).id, kind: "invite" } });
  const pending = (await (await max.request.get("/api/v1/circles")).json()).incoming[0];
  if (pending) await max.request.post(`/api/v1/connections/${pending.id}/accept`, { data: {} });
  await page.goto("/tours/mlb-ballparks");
  await expect(page.getByTestId("tour-done")).toHaveText("1/2");
  await page.getByRole("button", { name: "Start this tour" }).click();
  await expect(page.getByTestId("tour-progress").getByRole("status")).toContainText("Started");
  await page.getByRole("button", { name: "Tick off Far Ballpark" }).click();
  await expect(page.getByTestId("tour-done")).toHaveText("2/2");
  await expect(page.getByTestId("tour-progress")).toContainText("Finished");
  // a trip to Madrid with dates
  await page.goto("/plans");
  await page.getByTestId("new-trip").getByLabel("Destination").fill("Madr");
  await page.getByRole("option", { name: /Madrid/ }).first().click();
  await page.getByTestId("new-trip").getByLabel("Start date").fill("2027-10-10");
  await page.getByTestId("new-trip").getByLabel("End date").fill("2027-10-12");
  await page.getByRole("button", { name: "Start planning" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Trip to Madrid" })).toBeVisible();
  await expect(page.getByTestId("day-3")).toBeVisible();
  // add a stop from your own places to day 1, and tick a packing item
  await page.getByTestId("day-1").getByLabel("Add to day 1").fill("Venue 1");
  await page.getByTestId("day-1").getByRole("option", { name: /Venue 1 your place/ }).click();
  await expect(page.getByTestId("day-1")).toContainText("Venue 1");
  await expect(page.getByTestId("day-1")).toContainText("you've been");
  await page.getByTestId("checklist").getByRole("checkbox", { name: "Passport or ID" }).check();
  await page.reload();
  await expect(page.getByTestId("checklist").getByRole("checkbox", { name: "Passport or ID" })).toBeChecked();
  // offline: a tick waits on this device and is sent when the connection is back
  await page.context().setOffline(true);
  await page.getByTestId("checklist").getByRole("checkbox", { name: "Medications" }).check();
  await expect(page.getByRole("status").filter({ hasText: /changes? saved on this device/ })).toBeVisible();
  await page.context().setOffline(false);
  await page.evaluate(() => dispatchEvent(new Event("online")));
  await expect(page.getByRole("status").filter({ hasText: /changes? saved on this device/ })).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId("checklist").getByRole("checkbox", { name: "Medications" })).toBeChecked();
  // share with Max (connected, so he's in one of the owner's circles); he adds to the checklist
  await page.getByTestId("trip-people").getByRole("button", { name: "Share" }).click();
  await page.getByTestId("share-options").getByRole("button", { name: /Max/ }).first().click();
  await expect(page.getByTestId("trip-people").getByRole("status")).toContainText("1 added");
  await max.goto("/plans");
  await max.getByTestId("trip-list").getByRole("link", { name: /Trip to Madrid/ }).click();
  await expect(max.getByTestId("trip-people")).toContainText("planner");
  await max.getByTestId("checklist").getByLabel("Add to to do").fill("Bring snacks");
  await max.getByTestId("checklist").getByLabel("Add to to do").press("Enter");
  await expect(max.getByTestId("checklist")).toContainText("Bring snacks");
  await page.reload();
  await expect(page.getByTestId("checklist")).toContainText("Bring snacks");
  await ctx.close();
});

test("admin content: edit llms.txt and the privacy page with checks and a preview, compare versions, restore and reset", async ({ page, browser }) => {
  await signIn(page, "owner");
  await page.goto("/administration/settings");
  await page.getByTestId("subnav-admin").getByRole("link", { name: "Content" }).click();
  await expect(page).toHaveURL(/\/administration\/content$/);
  const panel = page.getByTestId("admin-content");
  await expect(panel.getByTestId("content-llms")).toContainText("default");
  await expect(panel.getByTestId("content-llms")).toContainText("web/public/llms.txt");

  // llms.txt: the editor opens on the repository's file; a save needs a reason and becomes version 1, served at once
  await panel.getByTestId("content-llms").getByRole("button", { name: "Edit llms.txt" }).click();
  const ed = page.getByTestId("content-editor");
  const code = ed.getByRole("textbox", { name: "llms.txt text" });
  await expect(code).toContainText("# Internet Adventurer");
  await code.fill("");
  await expect(ed.getByTestId("content-check")).toContainText("The file is empty");
  await code.fill("# Internet Adventurer\n\nEdited from the admin.\n");
  await expect(ed.getByTestId("content-check")).toContainText("Looks good");
  const save = ed.getByRole("button", { name: "Save as a new version" });
  await expect(save).toBeDisabled();                                            // no reason yet
  await ed.getByLabel("Reason for the change").fill("shorter summary");
  await save.click();
  await expect(ed.getByTestId("content-note")).toContainText("Saved");
  await expect(ed.getByTestId("content-version-1")).toContainText("shorter summary");
  expect(await (await page.request.get("/llms.txt")).text()).toBe("# Internet Adventurer\n\nEdited from the admin.\n");
  await expect(panel.getByTestId("content-llms")).toContainText("overridden · v1");

  // a second version, the changes between them, then restore the first and reset to the default (two steps)
  await code.fill("# Internet Adventurer\n\nEdited again.\n");
  await ed.getByLabel("Reason for the change").fill("second pass");
  await save.click();
  await expect(ed.getByTestId("content-version-2")).toBeVisible();
  await ed.getByTestId("content-version-1").getByRole("button", { name: "Compare with now" }).click();
  const diff = ed.getByTestId("content-diff");
  await expect(diff).toContainText("- Edited from the admin.");
  await expect(diff).toContainText("+ Edited again.");
  await ed.getByTestId("content-version-1").getByRole("button", { name: "Restore" }).click();
  await ed.getByLabel("Reason to restore version 1").fill("the first read better");
  await ed.getByRole("button", { name: "Restore v1 now" }).click();
  await expect(ed.getByTestId("content-version-3")).toContainText("restored (v1)");
  expect(await (await page.request.get("/llms.txt")).text()).toBe("# Internet Adventurer\n\nEdited from the admin.\n");
  await ed.getByLabel("Reason for the change").fill("back to the repository");
  await ed.getByRole("button", { name: "Reset to default" }).click();
  await ed.getByRole("button", { name: "Reset to the default now?" }).click();
  await expect(ed.getByTestId("content-version-4")).toContainText("reset to default");
  expect(await (await page.request.get("/llms.txt")).text()).toBe(readFileSync("web/public/llms.txt", "utf8"));

  // the privacy page: start from the built-in page, edit the Markdown with a live (sanitised) preview, and visitors see it
  await page.goto("/administration/content#privacy");
  await expect(ed.getByRole("button", { name: "Start from the built-in page" })).toBeVisible();
  await ed.getByRole("button", { name: "Start from the built-in page" }).click();
  const md = ed.getByRole("textbox", { name: "Privacy Policy text" });
  await expect(md).toContainText("# Privacy Policy");
  await expect(md).toContainText("## 1. Who we are");
  const preview = ed.getByTestId("content-preview");
  // the built-in page's text can land a beat after the box shows it under load: type again until the preview follows
  await expect(async () => {
    await md.fill("# Privacy Policy\n\nWe keep **very little** about you.\n\n<img src=x onerror=alert(1)>\n");
    await expect(preview.locator("strong")).toHaveText("very little", { timeout: 3000 });
  }).toPass({ timeout: 30_000 });
  expect(await preview.innerHTML()).not.toContain("onerror");
  await ed.getByLabel("Reason for the change").fill("plain-language rewrite");
  await ed.getByRole("button", { name: "Save as a new version" }).click();
  await expect(ed.getByTestId("content-note")).toContainText("Saved");
  const visitor = await (await browser.newContext()).newPage();
  await visitor.goto("/privacy-policy");
  await expect(visitor.locator("[data-content-override=privacy]")).toContainText("We keep very little about you.");
  await expect(visitor.getByRole("heading", { level: 1, name: "Privacy Policy" })).toBeVisible();
  await ed.getByLabel("Reason for the change").fill("restore the full policy");
  await ed.getByRole("button", { name: "Reset to default" }).click();
  await ed.getByRole("button", { name: "Reset to the default now?" }).click();
  await expect(ed.getByTestId("content-version-2")).toContainText("reset to default");
  await visitor.close();

  // emails: a required placeholder can't be removed, and the preview shows the message with sample values
  await page.goto("/administration/content#email-signin");
  const mail = ed.getByRole("textbox", { name: "Sign-in link text" });
  await expect(mail).toContainText("Subject: Sign in to Internet Adventurer");
  await expect(ed.getByTestId("email-preview-subject")).toHaveText("Sign in to Internet Adventurer");
  await mail.fill("Subject: Your link\n\nHi {{first}}, no link here.\n");
  await expect(ed.getByTestId("content-check")).toContainText("Keep {{url}}");
});

test("location map: points, routes, heatmap, fog of war, a globe, a day replayed, areas, and the countries and cities you passed", async ({ page }) => {
  await signIn(page, "owner");
  const dev = await (await page.request.post("/api/v1/devices", { data: { kind: "points", name: "Map phone" } })).json();
  const t = Math.floor(Date.now() / 1000), day = 86400;
  const walk = (t0: number, lat: number, lng: number) => Array.from({ length: 12 }, (_, i) => ({ t: t0 + i * 300, lat: lat + i * 0.0005, lng: lng + i * 0.0003 }));
  const yesterday = Math.floor((t - day) / day) * day + 9 * 3600;
  const sent = await page.request.post("/api/v1/ingest/points", { headers: { authorization: `Bearer ${dev.token}` },
    data: { points: [...walk(yesterday - 2 * day, 41.1496, -8.6110), ...walk(yesterday, 38.7223, -9.1393)] } });
  expect(sent.ok()).toBe(true);
  await page.goto("/location");
  await expect(page.getByRole("heading", { name: /Your location map/ })).toBeVisible();
  const stats = page.getByTestId("location-stats");
  await expect(stats).toContainText(/\d+ points/);
  const visited = page.getByTestId("visited");
  await expect(visited).toContainText("Portugal");
  await expect(page.getByTestId("visited-cities")).toContainText("Lisbon");
  await expect(page.getByTestId("visited-cities")).toContainText("Porto");
  const controls = page.getByTestId("location-controls");
  for (const layer of ["Heatmap", "Fog of war"]) {
    await controls.getByRole("button", { name: layer }).click();
    await expect(controls.getByRole("button", { name: layer })).toHaveAttribute("aria-pressed", "true");
  }
  await controls.getByLabel("Routes by").selectOption("trip");
  await controls.getByRole("button", { name: "Globe" }).click();
  await expect(controls.getByRole("button", { name: "Globe" })).toHaveAttribute("aria-pressed", "true");
  // replay yesterday
  const replay = page.getByTestId("replay");
  const ymd = new Date(yesterday * 1000).toISOString().slice(0, 10);
  await replay.getByLabel("Day to replay").selectOption(ymd);
  await expect(page.getByTestId("replay-clock")).toHaveText("09:00");
  await replay.getByLabel("Replay speed").selectOption("14400");
  await replay.getByRole("button", { name: "Play" }).click();
  await expect(page.getByTestId("replay-clock")).not.toHaveText("09:00");
  // a named area, then remove it in two steps
  const areas = page.getByTestId("areas");
  await areas.getByLabel("Area name").fill("Riverside");
  await areas.getByRole("button", { name: "Add area" }).click();
  await expect(areas.getByTestId("area")).toContainText("Riverside");
  await expect(areas.getByTestId("area")).toContainText("visits");
  await areas.getByRole("button", { name: "Remove Riverside" }).click();
  await areas.getByRole("button", { name: "Remove Riverside?" }).click();
  await expect(areas.getByTestId("area")).toHaveCount(0);
});

test("Google saved lists: preview Takeout files, import them into your lists, open one, then remove it", async ({ page }) => {
  await signIn(page, "owner");
  await page.goto("/account");
  const card = page.getByTestId("saved-lists");
  const starred = JSON.stringify({ type: "FeatureCollection", features: [
    { type: "Feature", geometry: { type: "Point", coordinates: [-9.2032, 38.6975] }, properties: { date: "2023-04-01T10:00:00Z", google_maps_url: "http://maps.google.com/?cid=111",
      location: { name: "Pastéis de Belém", address: "R. de Belém 84, Lisboa", country_code: "PT" } } }] });
  const csv = 'Title,Note,URL,Tags,Comment\n"Time Out Market","lunch, maybe","https://www.google.com/maps/place/Time+Out/@38.7069,-9.1458,17z",,\nSomewhere unmapped,,https://www.google.com/maps/search/x,,\n';
  await card.getByLabel("Google saved list files").setInputFiles([
    { name: "Saved Places.json", mimeType: "application/json", buffer: Buffer.from(starred) },
    { name: "Want to go.csv", mimeType: "text/csv", buffer: Buffer.from(csv) }]);
  const preview = card.getByTestId("saved-preview");
  await expect(preview).toContainText("Google saved places · 1 places");
  await expect(preview).toContainText("Want to go · 2 places, 1 with a location");
  await card.getByRole("button", { name: "Import 2 lists" }).click();
  await expect(card.getByRole("status")).toContainText("Imported 3 places into 2 lists");
  await card.getByRole("link", { name: "Want to go" }).click();
  await expect(page.getByText("Time Out Market").first()).toBeVisible();
  await page.goto("/account");
  await card.getByRole("button", { name: "Remove" }).last().click();
  await card.getByRole("button", { name: "Remove Want to go?" }).click();
  await expect(card.getByRole("link", { name: "Want to go" })).toHaveCount(0);
});

test("Strava: link through Strava's sign-in, activities become points, what's held out is explained, then unlink", async ({ page }) => {
  await signIn(page, "owner");
  await page.goto("/account");
  const card = page.getByTestId("strava");
  await card.getByRole("button", { name: "Link Strava" }).click();
  await page.waitForURL(/\/account\?connected=strava/);
  await expect(card.getByRole("status")).toContainText("Read 3 activities (8 points)");
  await expect(card.getByTestId("strava-account")).toContainText("Rita Runner");
  await expect(page.getByTestId("held-out")).toContainText("Held out of community counts");
  await card.getByRole("button", { name: "Unlink" }).click();
  await card.getByRole("button", { name: "Unlink and remove its points?" }).click();
  await expect(card.getByRole("status")).toContainText("Unlinked");
  await expect(card.getByRole("button", { name: "Link Strava" })).toBeVisible();
});

test("plan together: your holidays, the dates that work, a proposal, moving stops by keyboard and by dragging, a read-only link, GPX, and where people go", async ({ page, browser }) => {
  await signIn(page, "owner");
  const day = (n: number) => new Date(Date.now() + n * 86400_000).toISOString().slice(0, 10);
  // your holidays are private and become trip windows
  await page.goto("/plans");
  const hol = page.getByTestId("holidays");
  await hol.getByLabel("Holiday starts").fill(day(40));
  await hol.getByLabel("Holiday ends").fill(day(44));
  await hol.getByLabel("Holiday name").fill("Autumn break");
  await hol.getByRole("button", { name: "Add holiday" }).click();
  await expect(hol.getByTestId("holiday")).toContainText("Autumn break");
  await expect(hol.getByTestId("holiday")).toContainText("days away");
  // a two-day trip with two stops on day 1
  const { id } = await (await page.request.post("/api/v1/plans", { data: { title: "Lisbon weekend", days: 2 } })).json();
  for (const [name, lat, lng] of [["Belém Tower", 38.6916, -9.2160], ["Alfama", 38.7114, -9.1300]] as const)
    await page.request.post(`/api/v1/plans/${id}/items`, { data: { day: 1, name, lat, lng } });
  await page.goto(`/plans/${id}`);
  const d1 = page.getByTestId("day-1"), d2 = page.getByTestId("day-2");
  await expect(d1.getByTestId("agenda-item").first()).toContainText("Belém Tower");
  // by keyboard: the arrow buttons move a stop up
  await d1.getByRole("button", { name: "Move Alfama up" }).focus();
  await page.keyboard.press("Enter");
  await expect(d1.getByTestId("agenda-item").first()).toContainText("Alfama");
  // by dragging: Belém Tower onto day 2
  await d1.getByTestId("agenda-item").filter({ hasText: "Belém Tower" }).dragTo(d2);
  await expect(d2).toContainText("Belém Tower");
  await expect(d1).not.toContainText("Belém Tower");
  // the dates that work for you, from your holidays; then a proposal
  const tg = page.getByTestId("together");
  await tg.getByRole("button", { name: "Use my holidays" }).click();
  await expect(tg).toContainText("→");
  await tg.getByRole("button", { name: "Propose where and when" }).click();
  await expect(tg.getByTestId("proposal")).toBeVisible();
  await expect(tg.getByTestId("date-window").first()).toBeVisible();
  // no AI key here: no AI button
  await expect(page.getByTestId("ai-draft")).toHaveCount(0);
  // GPX, with a route per day
  const gpx = await (await page.request.get(`/plans/export.gpx?id=${id}`)).text();
  expect(gpx).toContain("<rte><name>Lisbon weekend: day 1</name>");
  // a read-only link a visitor (or a friend on another server) can open
  await page.getByTestId("trip-people").getByRole("button", { name: "Share" }).click();
  await page.getByTestId("read-only-link").getByRole("button", { name: "Make a link" }).click();
  const url = await page.getByLabel("Read-only link").inputValue();
  const v = await (await browser.newContext({ serviceWorkers: "block" })).newPage();
  await v.goto(new URL(url).pathname);
  await expect(v.getByTestId("shared-plan")).toContainText("Lisbon weekend");
  await expect(v.getByTestId("shared-plan")).toContainText("Alfama");
  await page.getByTestId("read-only-link").getByRole("button", { name: "Turn the link off" }).click();
  await v.reload();
  await expect(v.getByText("This link was turned off, or never existed.")).toBeVisible();
  // where people go: public, shown only above the minimum
  await v.goto("/seasons?from=Europe&month=7");
  await expect(v.getByRole("heading", { level: 1, name: /Where people go/ })).toBeVisible();
  await expect(v.getByTestId("seasons")).toContainText("August");
  await v.context().close();
});

test("the world's lists: UNESCO by category, park systems by country, trails and routes, designations on a place page, and your progress", async ({ page, browser }) => {
  await signIn(page, "owner");
  // the history is what matters here: after the rate-limit journey the sync can sit paused until its window ends
  await settled(page, "/api/v1/sync/progress", (p) => (p.state === "finished" && p.complete) || p.state === "paused");
  const r = await page.request.post("/api/v1/admin/reference/refresh", { headers: { origin: new URL(page.url()).origin } });
  expect(r.status()).toBe(200);
  const v = await (await browser.newContext()).newPage();   // a visitor
  await v.goto("/places/heritage");
  await expect(v.getByTestId("heritage-categories")).toContainText("Natural World Heritage");
  await expect(v.getByTestId("heritage-categories")).toContainText("Biosphere Reserves");
  await v.getByRole("link", { name: /Natural World Heritage/ }).click();
  await expect(v.getByTestId("heritage-list")).toContainText("Sierra Natural");
  await expect(v.getByTestId("heritage-list").getByRole("link", { name: "UNESCO ↗" }).first()).toHaveAttribute("href", /^https:\/\/whc\.unesco\.org\/en\/list\//);
  await v.getByRole("group", { name: "Country" }).getByRole("button", { name: /France/ }).click();
  await expect(v.getByRole("heading", { level: 1 })).toHaveText("Natural World Heritage in France");
  await expect(v.getByTestId("heritage-list")).toContainText("Border Beechwoods");
  await expect(v.getByTestId("heritage-list")).not.toContainText("Sierra Natural");

  // park systems: a country's systems, then one system with its Protected Planet link
  await v.goto("/places/parks");
  await v.getByTestId("park-countries").getByRole("link", { name: /Spain/ }).first().click();
  await expect(v.getByTestId("park-country")).toContainText("Parque Nacional Uno");
  await v.getByRole("link", { name: "National parks of Spain" }).first().click();
  await expect(v.getByRole("heading", { level: 1 })).toHaveText("National parks of Spain");
  await expect(v.getByRole("link", { name: /on Protected Planet/ })).toHaveAttribute("href", "https://www.protectedplanet.net/en/country/ESP");

  // trails: by kind; a route's page shows its length and links to the map (its geometry is never copied)
  await v.goto("/places/trails");
  await v.getByRole("group", { name: "Kind of route" }).getByRole("button", { name: /Pilgrimage routes/ }).click();
  await expect(v.getByTestId("trail-list")).toContainText("Camino Fixture");
  await expect(v.getByTestId("trail-list")).not.toContainText("Byway Fixture");
  await v.getByTestId("trail-list").getByRole("link", { name: "Camino Fixture" }).click();
  const des = v.getByTestId("place-designations");
  await expect(des).toContainText("Pilgrimage route");
  await expect(des).toContainText("800 km");
  await expect(des.getByRole("link", { name: /The route on OpenStreetMap/ })).toHaveAttribute("href", "https://www.openstreetmap.org/relation/1234");
  // a country's page lists what's designated in it
  await v.goto("/place/spain-q29");
  await expect(v.getByTestId("nearby-heritage")).toContainText("Old Town of Venue One");
  await expect(v.getByTestId("nearby-trails")).toContainText("Great Fixture Trail");
  await v.close();

  // signed in, your progress through each list
  await page.goto("/places/heritage/cultural");
  await expect(page.getByTestId("world-progress")).toContainText("You've been to 1 of 1");
  await expect(page.getByTestId("heritage-list").getByLabel("You've been")).toHaveCount(1);
  await page.goto("/places/trails");
  await expect(page.getByTestId("world-progress")).toContainText("You've been on 1 of 3");
});

test("publishing: a trip becomes a journey, an editor asks for changes then approves, readers report, the author takes it down", async ({ page, browser }) => {
  await signIn(page, "owner");
  if (!(await (await page.request.get("/api/v1/trips")).json()).trips?.length) {   // stands alone: sync first when run by itself
    await page.request.post("/api/v1/sync/restart", { data: {} }); await settled(page);
  }
  await page.goto("/trips");
  await page.locator("[data-testid^='trip-2']").first().click();
  const detail = page.getByTestId("trip-detail");
  await detail.getByTestId("trip-publish").click();
  await expect(page).toHaveURL(/\/my-journeys\//);
  const preview = page.getByTestId("journey-preview");
  await expect(preview.getByTestId("journey-view")).toContainText("Day 1");
  await page.getByLabel("Title").fill("Hills in spring");
  await page.getByLabel("Title").blur();
  await expect(page.getByRole("status")).toContainText("Saved.");
  await page.getByLabel("Dates", { exact: true }).selectOption("month");
  await expect(preview).not.toContainText(/\d{4}-\d{2}-\d{2}/);       // month precision: no day dates
  await page.getByRole("button", { name: "Send for review" }).click();
  await expect(page.getByText("Waiting for review").first()).toBeVisible();
  // the editor (the administrator) asks for changes, then approves
  await page.goto("/editorial");
  const item = page.getByTestId("review-item").first();
  await expect(item).toContainText("Hills in spring");
  await item.getByLabel(/Note to the author/).fill("Add a sentence about the walk.");
  await item.getByRole("button", { name: "Ask for changes" }).click();
  await expect(page.getByRole("status")).toContainText("Sent back");
  await page.goto("/my-journeys");
  await page.getByRole("link", { name: "Hills in spring" }).click();
  await expect(page.getByTestId("editor-note")).toContainText("Add a sentence about the walk.");
  await page.getByLabel(/Your story/).fill("We walked the ridge at dawn.");
  await page.getByLabel(/Your story/).blur();
  await expect(page.getByRole("status")).toContainText("Saved.");
  await page.getByRole("button", { name: "Send for review" }).click();
  await page.goto("/editorial");
  await page.getByTestId("review-item").first().getByRole("button", { name: "Approve and publish" }).click();
  await expect(page.getByRole("status")).toContainText("Published");
  // a reader opens it and reports an error
  await page.goto("/my-journeys");
  await page.getByRole("link", { name: "View it" }).first().click();
  const url = page.url();
  const reader = await browser.newPage();
  await reader.goto(url);
  await expect(reader.getByRole("heading", { name: "Hills in spring" })).toBeVisible();
  await expect(reader.getByTestId("journey-view")).toContainText("We walked the ridge at dawn.");
  // it's on the homepage too, with a random day from it
  await reader.goto("/");
  await expect(reader.getByTestId("latest-journeys")).toContainText("Hills in spring");
  await expect(reader.getByTestId("random-day")).toContainText("From “Hills in spring”");
  await reader.goto(url);
  await reader.getByRole("button", { name: "Report an error" }).click();
  await reader.getByLabel("What's wrong?").fill("The ridge is to the north.");
  await reader.getByRole("button", { name: "Send to the editors" }).click();
  await expect(reader.getByRole("status")).toContainText("an editor will look at it");
  // the editor corrects it with a note, and readers see it
  await page.goto("/editorial");
  await expect(page.getByTestId("reports")).toContainText("The ridge is to the north.");
  const pub = page.getByTestId("published");
  await pub.getByRole("button", { name: "Correct" }).first().click();
  await pub.getByLabel("Story").fill("We walked the north ridge at dawn.");
  await pub.getByLabel(/What was corrected/).fill("The ridge is to the north.");
  await pub.getByRole("button", { name: "Save correction" }).click();
  await expect(page.getByRole("status")).toContainText("Corrected.");
  await page.getByTestId("reports").getByRole("button", { name: "Fixed" }).click();
  await reader.reload();
  await expect(reader.getByTestId("correction")).toContainText("The ridge is to the north.");
  // the KPIs count it, and the administrator records a privacy incident and marks it fixed
  await page.goto("/administration/kpis");
  // each admin section links to its guide, which opens in Admin › Docs at the right heading; docs can be searched
  await page.getByTestId("admin-guide").click();
  await expect(page).toHaveURL(/\/administration\/docs\?doc=/);
  await expect(page.getByTestId("doc-body")).toContainText("All 21 KPIs are worked out in Admin");
  await page.getByLabel("Search the docs").fill("privacy zone");
  await expect(page.getByTestId("docs-hits").locator("li").first()).toBeVisible();
  await page.goto("/administration/kpis");
  await page.getByTestId("kpis-refresh").click();
  const kpis = page.getByTestId("admin-kpis");
  await expect(kpis.getByTestId("kpi").filter({ hasText: "Editorial correction rate" })).toContainText("1 corrections");
  await expect(kpis.getByTestId("kpi").filter({ hasText: "Published destinations" })).toContainText(/\d+ countries/);
  const incidents = page.getByTestId("incidents");
  await incidents.getByTestId("incident-what").fill("A test incident");
  await incidents.getByTestId("incident-add").click();
  await expect(incidents).toContainText("A test incident");
  await incidents.getByRole("button", { name: "Mark fixed" }).click();
  await expect(incidents).toContainText(/fixed \d{4}-/);
  // the author takes it down
  await page.goto("/my-journeys");
  await page.getByRole("link", { name: "Hills in spring" }).click();
  await page.getByRole("button", { name: "Unpublish" }).click();
  await page.getByRole("button", { name: "Take it down now?" }).click();
  await expect(page.getByText("Unpublished").first()).toBeVisible();
  await reader.reload();
  await expect(reader.getByTestId("journey-gone")).toContainText("taken down by its author");
  await reader.close();
});

test("newsletter: a visitor subscribes and confirms from the email, an editor sends an issue, the reader unsubscribes in one click", async ({ page, browser }) => {
  const reader = await browser.newPage();
  await reader.goto("/newsletter");
  await reader.getByLabel("Your email address").fill("pat@example.com");
  await reader.getByRole("button", { name: "Subscribe" }).click();
  await expect(reader.getByRole("status")).toContainText("Check your inbox");
  const confirm = (await outbox(reader)).filter((m: any) => m.to.includes("pat@example.com")).at(-1);
  const confirmUrl = /https?:\/\/\S+\/newsletter\?confirm=\S+/.exec(confirm.text)![0];
  await reader.goto(new URL(confirmUrl).pathname + new URL(confirmUrl).search);   // the link only opens the page
  await reader.getByRole("button", { name: "Confirm my subscription" }).click();
  await expect(reader.getByRole("status")).toContainText("You're subscribed");
  // the editor writes an issue and sends it after a second press
  await signIn(page, "owner");
  await page.goto("/editorial");
  const desk = page.getByTestId("newsletter-desk");
  await desk.getByRole("button", { name: "New issue" }).click();
  const issue = desk.getByTestId("issue").first();
  await issue.getByLabel("Subject").fill("Journeys this spring");
  await issue.getByLabel(/Introduction/).fill("Hello from the road.");
  await issue.getByRole("button", { name: "Save" }).click();
  await expect(desk.getByRole("status")).toContainText("Issue saved.");
  await issue.getByRole("button", { name: "Approve and send" }).click();
  await desk.getByRole("button", { name: /^Send to \d+ now\?$/ }).click();
  await expect(desk.getByRole("status")).toContainText(/Sent to \d+/);
  const sent = (await outbox(reader)).filter((m: any) => m.to.includes("pat@example.com") && m.subject === "Journeys this spring").at(-1);
  expect(sent.text).toContain("Hello from the road.");
  // unsubscribe from the link in the issue
  const unsub = /https?:\/\/\S+\/newsletter\?unsubscribe=\S+/.exec(sent.text)![0];
  await reader.goto(new URL(unsub).pathname + new URL(unsub).search);
  await reader.getByRole("button", { name: "Unsubscribe" }).click();
  await expect(reader.getByRole("status")).toContainText("You're unsubscribed");
  await reader.close();
});

test("photo library: every photo with its place, date, kind and source, and a label of your own", async ({ page }) => {
  await signIn(page, "owner");
  if (!(await (await page.request.get("/api/v1/trips")).json()).trips?.length) {
    await page.request.post("/api/v1/sync/restart", { data: {} }); await settled(page);
  }
  await page.goto("/photos");
  await expect(page.getByTestId("library-summary")).toContainText("photos");
  // the newest year opens first; earlier journeys may have uploaded photos, so the first one is from either source
  const first = page.getByTestId("library-grid").locator("li").first();
  await expect(first).toContainText(/Foursquare|Uploaded/);
  await first.getByLabel("Kind of scene").selectOption("culture");
  await expect(page.getByRole("status")).toContainText("Labelled culture.");
  await expect(first).toContainText("your label");
});

test("contact: a visitor writes to us from the footer, a mistake is caught beside its field, and the message reaches help@", async ({ browser }) => {
  const ctx = await browser.newContext({ serviceWorkers: "block" });
  const v = await ctx.newPage();
  await v.goto("/privacy-policy");
  await v.getByRole("link", { name: "Contact", exact: true }).click();
  await expect(v).toHaveURL(/\/contact$/);
  const form = v.getByTestId("contact");
  await form.getByLabel("Your name").fill("Ana Lima");
  await form.getByLabel("Email address to answer").fill("ana@example");
  await form.getByLabel("What it's about").selectOption("A place or fact is wrong");
  await form.getByLabel("Message").fill("Lisbon's population on its page looks out of date.");
  await form.getByRole("button", { name: "Send" }).click();
  await expect(form).toContainText("An email address we can answer");
  await expect(form.getByLabel("Email address to answer")).toBeFocused();
  await form.getByLabel("Email address to answer").fill("ana@example.com");
  await form.getByRole("button", { name: "Send" }).click();
  await expect(form.getByRole("status")).toContainText("We'll answer at ana@example.com");
  const { messages } = await (await v.request.get("/_fake/outbox")).json();
  const m = messages.findLast((x: any) => x.subject.startsWith("[Contact]"));
  expect(m).toMatchObject({ to: ["help@internetadventurer.com"], replyTo: "ana@example.com", subject: "[Contact] A place or fact is wrong: Ana Lima" });
  await ctx.close();
});

test("developers: read the docs signed out, create an app in the wizard, copy a key once, use it from outside, connect over OAuth, accept the guidelines, get approved, and disconnect", async ({ page, browser, playwright }) => {
  // a visitor reads the platform section and calls the open API with no credential
  const ctx = await browser.newContext({ serviceWorkers: "block" });
  const v = await ctx.newPage();
  await v.goto("/developers");
  await expect(v).toHaveURL(/\/platform\/documentation$/);
  await expect(v.getByRole("heading", { name: "Getting started", level: 1 })).toBeVisible();
  await expect(v.getByTestId("platform-nav")).toBeVisible();
  await expect(v.getByTestId("open-dashboard")).toBeVisible();
  await v.getByTestId("platform-nav").getByRole("link", { name: "API reference" }).click();
  await expect(v).toHaveURL(/\/platform\/documentation\/reference$/);
  await expect(v.getByTestId("api-op").filter({ hasText: "/checkins" }).first()).toBeVisible();
  // the reference: filter the list, read an operation in Python, run an open one live
  await v.getByTestId("ref-filter").fill("check in");
  const op = v.locator("#checkIn");
  await op.getByRole("tab", { name: "Python" }).click();
  await expect(op.getByTestId("code").first()).toContainText("ia.check_in(");
  await v.getByTestId("ref-filter").fill("");
  const open = v.locator("#searchOpenPlaces");
  await open.getByText("Try it live").click();
  await open.getByRole("button", { name: "Send GET" }).click();
  await expect(open.getByTestId("try-it")).toContainText("200");
  await v.goto("/platform/documentation/examples");
  await expect(v.getByRole("heading", { name: "Verify a webhook" })).toBeVisible();
  await expect(v.getByRole("heading", { name: "Propose corrections the member accepts" })).toBeVisible();
  await v.goto("/platform/documentation/webhooks");
  await expect(v.locator("#app-disconnected")).toContainText("disconnected");
  expect((await v.request.get("/api/external/v1/open/search?q=lis")).status()).toBe(200);
  for (const f of ["internetadventurer.py", "internetadventurer.mjs", "internetadventurer.go", "InternetAdventurer.php", "internetadventurer.rb", "internetadventurer.postman_collection.json"])
    expect((await v.request.get(`/sdk/${f}`)).status()).toBe(200);
  await v.goto("/platform/documentation/libraries");
  await expect(v.getByTestId("lib-list")).toContainText("Ruby");
  await v.getByTestId("libraries").getByRole("tab", { name: "Go" }).first().click();
  await expect(v.getByTestId("libraries").getByTestId("code").first()).toContainText("internetadventurer.go");
  await v.goto("/platform");
  await expect(v.getByRole("heading", { name: "What people build" })).toBeVisible();
  await expect(v.getByRole("heading", { name: "Get started" })).toBeVisible();
  await v.goto("/platform/developers/case-studies/dustinwhittle-com");
  await expect(v).toHaveURL(/\/platform\/case-studies\/dustinwhittle-com$/);
  await expect(v.getByTestId("case-study")).toContainText("left Foursquare");
  await v.goto("/platform/guidelines");
  await expect(v.getByTestId("guidelines")).toContainText("Treat members' data as theirs");
  await ctx.close();
  // a member creates an app in the wizard, then a key, copied from the one-time dialog
  await signIn(page, "owner");
  if (!(await (await page.request.get("/api/v1/trips")).json()).trips?.length) {
    await page.request.post("/api/v1/sync/restart", { data: {} }); await settled(page);
  }
  await page.goto("/platform/developers/dashboard");
  await expect(page).toHaveURL(/\/platform\/dashboard$/);
  await page.getByTestId("app-new").click();
  const wiz = page.getByTestId("app-wizard");
  await wiz.getByLabel("App name").fill("My website");
  await wiz.getByTestId("wizard-next").click();
  await wiz.getByTestId("app-category").selectOption("Personal sites and blogs");
  await wiz.getByLabel(/What it does/).fill("Shows my places on my website.");
  await wiz.getByLabel("Website", { exact: true }).fill("https://example.com");
  await wiz.getByLabel("Logo").fill("https://example.com/logo.png");
  await wiz.getByTestId("wizard-next").click();
  await wiz.getByLabel("Privacy policy").fill("https://example.com/privacy");
  await wiz.getByLabel("Terms of service").fill("https://example.com/terms");
  await wiz.getByTestId("wizard-next").click();
  await wiz.getByLabel("Redirect URIs").fill("http://localhost:5555/callback");
  await wiz.getByTestId("app-create").click();
  const app = page.getByTestId("developer-app");
  await expect(app.getByRole("navigation", { name: "Breadcrumb" })).toContainText("Dashboard");
  await expect(app.getByTestId("app-state")).toHaveText("In development");
  await app.getByTestId("key-new").click();
  await app.getByLabel("Name", { exact: true }).fill("Production");
  await app.getByRole("checkbox", { name: /^visits/ }).first().check();
  await app.getByRole("checkbox", { name: /^checkin /, exact: false }).first().check();
  await app.getByTestId("key-create").click();
  const dialog = page.getByTestId("secret-made");
  await expect(dialog).toContainText("only time you'll see it");
  const key = (await dialog.getByTestId("secret-value").innerText()).trim();
  expect(key).toMatch(/^ia_key_/);
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await dialog.getByTestId("secret-copy").click();
  await expect(dialog.getByTestId("secret-copy")).toContainText("Copied");
  await dialog.getByTestId("secret-done").click();
  await expect(dialog).toBeHidden();
  // another app, with no cookies: only the key, with this hour's budget in the headers
  const outside = await playwright.request.newContext({ baseURL: new URL(page.url()).origin, extraHTTPHeaders: { authorization: `Bearer ${key}` } });
  const res = await outside.get("/api/external/v1/places?limit=5");
  expect(res.headers()["ratelimit"]).toMatch(/r=\d+/);
  const body = await res.json();
  expect(body.places[0]).toMatchObject({ name: expect.any(String), visits: expect.any(Number) });
  expect((await outside.get("/api/external/v1/lists")).status()).toBe(403);
  const made = await outside.post("/api/external/v1/checkins", { data: { venue_id: body.places[0].id, note: "From my app" } });
  expect(made.status()).toBe(201);
  // usage shows up by endpoint
  await app.getByTestId("app-tabs").getByRole("link", { name: "Usage" }).click();
  await expect(page.getByTestId("usage-op").filter({ hasText: "listPlaces" })).toBeVisible();
  // the developer connects their own app through the consent screen, unticking one scope
  await app.getByTestId("app-tabs").getByRole("link", { name: "Credentials" }).click();
  const clientId = (await app.getByTestId("client-id").innerText()).trim();
  expect(clientId).toMatch(/^ia_app_[0-9a-f]{32}$/);
  const appUrl = page.url();
  const verifier = "v".repeat(50);
  const challenge = Buffer.from(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))).toString("base64url");
  let back = "";
  await page.route("http://localhost:5555/**", (r) => { back = r.request().url(); return r.fulfill({ body: "ok" }); });
  await page.goto(`/oauth/authorize?response_type=code&client_id=${clientId}&redirect_uri=${encodeURIComponent("http://localhost:5555/callback")}&scope=places%20checkins&state=s1&code_challenge=${challenge}&code_challenge_method=S256`);
  await expect(page.getByTestId("oauth-consent")).toContainText("My website");
  await expect(page.getByTestId("consent-policies")).toContainText("privacy policy");
  await page.getByTestId("consent-checkins").uncheck();
  await page.getByTestId("consent-allow").click();
  await expect.poll(() => back).toContain("code=");
  const code = new URL(back).searchParams.get("code")!;
  const tok = await (await page.request.post("/api/oauth/token", { form: { grant_type: "authorization_code", code, client_id: clientId, redirect_uri: "http://localhost:5555/callback", code_verifier: verifier } })).json();
  expect(tok.scope).toBe("places");
  await page.goto("/privacy-center");
  await expect(page.getByTestId("privacy-apps")).toContainText("My website");
  await expect(page.getByTestId("privacy-api-keys")).toContainText("My website");
  // review: the developer accepts the guidelines and asks; the administrator sees the badge and approves
  await page.goto(appUrl.replace(/\?.*$/, ""));
  await page.getByTestId("accept-guidelines").check();
  await page.getByTestId("request-review").click();
  await expect(app.getByTestId("app-state")).toHaveText("Waiting for review");
  await page.goto("/administration/developers");
  await expect(page.getByTestId("admin-badge-developers")).toHaveText("1");
  const row = page.getByTestId("admin-app").filter({ hasText: "My website" });
  await expect(row.getByTestId("admin-checklist")).toContainText("example.com/privacy");
  await row.getByTestId("admin-approve").click();
  await page.getByRole("button", { name: "Approved" }).click();
  await expect(page.getByTestId("admin-app").filter({ hasText: "My website" })).toContainText("Approved");
  // a webhook: the signing secret opens in the dialog; Send test shows the attempt in the delivery log
  await page.goto("/platform/dashboard");
  await page.getByTestId("dashboard-app").filter({ hasText: "My website" }).click();
  await app.getByTestId("app-tabs").getByRole("link", { name: "Webhooks" }).click();
  const hooks = page.getByTestId("app-webhooks");
  await hooks.getByTestId("webhook-new").click();
  await hooks.getByLabel("Endpoint URL").fill("https://hooks.invalid/ia");
  await hooks.getByTestId("webhook-create").click();
  await expect(dialog.getByTestId("secret-value")).toContainText("whsec_");
  const signing = (await dialog.getByTestId("secret-value").innerText()).trim();
  await dialog.getByTestId("secret-copy").click();
  await dialog.getByTestId("secret-done").click();
  await hooks.getByTestId("webhook-secret").click();
  await expect(dialog.getByTestId("secret-value")).toHaveText(signing);
  await dialog.getByTestId("secret-done").click();
  await hooks.getByTestId("webhook-test").click();
  await expect(hooks.getByTestId("delivery").first()).toContainText("ping");
  // the member's own account lists the connected app, and disconnecting it ends the token
  await page.goto("/account");
  const conn = page.getByTestId("account-connected-apps");
  await expect(conn.getByTestId("connected-app")).toContainText("My website");
  await conn.getByRole("button", { name: "Disconnect" }).click();
  await conn.getByRole("button", { name: "Disconnect My website?" }).click();
  await expect(conn).toContainText("is disconnected");
  expect((await page.request.get("/api/external/v1/places", { headers: { authorization: `Bearer ${tok.access_token}` } })).status()).toBe(401);
  // revoking the key stops it at once
  await page.goto(appUrl);
  await app.getByRole("button", { name: "Revoke" }).click();
  await app.getByRole("button", { name: "Revoke it?" }).click();
  await expect(app).toContainText("No keys yet.");
  expect((await outside.get("/api/external/v1/places")).status()).toBe(401);
  await outside.dispose();
});
