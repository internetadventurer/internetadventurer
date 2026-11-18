/** Fedify's key–value store (remote documents, public keys, idempotency) in Postgres, so it survives serverless restarts. */
import type { KvKey, KvStore, KvStoreListEntry, KvStoreSetOptions } from "@fedify/fedify";
import { sql } from "drizzle-orm";
import { db, queryOne, queryRows } from "../../db/client.js";

const k = (key: KvKey) => key.join("\u001f");
const now = () => Math.floor(Date.now() / 1000);
const until = (o?: KvStoreSetOptions) => (o?.ttl ? now() + Math.ceil(o.ttl.total({ unit: "second" })) : null);

export class PgKvStore implements KvStore {
  async get<T = unknown>(key: KvKey): Promise<T | undefined> {
    const r = await queryOne<{ value: T } | undefined>(db(), sql`select value from fed_kv where key = ${k(key)} and (expires_at is null or expires_at > ${now()})`);
    return r ? r.value : undefined;
  }
  async set(key: KvKey, value: unknown, options?: KvStoreSetOptions): Promise<void> {
    await db().execute(sql`insert into fed_kv(key, value, expires_at) values (${k(key)}, ${JSON.stringify(value ?? null)}::jsonb, ${until(options)})
      on conflict (key) do update set value = excluded.value, expires_at = excluded.expires_at`);
  }
  async delete(key: KvKey): Promise<void> {
    await db().execute(sql`delete from fed_kv where key = ${k(key)}`);
  }
  async *list(prefix?: KvKey): AsyncIterable<KvStoreListEntry> {
    const p = prefix?.length ? k(prefix) : "";
    const rows = await queryRows<{ key: string; value: unknown }>(db(), sql`select key, value from fed_kv
      where ${p ? sql`(key = ${p} or key like ${`${p.replace(/[\\%_]/g, (c) => `\\${c}`)}\u001f%`})` : sql`true`} and (expires_at is null or expires_at > ${now()}) order by key`);
    for (const r of rows) yield { key: r.key.split("\u001f") as unknown as KvKey, value: r.value };
  }
  async cas(key: KvKey, expected: unknown, next: unknown, options?: KvStoreSetOptions): Promise<boolean> {
    const live = sql`(fed_kv.expires_at is null or fed_kv.expires_at > ${now()})`;
    if (expected === undefined) {
      const r = await db().execute(sql`insert into fed_kv(key, value, expires_at) values (${k(key)}, ${JSON.stringify(next ?? null)}::jsonb, ${until(options)})
        on conflict (key) do update set value = excluded.value, expires_at = excluded.expires_at where not ${live}`);
      return (r.rowCount ?? 0) > 0;
    }
    const r = await db().execute(sql`update fed_kv set value = ${JSON.stringify(next ?? null)}::jsonb, expires_at = ${until(options)}
      where key = ${k(key)} and ${live} and value = ${JSON.stringify(expected)}::jsonb`);
    return (r.rowCount ?? 0) > 0;
  }
}

/** Expired entries go in the weekly clean-up. */
export const sweepKv = () => db().execute(sql`delete from fed_kv where expires_at is not null and expires_at < ${now()}`);
