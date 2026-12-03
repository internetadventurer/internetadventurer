/**
 * The rest of a member's own data, for the export: every table that names the member (user_id, owner_id, member_id,
 * by_id, contributor), found from the database itself so a new table is included without anyone remembering to.
 * Secrets never leave: passwords, tokens, hashes, keys and two-step codes are dropped, and sign-in tables are skipped.
 * The synced Foursquare tables have their own paged export (server/routes/account.ts).
 */
import { sql } from "drizzle-orm";
import { db, queryRows } from "../db/client.js";
import { MEMBER_TABLES } from "../db/schema.js";

const OWNER_COLS = ["user_id", "owner_id", "member_id", "by_id", "contributor"];
// sign-in and security records: secrets, or someone else's view of you
const SKIP = new Set(["session", "account", "two_factor", "verification", "oauth_codes", "security_events", "handle_redirects", "game_presence"]);
const SECRET = /(token|hash|secret|password|backup_codes|public_key|api_key|ip_address|user_agent|refresh)/i;
const CAP = 5000;

/** Every other table holding this member's rows, without secrets; a table that can't be read is listed, not hidden. */
export async function more(uid: string) {
  const cols = await queryRows<{ table_name: string; column_name: string }>(db(), sql`select table_name, column_name from information_schema.columns
    where table_schema = 'public' order by table_name, ordinal_position`);
  const byTable = new Map<string, string[]>();
  for (const c of cols) byTable.set(c.table_name, [...(byTable.get(c.table_name) ?? []), c.column_name]);
  const tables: Record<string, any[]> = {}, skipped: string[] = [];
  for (const [t, cs] of byTable) {
    const owner = OWNER_COLS.find((o) => cs.includes(o));
    if (!owner || SKIP.has(t) || (MEMBER_TABLES as readonly string[]).includes(t)) continue;
    const keep = cs.filter((c) => !SECRET.test(c));
    try {
      const rows = await queryRows<any>(db(), sql`select ${sql.join(keep.map((c) => sql.identifier(c)), sql`, `)} from ${sql.identifier(t)}
        where ${sql.identifier(owner)}::text = ${uid} limit ${CAP}`);
      if (rows.length) tables[t] = rows;
    } catch { skipped.push(t); }
  }
  return { format: "internetadventurer/export-more-v1", note: "Everything else we hold for you, without passwords, tokens or keys.", tables, skipped };
}
