/** Admin › Docs: the repository's docs listed, read and searched by the administrator only, and every admin section's
 * guide points at a doc (and heading) that exists. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { harness } from "./harness.js";

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness(); await h.signIn("owner"); });
afterAll(async () => { await h.close(); });

describe("admin docs", () => {
  it("lists, reads and searches the docs", async () => {
    const l = await h.client.json("/api/v1/admin/docs");
    const paths = l.docs.map((d: any) => d.path);
    expect(paths).toEqual(expect.arrayContaining(["README.md", "getting-started.md", "deploy-from-zero.md", "troubleshooting.md", "api.md", "vision.md", "prd/product.md"]));
    expect(l.docs.find((d: any) => d.path === "troubleshooting.md").group).toBe("Run it");
    const d = await h.client.json("/api/v1/admin/docs/read?path=getting-started.md");
    expect(d.markdown).toContain("## Five steps");
    expect(d.markdown).not.toContain("<img");
    expect((await h.client.get("/api/v1/admin/docs/read?path=../package.json")).status).toBe(404);
    const s = await h.client.json("/api/v1/admin/docs/search?q=privacy%20zone");
    expect(s.hits.length).toBeGreaterThan(0);
    expect(s.hits[0]).toMatchObject({ path: expect.any(String), heading: expect.any(String) });
  });

  it("gives every admin section a guide that exists, at a heading that exists", async () => {
    const l = await h.client.json("/api/v1/admin/docs");
    const slug = (s: string) => s.toLowerCase().replace(/<[^>]+>/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);
    for (const [section, g] of Object.entries<any>(l.guides)) {
      const d = await h.client.get(`/api/v1/admin/docs/read?path=${encodeURIComponent(g.doc)}`);
      expect(d.status, section).toBe(200);
      if (g.anchor) expect([...(await d.json()).markdown.matchAll(/^#{1,4}\s+(.+)$/gm)].map((m: any) => slug(m[1])), section).toContain(g.anchor);
    }
  });

  it("is for the administrator only", async () => {
    expect([401, 403]).toContain((await h.newClient().get("/api/v1/admin/docs")).status);
  });
});
