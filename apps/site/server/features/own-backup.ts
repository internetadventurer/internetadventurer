/**
 * Backups to a member's own storage: the whole account export (the manifest, every synced table, everything else of
 * theirs) written to an S3-compatible bucket the member owns (AWS S3, Cloudflare R2, Backblaze B2, MinIO…), now or daily
 * or weekly, so their history never depends on this site staying up.
 *
 * - The secret key is sealed (features/seal.ts) and never returned; the key id is shown masked. Removing the backup, or
 *   the account, deletes both.
 * - A test write must pass before a target is saved, so a typo never looks like a working backup.
 * - The endpoint comes from the member, so in production only https on port 443 to a public host name is allowed (no IP
 *   addresses, localhost or internal names): the server never becomes a way into private networks.
 * - A backup is written in slices (the function stops at 60 s): a cursor in the member's settings says where the next
 *   slice starts, and `latest.json` is written last, so it always points at a complete backup.
 *
 * Layout in the bucket: <prefix>/internetadventurer/<UTC time>/{account.json, more.json, tables/<table>-<n>.jsonl}
 * and <prefix>/internetadventurer/latest.json.
 */
import { AwsClient } from "aws4fetch";
import { HTTPException } from "hono/http-exception";
import { withMember } from "../db/client.js";
import { kvDel, kvGet, kvSet, nowInt } from "../db/kv.js";
import { publicRequest, strict, whyNotPublic } from "../security/outbound.js";
import { getUser } from "../routes/helpers.js";
import { EXPORT_TABLES, manifest, page } from "./account-export.js";
import { seal, unseal } from "./seal.js";
import { stateGet, stateSet } from "./settings.js";

type Schedule = "off" | "daily" | "weekly";
type Target = { endpoint: string | null; region: string; bucket: string; prefix: string; keyId: string; secret: string; schedule: Schedule };
type Cursor = { folder: string; table: number; after: number; part: number; files: number; bytes: number; started: number };
type Last = { at: number; ok: boolean; folder?: string; files?: number; bytes?: number; error?: string };
type Saved = Target & { last?: Last; cursor?: Cursor | null };

const KV = "own_backup";
const PURPOSE = "own-backup";
/** Server-owned index of who is due when (member id → epoch seconds), so the scheduler never opens every account. */
const DUE = "own_backups_due";
const EVERY: Record<Exclude<Schedule, "off">, number> = { daily: 86_400, weekly: 7 * 86_400 };
const ROWS_PER_FILE = 5_000;
const PAGE = 1_000;

const bad = (message: string) => new HTTPException(400, { message });

/** Only https on port 443 to a public host name, in production. Tests and local development may point at local storage. */
export function checkEndpoint(raw: string | null | undefined): string | null {
  const v = (raw ?? "").trim().replace(/\/+$/, "");
  if (!v) return null;
  let u: URL;
  try { u = new URL(v); } catch { throw bad("The endpoint isn't a web address. Use the full URL your storage provider gives, like https://<account>.r2.cloudflarestorage.com."); }
  const why = whyNotPublic(v);   // https to a public host name only, in production (security/outbound.ts)
  if (why) throw bad(`The endpoint ${why}. Use the address your storage provider gives, like https://<account>.r2.cloudflarestorage.com.`);
  // the origin only, so nothing in a path, query or # can move where objects land (a local stand-in keeps its path)
  return strict() ? `${u.protocol}//${u.host}` : u.toString().replace(/\/+$/, "");
}

const objectUrl = (t: Pick<Target, "endpoint" | "region" | "bucket">, key: string) =>
  `${t.endpoint ?? `https://s3.${t.region}.amazonaws.com`}/${encodeURIComponent(t.bucket)}/${key.split("/").map(encodeURIComponent).join("/")}`;

async function putObject(t: Target, secret: string, key: string, body: string, type = "application/json") {
  const aws = new AwsClient({ accessKeyId: t.keyId, secretAccessKey: secret, service: "s3", region: t.region || "auto" });
  const signed = await aws.sign(objectUrl(t, key), { method: "PUT", body, headers: { "content-type": type } });
  // the address is checked as it connects (security/outbound.ts), so a name pointed somewhere private later can't be reached
  const r = await publicRequest(signed.url, { method: "PUT", body, headers: Object.fromEntries(signed.headers), timeoutMs: 30_000 })
    .catch((e) => { throw new Error(`Your bucket couldn't be reached: ${e?.code === "EPRIVATE" ? e.message : e?.code ?? e?.message ?? "no answer"}.`); });
  if (r.status < 200 || r.status >= 300) {
    const why = r.text.match(/<Message>([^<]+)<\/Message>/)?.[1];
    throw new Error(`Your bucket refused the write (HTTP ${r.status}${why ? `: ${why}` : ""}). Check the bucket name, region and that the key can write to it.`);
  }
  return body.length;
}

const base = (t: Pick<Target, "prefix">) => [t.prefix.replace(/^\/+|\/+$/g, ""), "internetadventurer"].filter(Boolean).join("/");
const mask = (id: string) => (id.length > 4 ? `…${id.slice(-4)}` : "…");

async function load(uid: string) { return withMember(uid, (tx) => kvGet<Saved>(tx, KV)); }
async function store(uid: string, v: Saved | null) { await withMember(uid, (tx) => (v ? kvSet(tx, KV, v) : kvDel(tx, KV))); }
async function index(uid: string, at: number | null) {
  const due = await stateGet<Record<string, number>>(DUE, {});
  if (at == null) delete due[uid]; else due[uid] = at;
  await stateSet(DUE, due);
}
const nextAt = (s: Saved) => (s.cursor ? nowInt() : s.schedule === "off" ? null : (s.last?.at ?? 0) + EVERY[s.schedule]);

/** What the member sees: never the secret, the key id masked. */
export async function view(uid: string) {
  const s = await load(uid);
  if (!s) return { configured: false };
  return { configured: true, endpoint: s.endpoint, region: s.region, bucket: s.bucket, prefix: s.prefix, key_id: mask(s.keyId),
    schedule: s.schedule, last: s.last ?? null, running: s.cursor ? { started: s.cursor.started, files: s.cursor.files } : null,
    next: s.schedule === "off" ? null : (s.last?.at ?? 0) + EVERY[s.schedule], where: `${s.bucket}/${base(s)}/` };
}

/** Save a target after a test write passes. Leave the secret empty to keep the one already saved. */
export async function save(uid: string, b: any) {
  const prev = await load(uid);
  const bucket = String(b?.bucket ?? "").trim(), keyId = String(b?.key_id ?? "").trim();
  const secret = String(b?.secret ?? "").trim() || (prev ? unseal(PURPOSE, prev.secret) : "");
  const schedule: Schedule = ["off", "daily", "weekly"].includes(b?.schedule) ? b.schedule : "weekly";
  if (!/^[a-z0-9][a-z0-9.\-_]{1,62}$/i.test(bucket)) throw bad("Give the bucket's name (letters, digits, dots and dashes).");
  if (!keyId || !secret) throw bad("Give the access key id and the secret access key for that bucket.");
  const region = String(b?.region ?? "").trim() || "auto";
  if (!/^[a-z0-9-]{1,32}$/.test(region)) throw bad("The region is a short code like us-east-1 (letters, numbers and dashes).");
  const t: Target = { endpoint: checkEndpoint(b?.endpoint), region, bucket,
    prefix: String(b?.prefix ?? "").trim().replace(/^\/+|\/+$/g, "").slice(0, 200), keyId, secret: "", schedule };
  if (!t.endpoint && t.region === "auto") throw bad("For AWS S3, give the bucket's region (like us-east-1); for other providers, give the endpoint.");
  try { await putObject(t, secret, `${base(t)}/.write-test`, JSON.stringify({ from: "internetadventurer", at: nowInt() })); }
  catch (e: any) { throw bad(String(e?.message ?? e)); }
  const s: Saved = { ...t, secret: seal(PURPOSE, secret), last: prev?.last, cursor: null };
  await store(uid, s);
  await index(uid, nextAt(s));
  return view(uid);
}

export async function remove(uid: string) {
  await store(uid, null);
  await index(uid, null);
  return { configured: false };
}

/** Start a backup now (or carry on with one already started) and write as much as `ms` allows. */
export async function runNow(uid: string, ms = 20_000) {
  const s = await load(uid);
  if (!s) throw bad("Add your bucket first.");
  if (!s.cursor) await store(uid, { ...s, cursor: fresh() });
  await slice(uid, Date.now() + ms);
  return view(uid);
}

const fresh = (): Cursor => ({ folder: new Date().toISOString().replace(/[:.]/g, "-").replace(/-\d{3}Z$/, "Z"), table: -1, after: 0, part: 0,
  files: 0, bytes: 0, started: nowInt() });

/** Write the next part of a member's backup until the deadline; finish with latest.json. */
async function slice(uid: string, until: number) {
  const s = await load(uid);
  if (!s?.cursor) return;
  const c = { ...s.cursor }, secret = unseal(PURPOSE, s.secret), dir = `${base(s)}/${c.folder}`;
  try {
    if (c.table === -1) {
      const u = await getUser(uid);
      if (!u) throw new Error("The account no longer exists.");
      c.bytes += await putObject(s, secret, `${dir}/account.json`, JSON.stringify(await manifest(u), null, 1));
      c.bytes += await putObject(s, secret, `${dir}/more.json`, JSON.stringify(await (await import("./export-more.js")).more(uid), null, 1));
      c.files += 2; c.table = 0;
    }
    while (c.table < EXPORT_TABLES.length && Date.now() < until) {
      const table = EXPORT_TABLES[c.table];
      const lines: string[] = [];
      let after = c.after, done = false;
      while (lines.length < ROWS_PER_FILE && Date.now() < until) {
        const p = await page(uid, table, after, PAGE);
        lines.push(...p.rows.map((r) => JSON.stringify(r)));
        if (p.next == null) { done = true; break; }
        after = p.next;
      }
      if (lines.length) {
        c.bytes += await putObject(s, secret, `${dir}/tables/${table}-${String(c.part).padStart(4, "0")}.jsonl`, `${lines.join("\n")}\n`, "application/x-ndjson");
        c.files += 1; c.part += 1;
      }
      if (done) { c.table += 1; c.after = 0; c.part = 0; } else c.after = after;
      await store(uid, { ...s, cursor: c });
    }
    if (c.table >= EXPORT_TABLES.length) {
      const last: Last = { at: nowInt(), ok: true, folder: c.folder, files: c.files + 1, bytes: c.bytes };
      await putObject(s, secret, `${base(s)}/latest.json`, JSON.stringify({ ...last, folder: `${base(s)}/${c.folder}/` }, null, 1));
      const next: Saved = { ...s, cursor: null, last };
      await store(uid, next);
      await index(uid, nextAt(next));
    } else await index(uid, nowInt());
  } catch (e: any) {
    const next: Saved = { ...s, cursor: null, last: { at: nowInt(), ok: false, error: String(e?.message ?? e).slice(0, 300) } };
    await store(uid, next);
    await index(uid, nextAt(next));
  }
}

/** The scheduler: backups that are due, and those already started, a slice each, within the budget. */
export async function tick(budgetMs: number) {
  const end = Date.now() + budgetMs, due = await stateGet<Record<string, number>>(DUE, {});
  const ready = Object.entries(due).filter(([, at]) => at <= nowInt()).sort((a, b) => a[1] - b[1]).map(([uid]) => uid);
  const ran: string[] = [];
  for (const uid of ready) {
    if (Date.now() > end - 3_000) break;
    const s = await load(uid).catch(() => null);
    if (!s) { await index(uid, null); continue; }
    if (!s.cursor) await store(uid, { ...s, cursor: fresh() });
    await slice(uid, end - 2_000);
    ran.push(uid);
  }
  return { due: ready.length, ran: ran.length };
}
