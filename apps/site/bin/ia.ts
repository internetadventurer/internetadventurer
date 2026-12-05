#!/usr/bin/env -S npx --no-install tsx
/**
 * @purpose `ia` from the site package: the same command line (packages/cli), plus --direct, which runs the admin routes
 *          inside this process against DATABASE_URL, for when the site itself is down.
 * @why The CLI never imports the site; the site lends it an in-process transport. Everything else is in packages/cli.
 *      Use: pnpm --filter @internetadventurer/site exec ia --direct status (after vercel env pull).
 */
import { run, useDirect, type Call } from "@internetadventurer/cli";

useDirect(async (): Promise<Call> => {
  if (!process.env.DATABASE_URL) { console.error("ia: --direct needs DATABASE_URL (vercel env pull .env.production, then: set -a; . ./.env.production; set +a)"); process.exit(1); }
  const { createApp } = await import("../server/app.js");
  const { db } = await import("../server/db/client.js");
  const { allowDirect } = await import("../server/features/opstokens.js");
  const { sql } = await import("drizzle-orm");
  const admin = ((await db().execute(sql`select id from "user" where role = 'admin' and coalesce(banned, false) = false order by created_at limit 1`)).rows[0] as any)?.id;
  if (!admin) { console.error("ia: no administrator in this database."); process.exit(1); }
  const secret = allowDirect(admin), app = createApp();
  return async (method, path, body) => {
    const r = await app.request(path, { method, headers: { Authorization: `Bearer direct_${secret}`, ...(body ? { "Content-Type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const text = await r.text();
    let data: any = text;
    try { data = JSON.parse(text); } catch { /* not JSON */ }
    if (!r.ok) { console.error(`ia: ${r.status}: ${data?.detail ?? data?.message ?? text.slice(0, 300)}`); process.exit(1); }
    return data;
  };
});

await run();
