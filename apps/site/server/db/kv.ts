/** A member's small key/value store (run state, snapshots, settings mirrors). Call inside withMember. */
import { sql } from "drizzle-orm";
import type { Tx } from "./client.js";

export async function kvGet<T = any>(tx: Tx, k: string, fallback: T | null = null): Promise<T | null> {
  const r = await tx.execute(sql`select v from kv where k = ${k}`);
  const v = (r.rows[0] as { v: string | null } | undefined)?.v;
  return v == null ? fallback : (JSON.parse(v) as T);
}

export async function kvSet(tx: Tx, k: string, v: unknown): Promise<void> {
  await tx.execute(sql`insert into kv(k, v) values (${k}, ${JSON.stringify(v)})
    on conflict (user_id, k) do update set v = excluded.v`);
}

export async function kvDel(tx: Tx, k: string): Promise<void> {
  await tx.execute(sql`delete from kv where k = ${k}`);
}

export const now = () => Date.now() / 1000;
export const nowInt = () => Math.floor(Date.now() / 1000);
