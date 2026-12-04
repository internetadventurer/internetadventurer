/** Outbound requests to addresses someone else chose (webhooks, members' own storage) reach only the public internet. */
import { afterEach, describe, expect, it } from "vitest";
import { privateAddress, publicRequest, strict, whyNotPublic } from "../server/security/outbound.js";

const was = process.env.NODE_ENV;
afterEach(() => { process.env.NODE_ENV = was; });

describe("outbound addresses", () => {
  it("knows private, loopback, link-local and mapped addresses from public ones", () => {
    for (const ip of ["10.1.2.3", "127.0.0.1", "169.254.169.254", "172.20.0.1", "192.168.1.1", "100.64.0.1", "0.0.0.0", "::1", "fd00::1", "fe80::1",
      "::ffff:10.0.0.1", "::ffff:7f00:1", "::127.0.0.1", "2002:7f00:1::", "fec0::1", "64:ff9b::7f00:1", "not an ip"])
      expect(privateAddress(ip), ip).toBe(true);
    for (const ip of ["93.184.215.14", "1.1.1.1", "2606:4700:4700::1111"]) expect(privateAddress(ip), ip).toBe(false);
  });

  it("in production, refuses anything but https to a public host name", () => {
    process.env.NODE_ENV = "production";
    expect(whyNotPublic("https://hooks.example.com/in", { path: true })).toBeNull();
    for (const bad of ["http://hooks.example.com/in", "https://10.0.0.5/in", "https://[::1]/in", "https://metadata.internal/in",
      "https://localhost/in", "https://user:pw@hooks.example.com/in", "https://hooks.example.com:8443/in", "nonsense"])
      expect(whyNotPublic(bad, { path: true }), bad).not.toBeNull();
    expect(whyNotPublic("https://s3.example.com/bucket")).not.toBeNull();   // storage endpoints take no path…
    expect(whyNotPublic("https://s3.example.com/?x=1")).not.toBeNull();     // …and no query
    // the URL parser turns these into 127.0.0.1: refused as IP literals
    for (const sneaky of ["https://2130706433/", "https://0x7f.1/", "https://[::ffff:127.0.0.1]/"]) expect(whyNotPublic(sneaky), sneaky).not.toBeNull();
  });

  it("is strict unless the process says it is developing or testing", () => {
    delete process.env.NODE_ENV;
    expect(whyNotPublic("http://127.0.0.1:9999/hook", { path: true })).not.toBeNull();
  });

  it("refuses a private address when it connects, whatever the name", async () => {
    process.env.NODE_ENV = "production";
    // localhost.localtest.me-style names resolve to loopback; "localhost" itself is refused before DNS
    await expect(publicRequest("https://localhost/x", { method: "GET" })).rejects.toThrow(/public host name|private network/);
    await expect(publicRequest("https://127.0.0.1/x", { method: "GET" })).rejects.toThrow(/private network/);
  });

  it("allows local stand-ins while developing and testing", async () => {
    process.env.NODE_ENV = "test";
    expect(whyNotPublic("http://127.0.0.1:9999/hook", { path: true })).toBeNull();
    expect(strict()).toBe(false);
  });
});
