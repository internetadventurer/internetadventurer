/**
 * One Postgres pool per function instance (Fluid compute keeps it warm between requests), Drizzle on top.
 *
 * `db` runs as the app's own role: Better Auth tables and the shared community tables.
 * `withMember(uid, fn)` runs `fn` in one transaction as role ia_member with app.user_id = uid, so every member
 * table is filtered to that member by row-level security and inserts fill user_id by default.
 */
import { attachDatabasePool } from "@vercel/functions";
import { sql, type SQL } from "drizzle-orm";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import pg from "pg";
import { env } from "../env.js";
import { setting } from "../config.js";
import * as schema from "./schema.js";

// bigint (COUNT, SUM of integers) and numeric (AVG, SUM) come back as JS numbers
pg.types.setTypeParser(20, (v) => Number(v));
pg.types.setTypeParser(1700, (v) => Number(v));

export type DB = NodePgDatabase<typeof schema>;
export type Tx = Parameters<Parameters<DB["transaction"]>[0]>[0];

let pool: pg.Pool | undefined;
let instance: DB | undefined;

function databaseUrl(): string {
  const url = env("DATABASE_URL");
  if (!url) throw new Error("DATABASE_URL is not set");
  // node-postgres already treats require/prefer/verify-ca as verify-full; say so explicitly (silences its warning)
  return url.replace(/([?&]sslmode=)(require|prefer|verify-ca)\b/, "$1verify-full");
}

function getPool(): pg.Pool {
  if (!pool) {
    pool = new pg.Pool({ connectionString: databaseUrl(), max: Number(env("DB_POOL_MAX", "5")),
      idleTimeoutMillis: 5000 });
    if (env("VERCEL")) attachDatabasePool(pool);
  }
  return pool;
}

export function db(): DB {
  instance ??= drizzle(getPool(), { schema, casing: "snake_case" });
  return instance;
}


const ID = /^[A-Za-z0-9_-]{1,64}$/;

/** Run `fn` as the member `uid`: one transaction, row-level security scoped to their rows. */
export async function withMember<T>(uid: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  if (!ID.test(uid)) throw new Error("bad member id");
  return db().transaction(async (tx) => {
    // ia.ratings: whether stored third-party ratings may be used in this transaction (Admin › feature switches)
    await tx.execute(sql`select set_config('role', 'ia_member', true), set_config('app.user_id', ${uid}, true),
      set_config('ia.ratings', ${setting<boolean>("features.stored_ratings") ? "on" : "off"}, true)`);
    return fn(tx);
  });
}

/** Rows of a raw query as plain objects. */
export async function queryRows<T = any>(tx: Tx | DB, q: SQL): Promise<T[]> {
  return (await tx.execute(q)).rows as T[];
}

/** First row of a raw query (undefined when there is none). */
export async function queryOne<T = any>(tx: Tx | DB, q: SQL): Promise<T> {
  return (await queryRows<T>(tx, q))[0];
}

