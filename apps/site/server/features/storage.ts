/**
 * Object storage for backups, the master copy and the media archive: Cloudflare R2 (any S3-compatible store works)
 * over the S3 API, signed with aws4fetch. Configure S3_ENDPOINT (https://<account>.r2.cloudflarestorage.com),
 * S3_BUCKET, AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY (S3_REGION defaults to "auto").
 */
import { AwsClient } from "aws4fetch";
import { env } from "../env.js";

export const configured = () => Boolean(env("S3_ENDPOINT") && env("S3_BUCKET") && env("AWS_ACCESS_KEY_ID") && env("AWS_SECRET_ACCESS_KEY"));
let client: AwsClient | undefined, clientKey = "";
function aws() {
  const k = `${env("AWS_ACCESS_KEY_ID")}|${env("S3_REGION")}`;
  if (!client || clientKey !== k) {
    client = new AwsClient({ accessKeyId: env("AWS_ACCESS_KEY_ID")!, secretAccessKey: env("AWS_SECRET_ACCESS_KEY")!, service: "s3", region: env("S3_REGION") ?? "auto" });
    clientKey = k;
  }
  return client;
}
const enc = (key: string) => key.split("/").map(encodeURIComponent).join("/");
const url = (key = "") => `${env("S3_ENDPOINT")!.replace(/\/$/, "")}/${env("S3_BUCKET")}/${enc(key)}`;
async function ok(r: Response, what: string) {
  if (!r.ok) throw new Error(`storage ${what} failed: ${r.status} ${(await r.text().catch(() => "")).slice(0, 200)}`);
  return r;
}

export async function put(key: string, body: Uint8Array | string, type = "application/octet-stream") {
  await ok(await aws().fetch(url(key), { method: "PUT", body: body as BodyInit, headers: { "Content-Type": type } }), `put ${key}`);
}
export async function get(key: string): Promise<Response | null> {
  const r = await aws().fetch(url(key));
  if (r.status === 404) return null;
  return ok(r, `get ${key}`);
}
async function del(key: string) {
  const r = await aws().fetch(url(key), { method: "DELETE" });
  if (!r.ok && r.status !== 404) await ok(r, `delete ${key}`);
}
/** Every key under a prefix (ListObjectsV2, paged). */
export async function list(prefix: string): Promise<{ key: string; size: number }[]> {
  const out: { key: string; size: number }[] = [];
  let token: string | null = null;
  do {
    const q: URLSearchParams = new URLSearchParams({ "list-type": "2", prefix, ...(token ? { "continuation-token": token } : {}) });
    const xml: string = await (await ok(await aws().fetch(`${url().replace(/\/$/, "")}?${q}`), `list ${prefix}`)).text();
    for (const m of xml.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)) {
      const key = m[1].match(/<Key>([\s\S]*?)<\/Key>/)?.[1] ?? "";
      out.push({ key: key.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, "\"").replace(/&apos;/g, "'"),
        size: Number(m[1].match(/<Size>(\d+)<\/Size>/)?.[1] ?? 0) });
    }
    token = /<IsTruncated>true<\/IsTruncated>/.test(xml) ? xml.match(/<NextContinuationToken>([\s\S]*?)<\/NextContinuationToken>/)?.[1] ?? null : null;
  } while (token);
  return out;
}
export async function delPrefix(prefix: string) {
  for (const o of await list(prefix)) await del(o.key);
}
