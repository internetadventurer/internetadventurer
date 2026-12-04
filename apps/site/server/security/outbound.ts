/**
 * Requests to addresses someone else chose (an app's webhook, a member's own storage): they may reach only the public
 * internet, never this server's own network. Without this, anyone who can register a URL can make the server call an
 * internal service or the cloud's metadata address for them (server-side request forgery).
 *
 * Two checks: `whyNotPublic()` when the address is saved (https, a public host name, no credentials, port 443), and
 * `publicRequest()` for every request, which refuses a private address at the moment it connects, after DNS, so a name
 * pointed somewhere private later (DNS rebinding) still can't get through.
 *
 * Strict everywhere except local development and the tests (NODE_ENV "development" or "test"), where the stand-ins on
 * localhost must work. Unset means strict: a deployment that forgets NODE_ENV fails closed.
 */
import { request as httpsRequest } from "node:https";
import { BlockList, isIP } from "node:net";
import { lookup as dnsLookup } from "node:dns";
import { env } from "../env.js";

export const strict = () => !["development", "test"].includes(env("NODE_ENV") ?? "");

/** Everything that isn't the public internet, IPv4 and IPv6 (BlockList also matches IPv4 written inside IPv6). */
const PRIVATE = new BlockList();
for (const [net, bits] of [["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12],
  ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.88.99.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24],
  ["224.0.0.0", 4], ["240.0.0.0", 4]] as const) PRIVATE.addSubnet(net, bits, "ipv4");
// (IPv4 written inside IPv6, ::a.b.c.d and ::ffff:a.b.c.d, is refused by pattern below: BlockList would match every IPv4)
for (const [net, bits] of [["::", 128], ["::1", 128], ["64:ff9b::", 96], ["64:ff9b:1::", 48], ["100::", 64],
  ["2001::", 23], ["2001:db8::", 32], ["2002::", 16], ["fc00::", 7], ["fe80::", 10], ["fec0::", 10], ["ff00::", 8]] as const) PRIVATE.addSubnet(net, bits, "ipv6");

/** True for an address that isn't on the public internet (private, loopback, link-local and the cloud metadata address,
 * carrier NAT, documentation, multicast, reserved, IPv4 mapped or embedded in IPv6, 6to4, NAT64). Not an address: true. */
export function privateAddress(ip: string): boolean {
  const v = isIP(ip);
  if (!v) return true;
  if (v === 6) {
    const mapped = /^::(ffff:)?(?:\d+\.\d+\.\d+\.\d+|[0-9a-f]{1,4}:[0-9a-f]{1,4})$/i.exec(ip);
    if (mapped) return true;   // an IPv4 address written as IPv6: never needed for a public endpoint
  }
  return PRIVATE.check(ip, v === 4 ? "ipv4" : "ipv6");
}

/** Why a URL can't be used for an outbound request, or null if it can. `path` allows a path (webhooks have one). */
export function whyNotPublic(raw: string, opts: { path?: boolean } = {}): string | null {
  let u: URL;
  try { u = new URL(raw); } catch { return "isn't a web address"; }
  if (!strict()) return u.protocol === "https:" || u.protocol === "http:" ? null : "must be an http or https address";
  if (u.protocol !== "https:") return "must use https";
  if (u.username || u.password) return "can't contain a user name or password";
  if (u.port && u.port !== "443") return "must use the standard https port";
  if (u.hash) return "can't contain a # part";
  const host = u.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (isIP(host)) return privateAddress(host) ? "points at a private network" : "must be a host name, not an IP address";
  if (!host.includes(".") || /(^|\.)(localhost|local|internal|intranet|lan|home|corp|localdomain|arpa)$/.test(host)) return "must be a public host name";
  if (!opts.path && (u.pathname !== "/" || u.search)) return "must be just the address, with no path";
  return null;
}

/** DNS for outbound requests: every answer must be public, or the connection is refused before it opens. */
function publicLookup(host: string, options: any, done: (err: Error | null, address?: any, family?: number) => void) {
  dnsLookup(host, { ...options, all: true }, (err, addrs: any) => {
    if (err) return done(err);
    const list = (Array.isArray(addrs) ? addrs : [{ address: addrs, family: 4 }]) as { address: string; family: number }[];
    const bad = list.find((a) => privateAddress(a.address));
    if (!list.length || bad) return done(Object.assign(new Error(`${host} points at a private network address, so nothing was sent.`), { code: "EPRIVATE" }));
    return options?.all ? done(null, list) : done(null, list[0].address, list[0].family);
  });
}

/** One request to a public address, with the address checked as it connects; no redirects followed. Outside strict mode
 * (development, tests) it is a plain fetch, so local stand-ins work. */
export async function publicRequest(url: string, init: { method: string; headers?: Record<string, string>; body?: string; timeoutMs?: number }):
  Promise<{ status: number; text: string }> {
  const timeout = init.timeoutMs ?? 10_000;
  if (!strict()) {
    const r = await fetch(url, { method: init.method, headers: init.headers, body: init.body, redirect: "manual", signal: AbortSignal.timeout(timeout) });
    return { status: r.status, text: await r.text().catch(() => "") };
  }
  const why = whyNotPublic(url, { path: true });
  if (why) throw Object.assign(new Error(`The address ${why}.`), { code: "EPRIVATE" });
  return new Promise((ok, fail) => {
    const req = httpsRequest(url, { method: init.method, headers: { ...init.headers, ...(init.body != null ? { "content-length": String(Buffer.byteLength(init.body)) } : {}) },
      lookup: publicLookup as any, timeout }, (res) => {
      let text = "";
      res.setEncoding("utf8");
      res.on("data", (d) => { if (text.length < 64_000) text += d; });
      res.on("end", () => ok({ status: res.statusCode ?? 0, text }));
      res.on("error", fail);
    });
    req.on("timeout", () => req.destroy(Object.assign(new Error("The request timed out."), { code: "ETIMEDOUT" })));
    req.on("error", fail);
    req.end(init.body);
  });
}
