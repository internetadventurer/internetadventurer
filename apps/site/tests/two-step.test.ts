/** Passkeys and two-step sign-in: both optional; with an authenticator app set up, a Foursquare sign-in (like a password
 * or an email link) stops at the login page's code step until the app's code, or a single-use backup code, is entered. */
import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { harness } from "./harness.js";

/** RFC 6238: the code an authenticator app would show for this base32 secret right now. */
function totp(secret: string, at = Date.now()) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const c of secret.replace(/=+$/, "").toUpperCase()) bits += alphabet.indexOf(c).toString(2).padStart(5, "0");
  const key = Buffer.from(bits.match(/.{8}/g)?.map((b) => Number.parseInt(b, 2)) ?? []);
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at / 1000 / 30)));
  const h = createHmac("sha1", key).update(counter).digest();
  const o = h[h.length - 1] & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

let h: Awaited<ReturnType<typeof harness>>;
beforeEach(async () => { h = await harness(); });
afterEach(async () => { await h.close(); });

const A = "/api/authentication";

async function turnOn() {
  await h.signIn("owner");
  const on = await h.client.json<{ totpURI: string; backupCodes: string[] }>(`${A}/two-factor/enable`, { method: "POST", json: {} });
  const secret = new URL(on.totpURI).searchParams.get("secret")!;
  expect(on.backupCodes).toHaveLength(10);
  await h.client.json(`${A}/two-factor/verify-totp`, { method: "POST", json: { code: totp(secret) } });
  const s = await h.client.json(`${A}/get-session`);
  expect(s.user.twoFactorEnabled).toBe(true);
  return { secret, backup: on.backupCodes };
}

describe("two-step sign-in", () => {
  it("is off until a member turns it on, and a member without a password can", async () => {
    await h.signIn("owner");
    expect((await h.client.json(`${A}/get-session`)).user.twoFactorEnabled).toBe(false);
    await turnOn();
  });

  it("stops a Foursquare sign-in at the login page's code step until the app's code is entered", async () => {
    const { secret } = await turnOn();
    const c = h.newClient();
    const res = await h.signIn("owner", c);
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toMatch(/^\/authentication\/login\?two-step=1&next=/);
    expect((await c.json(`${A}/get-session`))).toBeNull();
    expect((await c.post(`${A}/two-factor/verify-totp`, { code: "000000" === totp(secret) ? "111111" : "000000" })).status).toBe(401);
    await c.json(`${A}/two-factor/verify-totp`, { method: "POST", json: { code: totp(secret) } });
    expect((await c.json(`${A}/get-session`)).user.email).toBeTruthy();
  });

  it("takes each backup code once", async () => {
    const { backup } = await turnOn();
    const c = h.newClient();
    await h.signIn("owner", c);
    await c.json(`${A}/two-factor/verify-backup-code`, { method: "POST", json: { code: backup[0] } });
    expect((await c.json(`${A}/get-session`)).user).toBeTruthy();
    const d = h.newClient();
    await h.signIn("owner", d);
    expect((await d.post(`${A}/two-factor/verify-backup-code`, { code: backup[0] })).ok).toBe(false);
  });

  it("can be turned off again", async () => {
    await turnOn();
    await h.client.json(`${A}/two-factor/disable`, { method: "POST", json: {} });
    const c = h.newClient();
    const res = await h.signIn("owner", c);
    expect(res.headers.get("location") ?? "").not.toMatch(/two-step/);
    expect((await c.json(`${A}/get-session`)).user).toBeTruthy();
  });
});

describe("passkeys", () => {
  it("offers registration to a signed-in member and lists none to start", async () => {
    await h.signIn("owner");
    const opts = await h.client.json(`${A}/passkey/generate-register-options`);
    expect(opts.challenge).toBeTruthy();
    expect(opts.rp.name).toBe("Internet Adventurer");
    expect(await h.client.json(`${A}/passkey/list-user-passkeys`)).toEqual([]);
  });

  it("offers a sign-in challenge to anyone, and refuses registration when signed out", async () => {
    const c = h.newClient();
    expect((await c.json(`${A}/passkey/generate-authenticate-options`)).challenge).toBeTruthy();
    expect((await c.get(`${A}/passkey/generate-register-options`)).status).toBe(401);
  });
});
