/**
 * A member's account export: the manifest and the paged synced tables. Shared by the download (server/routes/account.ts)
 * and by backups to the member's own storage (features/own-backup.ts), so both always hold the same thing.
 */
import { sql } from "drizzle-orm";
import { contactEmail, type Member } from "../auth.js";
import { withMember } from "../db/client.js";
import { kvGet, nowInt } from "../db/kv.js";
import { MEMBER_TABLES } from "../db/schema.js";
import { publicUser } from "../routes/helpers.js";

/** Everything synced from Foursquare is the member's own: all of it goes in their export and backup. */
export const EXPORT_TABLES = ["checkins", "venues", "categories", "lists", "list_items", "venue_areas", "managed_lists", "managed_items", "writes",
  "fsq_items", "checkin_people", "checkin_stickers", "venue_edits", "photo_labels"] as const;

export const exportable = (table: string) =>
  (EXPORT_TABLES as readonly string[]).includes(table) && (MEMBER_TABLES as readonly string[]).includes(table);

/** The export's front page: the account, the row count of every table, the summary and the full Foursquare profile. */
export async function manifest(u: Member) {
  const out = await withMember(u.id, async (tx) => {
    const tables = [];
    for (const t of EXPORT_TABLES) tables.push({ name: t, rows: ((await tx.execute(sql.raw(`select count(*) n from ${t}`))).rows[0] as any).n });
    return { tables, summary: ((await kvGet<any>(tx, "snap_overview")) ?? {}).data ?? null,
      foursquare_profile: (await kvGet<any>(tx, "profile_raw")) ?? null };
  });
  const pu = publicUser(u);
  return { format: "internetadventurer/export-v2", generated_at: nowInt(),
    account: { handle: pu.handle, name: pu.name, home_city: pu.home_city, public: pu.public, allow_writes: pu.allow_writes,
      status: pu.status, created_at: pu.created_at }, email: contactEmail(u), ...out };
}

/** One page of a synced table, oldest first, without the owner column; `next` is the cursor for the following page. */
export async function page(uid: string, table: string, after: number, limit: number) {
  const rows = await withMember(uid, async (tx) => (await tx.execute(
    sql`select * from ${sql.identifier(table)} where rid > ${after} order by rid limit ${limit}`)).rows as any[]);
  const out = rows.map(({ user_id, rid, ...r }) => ({ _rowid: rid, ...r }));
  return { table, rows: out, next: out.length === limit ? (out.at(-1)!._rowid as number) : null };
}
