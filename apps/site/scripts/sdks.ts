/**
 * Generates the client libraries, the curl examples and the Postman collection from the OpenAPI document
 * (server/features/extapi-spec.ts openapi()), in two forms (docs/sdks.md):
 *   - sdks/<language>/   a package for each registry: TypeScript and Node (npm), Python (PyPI), PHP (Packagist),
 *                        Go (a module in this repository) and Ruby (RubyGems), with its manifest, README and tests
 *   - web/public/sdk/    the same clients as single files to download, plus curl.sh, the Postman collection, openapi.json
 * Each client is a small hand-written core (auth, retries with backoff and Retry-After, an Idempotency-Key on every
 * POST so retries never act twice, problem-details errors, pages followed for you, NDJSON exports streamed) and one
 * generated method per operation.
 *
 *   mise run sdk           write them (pnpm exec tsx scripts/sdks.ts)
 *   mise run sdk -- --check   fail if any is out of date (tests/sdks.test.ts runs this too)
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

process.env.DATABASE_URL ??= "postgres://sdk@127.0.0.1:1/none";   // the spec module imports the db client; it never connects
const { openapi } = await import("../server/features/extapi-spec.js");

const ORIGIN = "https://internetadventurer.com";
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");   // apps/site
const REPO = join(ROOT, "..", "..");                                   // the repository root, where sdks/ lives
const at = (rel: string) => join(rel.startsWith("sdks/") ? REPO : ROOT, rel);
/** One version for every library, kept in sdks/VERSION and moved by `mise run sdk:release -- <version>`. */
const VERSION = readFileSync(at("sdks/VERSION"), "utf8").trim();
/** Go puts a major version of 2 or more in the module path (go.dev/ref/mod#major-version-suffixes). */
const MAJOR = Number(VERSION.split(".")[0]);
const GO_MODULE = `github.com/internetadventurer/internetadventurer/sdks/go${MAJOR >= 2 ? `/v${MAJOR}` : ""}`;

type P = { name: string; in: "path" | "query" | "body"; required: boolean; type: string; description: string };
export type Operation = { id: string; method: string; path: string; tag: string; summary: string; scope: string | null; stream: boolean;
  params: P[]; example: any; status: number; page?: { param: string; next: string; items: string } };

/** The operations, read back out of the OpenAPI document. */
export function operations(spec = openapi(ORIGIN)): Operation[] {
  const out: Operation[] = [];
  for (const [path, methods] of Object.entries<any>(spec.paths)) for (const [method, o] of Object.entries<any>(methods)) {
    const params: P[] = (o.parameters ?? []).filter((p: any) => !p.$ref).map((p: any) => ({ name: p.name, in: p.in, required: Boolean(p.required), type: p.schema?.type ?? "string", description: p.description ?? "" }));
    const body = o.requestBody?.content?.["application/json"]?.schema?.properties ?? {};
    for (const [name, s] of Object.entries<any>(body)) params.push({ name, in: "body", required: false, type: s.type ?? "string", description: s.description ?? "" });
    const [status, res] = Object.entries<any>(o.responses).find(([k]) => k.startsWith("2"))!;
    const example = Object.values<any>(res.content ?? {})[0]?.example;
    const op: Operation = { id: o.operationId, method: method.toUpperCase(), path, tag: o.tags?.[0] ?? "", summary: o.summary, scope: o["x-scope"] ?? (o.security?.length ? "any" : null),
      stream: Boolean(o["x-stream"]), params, example, status: Number(status) };
    const cursor = [["cursor", "next_cursor"], ["before", "next_before"], ["from", "next_from"]].find(([p, n]) => params.some((x) => x.name === p && x.in === "query") && example && n in example);
    const items = example && typeof example === "object" ? Object.keys(example).find((k) => Array.isArray(example[k])) : undefined;
    if (cursor && items) op.page = { param: cursor[0], next: cursor[1], items };
    out.push(op);
  }
  return out;
}

const snake = (s: string) => s.replace(/[A-Z]/g, (m) => `_${m.toLowerCase()}`).replace(/\./g, "_");
const pascal = (s: string) => s[0].toUpperCase() + s.slice(1);
const pathParams = (o: Operation) => o.params.filter((p) => p.in === "path");
const optParams = (o: Operation) => o.params.filter((p) => p.in !== "path");
const exampleArgs = (o: Operation) => {
  const ex: Record<string, unknown> = {};
  for (const p of optParams(o)) if (p.required) ex[p.name] = p.type === "number" || p.type === "integer" ? 1 : p.type === "array" ? [] : p.type === "object" ? {} : "…";
  return ex;
};

// -------------------------------------------------------------------------------------------------------- TypeScript
function tsType(v: any, depth = 0): string {
  if (v === null || v === undefined) return "unknown";
  if (Array.isArray(v)) return v.length ? `${tsType(v[0], depth)}[]` : "unknown[]";
  if (typeof v === "object") {
    if (depth > 3) return "Record<string, unknown>";
    const pad = "  ".repeat(depth + 1);
    return `{\n${Object.entries(v).map(([k, x]) => `${pad}${/^[a-z_][a-z0-9_]*$/i.test(k) ? k : JSON.stringify(k)}?: ${tsType(x, depth + 1)};`).join("\n")}\n${"  ".repeat(depth)}}`;
  }
  return typeof v === "number" ? "number" : typeof v === "boolean" ? "boolean" : "string";
}
const tsParam = (p: P) => (p.type === "number" || p.type === "integer" ? "number" : p.type === "array" ? "unknown[]" : p.type === "object" ? "Record<string, unknown>" : p.type === "boolean" ? "boolean" : "string");

function typescript(ops: Operation[], js = false): string {
  const T = (s: string) => (js ? "" : s);
  const lines: string[] = [];
  lines.push(`// Internet Adventurer API client for ${js ? "Node.js 20+ (plain JavaScript, ES modules)" : "TypeScript, Node.js 20+, Deno, Bun and browsers"}. Generated from the OpenAPI document by scripts/sdks.ts; do not edit.
//
//   import { InternetAdventurer } from "./internetadventurer${js ? ".mjs" : ""}";
//   const ia = new InternetAdventurer({ token: process.env.IA_TOKEN });
//   for await (const k of ia.listCheckinsAll({ q: "coffee" })) console.log(k.place?.name);
//
// Reference: ${ORIGIN}/platform/documentation/reference
export const VERSION = "${VERSION}";
export const BASE_URL = "${ORIGIN}/api/external/v1";
`);
  if (!js) lines.push(`export type Options = { token?: string; baseUrl?: string; maxRetries?: number; timeoutMs?: number; fetch?: typeof fetch };
`);
  lines.push(`/** The API said no: an RFC 9457 problem. */
export class ApiError extends Error {
${js ? "" : "  status: number; title?: string; detail?: string; hint?: string; requestId?: string; body: unknown;\n"}  constructor(status${T(": number")}, body${T(": any")}, requestId${T("?: string | null")}) {
    super(\`\${status}: \${body?.detail ?? body?.title ?? "request failed"}\`);
    this.name = "ApiError"; this.status = status; this.body = body;
    this.title = body?.title; this.detail = body?.detail; this.hint = body?.hint; this.requestId = body?.request_id ?? requestId ?? undefined;
  }
}

const sleep = (ms${T(": number")}) => new Promise((ok) => setTimeout(ok, ms));
const retryable = (s${T(": number")}) => s === 429 || s >= 500;

export class InternetAdventurer {
${js ? "" : "  private token?: string; private baseUrl: string; private maxRetries: number; private timeoutMs: number; private fetch: typeof fetch;\n"}  constructor(o${T(": Options")} = {}) {
    this.token = o.token; this.baseUrl = (o.baseUrl ?? BASE_URL).replace(/\\/$/, ""); this.maxRetries = o.maxRetries ?? 2;
    this.timeoutMs = o.timeoutMs ?? 30_000; this.fetch = o.fetch ?? globalThis.fetch.bind(globalThis);
  }

  /** One request. Retries 429 and 5xx with backoff (honouring Retry-After); a POST carries an Idempotency-Key, so a
   * retried write acts once. PATCH is retried only on 429. */
  async request(method${T(": string")}, path${T(": string")}, query${T("?: Record<string, unknown>")}, body${T("?: unknown")}, raw = false)${T(": Promise<any>")} {
    const url = new URL(this.baseUrl + path);
    for (const [k, v] of Object.entries(query ?? {})) if (v !== undefined && v !== null) url.searchParams.set(k, String(v));
    const headers${T(": Record<string, string>")} = { accept: "application/json", "user-agent": \`internetadventurer-${js ? "node" : "typescript"}/\${VERSION}\` };
    if (this.token) headers.authorization = \`Bearer \${this.token}\`;
    if (body !== undefined) headers["content-type"] = "application/json";
    if (method === "POST") headers["idempotency-key"] = crypto.randomUUID();
    for (let attempt = 0; ; attempt++) {
      const r = await this.fetch(url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(this.timeoutMs) });
      if (r.ok) return raw ? r : r.status === 204 ? null : r.json();
      const again = attempt < this.maxRetries && (retryable(r.status) && (method !== "PATCH" || r.status === 429));
      if (!again) throw new ApiError(r.status, await r.json().catch(() => ({ detail: r.statusText })), r.headers.get("x-request-id"));
      const wait = Number(r.headers.get("retry-after"));
      await sleep(Number.isFinite(wait) && wait > 0 ? Math.min(wait, 60) * 1000 : 500 * 2 ** attempt);
    }
  }

  /** Follows pages for a listing operation, yielding each item. */
  async *paginate(method${T(": string")}, path${T(": string")}, query${T(": Record<string, unknown>")}, cursor${T(": string")}, next${T(": string")}, items${T(": string")})${T(": AsyncGenerator<any>")} {
    let q = { ...query };
    for (;;) {
      const page = await this.request(method, path, q);
      yield* page[items] ?? [];
      if (page[next] == null) return;
      q = { ...q, [cursor]: page[next] };
    }
  }

  /** Streams an NDJSON export, one parsed object at a time. */
  async *stream(path${T(": string")}, query${T("?: Record<string, unknown>")})${T(": AsyncGenerator<any>")} {
    const r = await this.request("GET", path, query, undefined, true);
    const reader = r.body.pipeThrough(new TextDecoderStream()).getReader();
    let buf = "";
    for (;;) {
      const { value, done } = await reader.read();
      buf += value ?? "";
      let i;
      while ((i = buf.indexOf("\\n")) >= 0) { const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (line) yield JSON.parse(line); }
      if (done) { if (buf.trim()) yield JSON.parse(buf); return; }
    }
  }
`);
  for (const o of ops) {
    const pp = pathParams(o), rest = optParams(o);
    const restReq = rest.some((p) => p.required);
    const P = `${pascal(o.id)}Params`;
    const args = [...pp.map((p) => `${p.name}${T(": string")}`), ...(rest.length ? [`params${T(`${restReq ? "" : "?"}: ${P}`)}`] : [])];
    if (js && rest.length && !restReq) args[args.length - 1] = "params = {}";
    const path = "`" + o.path.replace(/\{(\w+)\}/g, (_, n) => `\${encodeURIComponent(${n})}`) + "`";
    const q = rest.filter((p) => p.in === "query").map((p) => p.name), b = rest.filter((p) => p.in === "body").map((p) => p.name);
    const pick = (names: string[]) => `{ ${names.map((n) => (/^[a-z_][a-z0-9_]*$/i.test(n) ? `${n}: params${restReq || js ? "" : "?"}.${n}` : `"${n}": params${restReq || js ? "" : "?"}["${n}"]`)).join(", ")} }`;
    const R = `${pascal(o.id)}Response`;
    lines.push(`  /** ${o.summary}.${o.scope && o.scope !== "any" ? ` Scope: ${o.scope}.` : o.scope ? "" : " No credential needed."} ${o.method} ${o.path} */`);
    if (o.stream) {
      lines.push(`  ${o.id}(${args.join(", ")})${T(`: AsyncGenerator<${R}>`)} { return this.stream(${path}${q.length ? `, ${pick(q)}` : ""}); }`);
    } else {
      lines.push(`  ${o.id}(${args.join(", ")})${T(`: Promise<${R}>`)} { return this.request("${o.method}", ${path}${q.length ? `, ${pick(q)}` : b.length ? ", undefined" : ""}${b.length ? `, ${pick(b)}` : ""}); }`);
      if (o.page) {
        const item = `NonNullable<${R}["${o.page.items}"]>[number]`;
        lines.push(`  /** Every item of ${o.id}, following pages. */`);
        lines.push(`  ${o.id}All(${args.join(", ")})${T(`: AsyncGenerator<${item}>`)} { return this.paginate("${o.method}", ${path}, ${pick(q)}, "${o.page.param}", "${o.page.next}", "${o.page.items}"); }`);
      }
    }
  }
  lines.push("}\n");
  if (!js) {
    lines.push("// ---- parameter and response types, from the OpenAPI document and its examples");
    for (const o of ops) {
      const rest = optParams(o);
      if (rest.length) lines.push(`export type ${pascal(o.id)}Params = {\n${rest.map((p) => `  /** ${p.description.replace(/\*\//g, "")} */\n  ${/^[a-z_][a-z0-9_]*$/i.test(p.name) ? p.name : JSON.stringify(p.name)}${p.required ? "" : "?"}: ${tsParam(p)};`).join("\n")}\n};`);
      lines.push(`export type ${pascal(o.id)}Response = ${tsType(o.example)};`);
    }
  }
  return lines.join("\n") + "\n";
}

// ------------------------------------------------------------------------------------------------------------ Python
function python(ops: Operation[]): string {
  const L: string[] = [`"""Internet Adventurer API client (Python 3.11+, needs httpx). Generated from the OpenAPI document by scripts/sdks.ts.

    from internetadventurer import Client
    with Client(os.environ["IA_TOKEN"]) as ia:
        for k in ia.list_checkins_all(q="coffee"):     # follows pages for you
            print(k["place"]["name"])
        ia.propose_place_change(place_id, changes={"name": "Café Central"}, note="Renamed in 2026")

Reference: ${ORIGIN}/platform/documentation/reference
"""
from __future__ import annotations

import json
import time
import uuid
from collections.abc import Iterator
from typing import Any

import httpx

__version__ = "${VERSION}"
BASE_URL = "${ORIGIN}/api/external/v1"


class ApiError(Exception):
    """The API said no: an RFC 9457 problem. \`status\`, \`title\`, \`detail\`, \`hint\` and \`request_id\` say why."""

    def __init__(self, status: int, body: dict[str, Any], request_id: str | None = None) -> None:
        super().__init__(f"{status}: {body.get('detail') or body.get('title') or 'request failed'}")
        self.status, self.body = status, body
        self.title, self.detail, self.hint = body.get("title"), body.get("detail"), body.get("hint")
        self.request_id = body.get("request_id") or request_id


def _clean(d: dict[str, Any]) -> dict[str, Any]:
    return {k: v for k, v in d.items() if v is not None}


class Client:
    """One instance per credential; safe to reuse. Retries 429 and 5xx with backoff (honouring Retry-After); every POST
    carries an Idempotency-Key, so a retried write acts once."""

    def __init__(self, token: str | None = None, *, base_url: str = BASE_URL, timeout: float = 30, max_retries: int = 2) -> None:
        headers = {"User-Agent": f"internetadventurer-python/{__version__}", "Accept": "application/json"}
        if token:
            headers["Authorization"] = f"Bearer {token}"
        self._http = httpx.Client(base_url=base_url, headers=headers, timeout=timeout)
        self._retries = max_retries

    def __enter__(self) -> "Client":
        return self

    def __exit__(self, *_: object) -> None:
        self.close()

    def close(self) -> None:
        self._http.close()

    def _send(self, method: str, path: str, params: dict[str, Any] | None = None, body: dict[str, Any] | None = None, stream: bool = False) -> httpx.Response:
        headers = {"Idempotency-Key": str(uuid.uuid4())} if method == "POST" else {}
        for attempt in range(self._retries + 1):
            req = self._http.build_request(method, path, params=_clean(params or {}), json=_clean(body) if body is not None else None, headers=headers)
            r = self._http.send(req, stream=stream)
            if r.is_success:
                return r
            again = attempt < self._retries and (r.status_code == 429 or (r.status_code >= 500 and method != "PATCH"))
            if not again:
                r.read()
                try:
                    problem = r.json()
                except ValueError:
                    problem = {"detail": r.text}
                raise ApiError(r.status_code, problem, r.headers.get("x-request-id"))
            r.close()
            wait = r.headers.get("retry-after")
            time.sleep(min(float(wait), 60) if wait and wait.isdigit() else 0.5 * 2**attempt)
        raise AssertionError("unreachable")

    def request(self, method: str, path: str, params: dict[str, Any] | None = None, body: dict[str, Any] | None = None) -> Any:
        r = self._send(method, path, params, body)
        return None if r.status_code == 204 else r.json()

    def paginate(self, path: str, params: dict[str, Any], cursor: str, next_key: str, items: str) -> Iterator[dict[str, Any]]:
        params = dict(params)
        while True:
            page = self.request("GET", path, params)
            yield from page.get(items) or []
            if page.get(next_key) is None:
                return
            params[cursor] = page[next_key]

    def stream(self, path: str, params: dict[str, Any] | None = None) -> Iterator[dict[str, Any]]:
        r = self._send("GET", path, params, stream=True)
        try:
            for line in r.iter_lines():
                if line.strip():
                    yield json.loads(line)
        finally:
            r.close()
`];
  const py = (p: P) => (p.type === "number" ? "float" : p.type === "integer" ? "int" : p.type === "array" ? "list[Any]" : p.type === "object" ? "dict[str, Any]" : "str");
  const kw = (n: string) => (["from", "with", "in", "is"].includes(n) ? `${n}_` : snake(n));
  for (const o of ops) {
    const pp = pathParams(o), rest = optParams(o);
    const sig = ["self", ...pp.map((p) => `${snake(p.name)}: str`), ...(rest.length ? ["*", ...rest.filter((p) => p.required).map((p) => `${kw(p.name)}: ${py(p)}`), ...rest.filter((p) => !p.required).map((p) => `${kw(p.name)}: ${py(p)} | None = None`)] : [])];
    const path = `f"${o.path.replace(/\{(\w+)\}/g, (_, n) => `{${snake(n)}}`)}"`;
    const dict = (ps: P[]) => `{${ps.map((p) => `"${p.name}": ${kw(p.name)}`).join(", ")}}`;
    const q = rest.filter((p) => p.in === "query"), b = rest.filter((p) => p.in === "body");
    const name = snake(o.id);
    const doc = `        """${o.summary}.${o.scope && o.scope !== "any" ? ` Scope: ${o.scope}.` : o.scope ? "" : " No credential needed."} ${o.method} ${o.path}"""`;
    if (o.stream) L.push(`    def ${name}(${sig.join(", ")}) -> Iterator[dict[str, Any]]:\n${doc}\n        return self.stream(${path}${q.length ? `, ${dict(q)}` : ""})\n`);
    else {
      L.push(`    def ${name}(${sig.join(", ")}) -> Any:\n${doc}\n        return self.request("${o.method}", ${path}${q.length ? `, ${dict(q)}` : b.length ? ", None" : ""}${b.length ? `, ${dict(b)}` : ""})\n`);
      if (o.page) L.push(`    def ${name}_all(${sig.join(", ")}) -> Iterator[dict[str, Any]]:\n        """Every item of ${name}, following pages."""\n        return self.paginate(${path}, ${dict(q)}, "${o.page.param}", "${o.page.next}", "${o.page.items}")\n`);
    }
  }
  return L.join("\n");
}

// --------------------------------------------------------------------------------------------------------------- PHP
function php(ops: Operation[]): string {
  const L: string[] = [`<?php
// Internet Adventurer API client (PHP 8.1+, curl and json extensions). Generated from the OpenAPI document by scripts/sdks.ts.
//
//   require 'InternetAdventurer.php';
//   $ia = new InternetAdventurer\\Client(getenv('IA_TOKEN'));
//   foreach ($ia->listCheckinsAll(['q' => 'coffee']) as $k) echo $k['place']['name'], "\\n";
//
// Reference: ${ORIGIN}/platform/documentation/reference
declare(strict_types=1);

namespace InternetAdventurer;

final class ApiError extends \\RuntimeException
{
    public function __construct(public readonly int $status, public readonly array $body, public readonly ?string $requestId = null)
    {
        parent::__construct($status . ': ' . ($body['detail'] ?? $body['title'] ?? 'request failed'), $status);
    }
}

final class Client
{
    public const VERSION = '${VERSION}';
    public const BASE_URL = '${ORIGIN}/api/external/v1';

    public function __construct(private ?string $token = null, private string $baseUrl = self::BASE_URL, private int $maxRetries = 2, private int $timeout = 30) {}

    /** One request. Retries 429 and 5xx with backoff (honouring Retry-After); a POST carries an Idempotency-Key. */
    public function request(string $method, string $path, array $query = [], ?array $body = null, bool $raw = false): mixed
    {
        $query = array_filter($query, fn ($v) => $v !== null);
        $url = rtrim($this->baseUrl, '/') . $path . ($query ? '?' . http_build_query($query) : '');
        $headers = ['Accept: application/json', 'User-Agent: internetadventurer-php/' . self::VERSION];
        if ($this->token) $headers[] = 'Authorization: Bearer ' . $this->token;
        if ($method === 'POST') $headers[] = 'Idempotency-Key: ' . bin2hex(random_bytes(16));
        $payload = $body === null ? null : json_encode(array_filter($body, fn ($v) => $v !== null), JSON_THROW_ON_ERROR);
        if ($payload !== null) $headers[] = 'Content-Type: application/json';
        for ($attempt = 0; ; $attempt++) {
            $respHeaders = [];
            $ch = curl_init($url);
            curl_setopt_array($ch, [CURLOPT_CUSTOMREQUEST => $method, CURLOPT_HTTPHEADER => $headers, CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => $this->timeout,
                CURLOPT_HEADERFUNCTION => function ($c, $h) use (&$respHeaders) { $p = explode(':', $h, 2); if (count($p) === 2) $respHeaders[strtolower(trim($p[0]))] = trim($p[1]); return strlen($h); }]);
            if ($payload !== null) curl_setopt($ch, CURLOPT_POSTFIELDS, $payload);
            $text = curl_exec($ch);
            $status = (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
            curl_close($ch);
            if ($status >= 200 && $status < 300) return $raw ? (string) $text : ($status === 204 ? null : json_decode((string) $text, true, 512, JSON_THROW_ON_ERROR));
            $again = $attempt < $this->maxRetries && ($status === 429 || ($status >= 500 && $method !== 'PATCH') || $status === 0);
            if (!$again) { $problem = json_decode((string) $text, true) ?: ['detail' => (string) $text]; throw new ApiError($status, $problem, $problem['request_id'] ?? $respHeaders['x-request-id'] ?? null); }
            $wait = (int) ($respHeaders['retry-after'] ?? 0);
            usleep($wait > 0 ? min($wait, 60) * 1_000_000 : (int) (500_000 * 2 ** $attempt));
        }
    }

    /** Follows pages for a listing operation, yielding each item. */
    public function paginate(string $path, array $query, string $cursor, string $next, string $items): \\Generator
    {
        while (true) {
            $page = $this->request('GET', $path, $query);
            yield from $page[$items] ?? [];
            if (($page[$next] ?? null) === null) return;
            $query[$cursor] = $page[$next];
        }
    }

    /** An NDJSON export, one decoded array a line. */
    public function stream(string $path, array $query = []): \\Generator
    {
        foreach (explode("\\n", $this->request('GET', $path, $query, null, true)) as $line) if (trim($line) !== '') yield json_decode($line, true, 512, JSON_THROW_ON_ERROR);
    }
`];
  for (const o of ops) {
    const pp = pathParams(o), rest = optParams(o);
    const q = rest.filter((p) => p.in === "query"), b = rest.filter((p) => p.in === "body");
    const sig = [...pp.map((p) => `string $${p.name}`), ...(rest.length ? [`array $params = []`] : [])].join(", ");
    const path = `"${o.path.replace(/\{(\w+)\}/g, (_, n) => `" . rawurlencode($${n}) . "`)}"`.replace(/ \. ""$/, "");
    const pick = (ps: P[]) => `array_intersect_key($params, array_flip([${ps.map((p) => `'${p.name}'`).join(", ")}]))`;
    L.push(`    /** ${o.summary}.${o.scope && o.scope !== "any" ? ` Scope: ${o.scope}.` : o.scope ? "" : " No credential needed."} ${o.method} ${o.path}${rest.length ? ` — params: ${rest.map((p) => p.name).join(", ")}` : ""} */`);
    if (o.stream) L.push(`    public function ${o.id}(${sig}): \\Generator { return $this->stream(${path}${q.length ? `, ${pick(q)}` : ""}); }\n`);
    else {
      L.push(`    public function ${o.id}(${sig}): mixed { return $this->request('${o.method}', ${path}${q.length ? `, ${pick(q)}` : b.length ? ", []" : ""}${b.length ? `, ${pick(b)}` : ""}); }\n`);
      if (o.page) L.push(`    /** Every item of ${o.id}, following pages. */\n    public function ${o.id}All(${sig}): \\Generator { return $this->paginate(${path}, ${pick(q)}, '${o.page.param}', '${o.page.next}', '${o.page.items}'); }\n`);
    }
  }
  L.push("}\n");
  return L.join("\n");
}

// ---------------------------------------------------------------------------------------------------------------- Go
function golang(ops: Operation[]): string {
  const L: string[] = [`// Package internetadventurer is a client for the Internet Adventurer API (Go 1.22+, standard library only).
// Generated from the OpenAPI document by scripts/sdks.ts; do not edit.
//
//	ia := internetadventurer.New(os.Getenv("IA_TOKEN"))
//	err := ia.ListCheckinsAll(ctx, internetadventurer.Params{"q": "coffee"}, func(k map[string]any) bool {
//		fmt.Println(k["place"].(map[string]any)["name"]); return true
//	})
//
// Reference: ${ORIGIN}/platform/documentation/reference
package internetadventurer

import (
	"bufio"
	"bytes"
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"
)

// Version of this client.
const Version = "${VERSION}"

// BaseURL is the API's address.
const BaseURL = "${ORIGIN}/api/external/v1"

// Params holds an operation's query or body fields by their API names.
type Params map[string]any

// Object is a decoded JSON object.
type Object = map[string]any

// APIError is an RFC 9457 problem the API answered with.
type APIError struct {
	Status    int
	Title     string \`json:"title"\`
	Detail    string \`json:"detail"\`
	Hint      string \`json:"hint"\`
	RequestID string \`json:"request_id"\`
}

func (e *APIError) Error() string { return fmt.Sprintf("%d: %s", e.Status, e.Detail) }

// Client is safe for concurrent use. Retries 429 and 5xx with backoff (honouring Retry-After); every POST carries an
// Idempotency-Key, so a retried write acts once.
type Client struct {
	Token      string
	BaseURL    string
	MaxRetries int
	HTTP       *http.Client
}

// New makes a client for a key (ia_key_…) or an OAuth access token (ia_at_…); "" for open data only.
func New(token string) *Client {
	return &Client{Token: token, BaseURL: BaseURL, MaxRetries: 2, HTTP: &http.Client{Timeout: 30 * time.Second}}
}

func pick(p Params, names ...string) Params {
	out := Params{}
	for _, n := range names {
		if v, ok := p[n]; ok && v != nil {
			out[n] = v
		}
	}
	return out
}

func (c *Client) send(ctx context.Context, method, path string, query, body Params) (*http.Response, error) {
	u, err := url.Parse(strings.TrimRight(c.BaseURL, "/") + path)
	if err != nil {
		return nil, err
	}
	q := u.Query()
	for k, v := range query {
		q.Set(k, fmt.Sprint(v))
	}
	u.RawQuery = q.Encode()
	var payload []byte
	if body != nil {
		if payload, err = json.Marshal(body); err != nil {
			return nil, err
		}
	}
	key := ""
	if method == http.MethodPost {
		b := make([]byte, 16)
		_, _ = rand.Read(b)
		key = hex.EncodeToString(b)
	}
	for attempt := 0; ; attempt++ {
		req, err := http.NewRequestWithContext(ctx, method, u.String(), bytes.NewReader(payload))
		if err != nil {
			return nil, err
		}
		req.Header.Set("Accept", "application/json")
		req.Header.Set("User-Agent", "internetadventurer-go/"+Version)
		if c.Token != "" {
			req.Header.Set("Authorization", "Bearer "+c.Token)
		}
		if body != nil {
			req.Header.Set("Content-Type", "application/json")
		}
		if key != "" {
			req.Header.Set("Idempotency-Key", key)
		}
		r, err := c.HTTP.Do(req)
		if err != nil {
			return nil, err
		}
		if r.StatusCode < 300 {
			return r, nil
		}
		again := attempt < c.MaxRetries && (r.StatusCode == 429 || (r.StatusCode >= 500 && method != http.MethodPatch))
		if !again {
			defer r.Body.Close()
			e := &APIError{Status: r.StatusCode, RequestID: r.Header.Get("X-Request-Id")}
			_ = json.NewDecoder(r.Body).Decode(e)
			return nil, e
		}
		r.Body.Close()
		wait := time.Duration(500*(1<<attempt)) * time.Millisecond
		if s, err := strconv.Atoi(r.Header.Get("Retry-After")); err == nil && s > 0 {
			wait = time.Duration(min(s, 60)) * time.Second
		}
		select {
		case <-ctx.Done():
			return nil, ctx.Err()
		case <-time.After(wait):
		}
	}
}

// Request makes one call and decodes the JSON answer.
func (c *Client) Request(ctx context.Context, method, path string, query, body Params) (Object, error) {
	r, err := c.send(ctx, method, path, query, body)
	if err != nil {
		return nil, err
	}
	defer r.Body.Close()
	out := Object{}
	if r.StatusCode == http.StatusNoContent {
		return out, nil
	}
	return out, json.NewDecoder(r.Body).Decode(&out)
}

// Paginate follows pages of a listing, calling each with every item until it returns false.
func (c *Client) Paginate(ctx context.Context, path string, query Params, cursor, next, items string, each func(Object) bool) error {
	q := Params{}
	for k, v := range query {
		q[k] = v
	}
	for {
		page, err := c.Request(ctx, http.MethodGet, path, q, nil)
		if err != nil {
			return err
		}
		list, _ := page[items].([]any)
		for _, it := range list {
			if o, ok := it.(Object); ok && !each(o) {
				return nil
			}
		}
		if page[next] == nil {
			return nil
		}
		q[cursor] = page[next]
	}
}

// Stream reads an NDJSON export, calling each with every line until it returns false.
func (c *Client) Stream(ctx context.Context, path string, query Params, each func(Object) bool) error {
	r, err := c.send(ctx, http.MethodGet, path, query, nil)
	if err != nil {
		return err
	}
	defer r.Body.Close()
	s := bufio.NewScanner(r.Body)
	s.Buffer(make([]byte, 1<<20), 1<<24)
	for s.Scan() {
		if len(bytes.TrimSpace(s.Bytes())) == 0 {
			continue
		}
		o := Object{}
		if err := json.Unmarshal(s.Bytes(), &o); err != nil {
			return err
		}
		if !each(o) {
			return nil
		}
	}
	if err := s.Err(); err != io.EOF {
		return err
	}
	return nil
}
`];
  const gid = (n: string) => (n === "id" ? "id" : n.replace(/_(\w)/g, (_, c) => c.toUpperCase()));
  for (const o of ops) {
    const pp = pathParams(o), rest = optParams(o);
    const q = rest.filter((p) => p.in === "query"), b = rest.filter((p) => p.in === "body");
    const args = ["ctx context.Context", ...pp.map((p) => `${gid(p.name)} string`), ...(rest.length ? ["p Params"] : [])];
    const path = `"${o.path.replace(/\{(\w+)\}/g, (_, n) => `" + url.PathEscape(${gid(n)}) + "`)}"`.replace(/ \+ ""$/, "");
    const pk = (ps: P[]) => (ps.length ? `pick(p, ${ps.map((x) => `"${x.name}"`).join(", ")})` : "nil");
    const doc = `// ${pascal(o.id)}: ${o.summary}.${o.scope && o.scope !== "any" ? ` Scope: ${o.scope}.` : o.scope ? "" : " No credential needed."} ${o.method} ${o.path}${rest.length ? ` — params: ${rest.map((x) => x.name).join(", ")}` : ""}`;
    if (o.stream) L.push(`${doc}\nfunc (c *Client) ${pascal(o.id)}(${[...args, "each func(Object) bool"].join(", ")}) error {\n\treturn c.Stream(ctx, ${path}, ${pk(q)}, each)\n}\n`);
    else {
      L.push(`${doc}\nfunc (c *Client) ${pascal(o.id)}(${args.join(", ")}) (Object, error) {\n\treturn c.Request(ctx, "${o.method}", ${path}, ${pk(q)}, ${b.length ? pk(b) : "nil"})\n}\n`);
      if (o.page) L.push(`// ${pascal(o.id)}All calls each with every item of ${pascal(o.id)}, following pages, until it returns false.\nfunc (c *Client) ${pascal(o.id)}All(${[...args, "each func(Object) bool"].join(", ")}) error {\n\treturn c.Paginate(ctx, ${path}, ${pk(q)}, "${o.page.param}", "${o.page.next}", "${o.page.items}", each)\n}\n`);
    }
  }
  return L.join("\n");
}

// -------------------------------------------------------------------------------------------------------------- Ruby
function ruby(ops: Operation[]): string {
  const L: string[] = [`# frozen_string_literal: true

# Internet Adventurer API client (Ruby 3.1+, standard library only). Generated from the OpenAPI document by scripts/sdks.ts.
#
#   require_relative "internetadventurer"
#   ia = InternetAdventurer::Client.new(ENV.fetch("IA_TOKEN"))
#   ia.list_checkins_all(q: "coffee") { |k| puts k["place"]["name"] }
#
# Reference: ${ORIGIN}/platform/documentation/reference
require "json"
require "net/http"
require "securerandom"
require "uri"

module InternetAdventurer
  VERSION = "${VERSION}"
  BASE_URL = "${ORIGIN}/api/external/v1"

  # The API said no: an RFC 9457 problem.
  class ApiError < StandardError
    attr_reader :status, :body, :title, :detail, :hint, :request_id

    def initialize(status, body, request_id = nil)
      @status, @body = status, body
      @title, @detail, @hint = body["title"], body["detail"], body["hint"]
      @request_id = body["request_id"] || request_id
      super("#{status}: #{@detail || @title || 'request failed'}")
    end
  end

  # One instance per credential. Retries 429 and 5xx with backoff (honouring Retry-After); every POST carries an
  # Idempotency-Key, so a retried write acts once.
  class Client
    def initialize(token = nil, base_url: BASE_URL, max_retries: 2, timeout: 30)
      @token, @base, @retries, @timeout = token, base_url.chomp("/"), max_retries, timeout
    end

    def request(method, path, query = {}, body = nil, raw: false)
      uri = URI(@base + path)
      query = query.compact
      uri.query = URI.encode_www_form(query) unless query.empty?
      key = method == "POST" ? SecureRandom.uuid : nil
      attempt = 0
      loop do
        req = Net::HTTPGenericRequest.new(method, !body.nil?, true, uri.request_uri)
        req["Accept"] = "application/json"
        req["User-Agent"] = "internetadventurer-ruby/#{VERSION}"
        req["Authorization"] = "Bearer #{@token}" if @token
        req["Idempotency-Key"] = key if key
        unless body.nil?
          req["Content-Type"] = "application/json"
          req.body = JSON.generate(body.compact)
        end
        res = Net::HTTP.start(uri.host, uri.port, use_ssl: uri.scheme == "https", read_timeout: @timeout) { |http| http.request(req) }
        code = res.code.to_i
        return raw ? res.body : (code == 204 ? nil : JSON.parse(res.body)) if code < 300

        again = attempt < @retries && (code == 429 || (code >= 500 && method != "PATCH"))
        raise ApiError.new(code, (JSON.parse(res.body) rescue { "detail" => res.body.to_s }), res["x-request-id"]) unless again

        wait = res["retry-after"].to_i
        sleep(wait.positive? ? [wait, 60].min : 0.5 * (2**attempt))
        attempt += 1
      end
    end

    # Follows pages for a listing, yielding each item (an Enumerator without a block).
    def paginate(path, query, cursor, next_key, items, &block)
      return enum_for(:paginate, path, query, cursor, next_key, items) unless block

      query = query.dup
      loop do
        page = request("GET", path, query)
        (page[items] || []).each(&block)
        break if page[next_key].nil?

        query[cursor] = page[next_key]
      end
    end

    # An NDJSON export, yielding each line decoded.
    def stream(path, query = {})
      return enum_for(:stream, path, query) unless block_given?

      request("GET", path, query, raw: true).each_line { |l| yield JSON.parse(l) unless l.strip.empty? }
    end
`];
  const kw = (n: string) => (["from", "with", "in", "is"].includes(n) ? `#{n}` : snake(n));
  for (const o of ops) {
    const pp = pathParams(o), rest = optParams(o);
    const q = rest.filter((p) => p.in === "query"), b = rest.filter((p) => p.in === "body");
    const sig = [...pp.map((p) => snake(p.name)), ...(rest.length ? ["**params"] : [])].join(", ");
    const path = `"${o.path.replace(/\{(\w+)\}/g, (_, n) => `#{URI.encode_www_form_component(${snake(n)})}`)}"`;
    const pick = (ps: P[]) => `params.slice(${ps.map((p) => `:${p.name.includes(".") ? `"${p.name}"` : p.name}`).join(", ")}).transform_keys(&:to_s)`;
    void kw;
    L.push(`    # ${o.summary}.${o.scope && o.scope !== "any" ? ` Scope: ${o.scope}.` : o.scope ? "" : " No credential needed."} ${o.method} ${o.path}${rest.length ? ` -- params: ${rest.map((p) => p.name).join(", ")}` : ""}`);
    const name = snake(o.id);
    if (o.stream) L.push(`    def ${name}(${[sig, "&block"].filter(Boolean).join(", ")})\n      stream(${path}${q.length ? `, ${pick(q)}` : ", {}"}, &block)\n    end\n`);
    else {
      L.push(`    def ${name}(${sig})\n      request("${o.method}", ${path}${q.length ? `, ${pick(q)}` : b.length ? ", {}" : ""}${b.length ? `, ${pick(b)}` : ""})\n    end\n`);
      if (o.page) L.push(`    # Every item of ${name}, following pages.\n    def ${name}_all(${[sig, "&block"].filter(Boolean).join(", ")})\n      paginate(${path}, ${pick(q)}, "${o.page.param}", "${o.page.next}", "${o.page.items}", &block)\n    end\n`);
    }
  }
  L.push("  end\nend\n");
  return L.join("\n");
}

// -------------------------------------------------------------------------------------------- curl and Postman
function curl(ops: Operation[]): string {
  const L = [`#!/usr/bin/env bash
# Every Internet Adventurer API operation as a curl command. Generated from the OpenAPI document by scripts/sdks.ts.
# export IA_TOKEN=ia_key_…   (a key from ${ORIGIN}/platform/dashboard, or an OAuth access token)
# Ids below are placeholders: take real ones from the list calls.
set -euo pipefail
IA=\${IA_BASE:-${ORIGIN}/api/external/v1}
`];
  let tag = "";
  for (const o of ops) {
    if (o.tag !== tag) { L.push(`\n# ---- ${o.tag}`); tag = o.tag; }
    const path = o.path.replace(/\{(\w+)\}/g, (_, n) => `\${${n.toUpperCase()}:-${n === "slug" ? "lisbon-q597" : "ID"}}`);
    const q = optParams(o).filter((p) => p.in === "query" && p.required).map((p) => `${p.name}=…`);
    const body = Object.fromEntries(Object.entries(exampleArgs(o)).filter(([k]) => o.params.find((p) => p.name === k)?.in === "body"));
    const parts = [`curl -sS${o.method !== "GET" ? ` -X ${o.method}` : ""} "$IA${path}${q.length ? `?${q.join("&")}` : ""}"`];
    if (o.scope) parts.push(`-H "Authorization: Bearer $IA_TOKEN"`);
    if (o.method === "POST" && o.scope) parts.push(`-H "Idempotency-Key: $(uuidgen)"`);
    if (o.params.some((p) => p.in === "body")) parts.push(`-H "Content-Type: application/json" -d '${JSON.stringify(Object.keys(body).length ? body : {})}'`);
    L.push(`# ${o.summary}`, parts.join(" \\\n  "));
  }
  return L.join("\n") + "\n";
}

function postman(ops: Operation[]) {
  const folders = new Map<string, any[]>();
  for (const o of ops) {
    const raw = `{{baseUrl}}${o.path.replace(/\{(\w+)\}/g, ":$1")}`;
    const query = optParams(o).filter((p) => p.in === "query").map((p) => ({ key: p.name, value: "", description: p.description, disabled: !p.required }));
    const bodyParams = o.params.filter((p) => p.in === "body");
    const item = { name: o.summary, request: {
      method: o.method, description: `${o.scope && o.scope !== "any" ? `Scope: ${o.scope}. ` : ""}${o.method} ${o.path}`,
      header: o.method === "POST" && o.scope ? [{ key: "Idempotency-Key", value: "{{$guid}}" }] : [],
      ...(o.scope ? {} : { auth: { type: "noauth" } }),
      url: { raw: raw + (query.length ? `?${query.filter((x) => !x.disabled).map((x) => `${x.key}=`).join("&")}` : ""), host: ["{{baseUrl}}"],
        path: o.path.replace(/^\//, "").split("/").map((s) => s.replace(/\{(\w+)\}/g, ":$1")), query,
        variable: pathParams(o).map((p) => ({ key: p.name, value: "", description: p.description })) },
      ...(bodyParams.length ? { body: { mode: "raw", raw: JSON.stringify(exampleArgs(o), null, 2), options: { raw: { language: "json" } } } } : {}) },
      response: [{ name: "Example", code: o.status, header: [{ key: "Content-Type", value: o.stream ? "application/x-ndjson" : "application/json" }], body: JSON.stringify(o.example, null, 2) }] };
    (folders.get(o.tag) ?? folders.set(o.tag, []).get(o.tag)!).push(item);
  }
  return { info: { name: "Internet Adventurer API", _postman_id: "8f7c2a50-5f2e-4c3b-9a1d-1a2d0e946f78", version: VERSION,
    description: `Every operation, generated from the OpenAPI document. Set the token variable to a key from ${ORIGIN}/platform/dashboard. Reference: ${ORIGIN}/platform/documentation/reference`,
    schema: "https://schema.getpostman.com/json/collection/v2.1.0/collection.json" },
    auth: { type: "bearer", bearer: [{ key: "token", value: "{{token}}", type: "string" }] },
    variable: [{ key: "baseUrl", value: `${ORIGIN}/api/external/v1` }, { key: "token", value: "" }],
    item: [...folders].map(([name, item]) => ({ name, item })) };
}

const README = (lang: string, install: string, usage: string, test: string, extra = "") => `# Internet Adventurer API for ${lang}

The client for the [Internet Adventurer API](${ORIGIN}/platform/documentation): every operation as a method, with your
token sent for you, retries for 429s and 5xx (honouring \`Retry-After\`), an \`Idempotency-Key\` on every POST so a
retried write acts once, problem details raised as errors with the request id, pages followed by the \`…All\` methods,
and exports streamed. Version ${VERSION}, generated from the OpenAPI document; don't edit the client by hand.

## Install

${install}

## Use

${usage}

Get a key at ${ORIGIN}/platform/dashboard (your own data), or connect other members with OAuth 2.1
(${ORIGIN}/platform/documentation#oauth). Every operation and its parameters: ${ORIGIN}/platform/documentation/reference.

## Develop

${test}
${extra}
Built by \`mise run sdk\` in the internetadventurer/internetadventurer repository (\`scripts/sdks.ts\`); how the libraries are made,
tested, versioned and released: \`docs/sdks.md\`. Changes: [CHANGELOG](../CHANGELOG.md).
`;

/** Every generated file, by its path from the repository's root. */
export function files(): Record<string, string> {
  const spec = openapi(ORIGIN);
  const ops = operations(spec);
  const ts = typescript(ops), mjs = typescript(ops, true), py = python(ops), ph = php(ops), go = golang(ops), rb = ruby(ops);
  const json = (o: unknown) => JSON.stringify(o, null, 2) + "\n";
  return {
    // the downloads (/sdk/ on the site)
    "web/public/sdk/internetadventurer.ts": ts,
    "web/public/sdk/internetadventurer.mjs": mjs,
    "web/public/sdk/internetadventurer.py": py,
    "web/public/sdk/InternetAdventurer.php": ph,
    "web/public/sdk/internetadventurer.go": go,
    "web/public/sdk/internetadventurer.rb": rb,
    "web/public/sdk/curl.sh": curl(ops),
    "web/public/sdk/internetadventurer.postman_collection.json": json(postman(ops)),
    "web/public/sdk/openapi.json": json(spec),

    // TypeScript and Node: one npm package, ES modules with types
    "sdks/typescript/src/index.ts": ts,
    "sdks/typescript/package.json": json({
      name: "@internetadventurer/sdk", version: VERSION, description: "The Internet Adventurer API client for TypeScript and Node.js",
      license: "MIT", type: "module", main: "./dist/index.js", types: "./dist/index.d.ts",
      exports: { ".": { types: "./dist/index.d.ts", import: "./dist/index.js" } }, files: ["dist", "README.md"], sideEffects: false,
      engines: { node: ">=20" }, homepage: `${ORIGIN}/platform/documentation`, keywords: ["internetadventurer", "travel", "check-ins", "api", "sdk"],
      scripts: { build: "tsc -p tsconfig.json", test: "npm run build && node --test test/*.test.mjs", prepublishOnly: "npm test" },
      devDependencies: { typescript: "7.1.0-beta" },
    }),
    "sdks/typescript/tsconfig.json": json({ compilerOptions: { target: "es2022", module: "es2022", moduleResolution: "bundler", lib: ["es2022", "dom", "dom.iterable", "dom.asynciterable"],
      strict: true, declaration: true, outDir: "dist", rootDir: "src", skipLibCheck: true }, include: ["src"] }),
    "sdks/typescript/test/client.test.mjs": TS_TEST,
    "sdks/typescript/README.md": README("TypeScript and Node.js", "```sh\nnpm install @internetadventurer/sdk\n```",
      "```ts\nimport { InternetAdventurer, ApiError } from \"@internetadventurer/sdk\";\n\nconst ia = new InternetAdventurer({ token: process.env.IA_TOKEN });\nfor await (const k of ia.listCheckinsAll({ q: \"coffee\", from: \"2026-01-01\" })) console.log(k.at_iso, k.place?.name);\n\ntry {\n  await ia.proposePlaceChange(placeId, { changes: { name: \"Café Central\" }, note: \"Renamed in May.\" });\n} catch (e) {\n  if (e instanceof ApiError) console.error(e.status, e.detail, e.requestId);\n}\n```\n\nNode 20+, Deno, Bun and browsers; no dependencies. Parameter and response types come from the OpenAPI document.",
      "```sh\nnpm install && npm test   # builds dist/ and runs test/ against a stand-in fetch\n```"),
    "sdks/typescript/LICENSE": MIT,

    // Python: a PyPI package
    "sdks/python/src/internetadventurer/__init__.py": py,
    "sdks/python/src/internetadventurer/py.typed": "",
    "sdks/python/pyproject.toml": `[build-system]
requires = ["hatchling>=1.27"]
build-backend = "hatchling.build"

[project]
name = "internetadventurer"
version = "${VERSION}"
description = "The Internet Adventurer API client for Python"
readme = "README.md"
license = "MIT"
requires-python = ">=3.11"
dependencies = ["httpx>=0.27"]
keywords = ["internetadventurer", "travel", "check-ins", "api", "sdk"]
classifiers = ["Programming Language :: Python :: 3", "Typing :: Typed"]

[project.urls]
Documentation = "${ORIGIN}/platform/documentation"

[dependency-groups]
dev = ["pytest>=8"]

[tool.pytest.ini_options]
pythonpath = ["src"]
`,
    "sdks/python/tests/test_client.py": PY_TEST,
    "sdks/python/README.md": README("Python", "```sh\npip install internetadventurer   # or: uv add internetadventurer\n```",
      "```python\nimport os\nfrom internetadventurer import ApiError, Client\n\nwith Client(os.environ[\"IA_TOKEN\"]) as ia:\n    for k in ia.list_checkins_all(q=\"coffee\", from_=\"2026-01-01\"):\n        print(k[\"at_iso\"], k[\"place\"][\"name\"])\n    try:\n        ia.propose_place_change(place_id, changes={\"name\": \"Café Central\"}, note=\"Renamed in May.\")\n    except ApiError as e:\n        print(e.status, e.detail, e.request_id)\n```\n\nPython 3.11+, on httpx. Parameters that are Python keywords take a trailing underscore (\`from_\`, \`with_\`).",
      "```sh\nuv run --with httpx --with pytest pytest   # or: pip install -e . pytest && pytest\n```"),
    "sdks/python/LICENSE": MIT,

    // PHP: a Composer package
    "sdks/php/src/InternetAdventurer.php": ph,
    "sdks/php/composer.json": json({ name: "internetadventurer/sdk", description: "The Internet Adventurer API client for PHP", type: "library", license: "MIT",
      version: VERSION, keywords: ["internetadventurer", "travel", "check-ins", "api", "sdk"], homepage: `${ORIGIN}/platform/documentation`,
      require: { php: ">=8.1", "ext-curl": "*", "ext-json": "*" }, autoload: { files: ["src/InternetAdventurer.php"] },
      scripts: { test: "php tests/run.php" } }),
    "sdks/php/tests/run.php": PHP_TEST,
    "sdks/php/README.md": README("PHP", "```sh\ncomposer require internetadventurer/sdk\n```",
      "```php\n<?php\nrequire 'vendor/autoload.php';\n\n$ia = new InternetAdventurer\\Client(getenv('IA_TOKEN'));\nforeach ($ia->listCheckinsAll(['q' => 'coffee', 'from' => '2026-01-01']) as $k) {\n    echo $k['at_iso'], ' ', $k['place']['name'], PHP_EOL;\n}\ntry {\n    $ia->proposePlaceChange($placeId, ['changes' => ['name' => 'Café Central'], 'note' => 'Renamed in May.']);\n} catch (InternetAdventurer\\ApiError $e) {\n    echo $e->status, ' ', $e->getMessage(), ' ', $e->requestId, PHP_EOL;\n}\n```\n\nPHP 8.1+ with the curl and json extensions; no other dependencies.",
      "```sh\ncomposer test   # php tests/run.php: the client against a local stand-in server\n```"),
    "sdks/php/LICENSE": MIT,

    // Go: a module inside this repository (tagged sdks/go/vX.Y.Z)
    "sdks/go/internetadventurer.go": go,
    "sdks/go/go.mod": `module ${GO_MODULE}\n\ngo 1.22\n`,
    "sdks/go/internetadventurer_test.go": GO_TEST,
    "sdks/go/README.md": README("Go", "```sh\ngo get " + GO_MODULE + "@v" + VERSION + "\n```",
      "```go\nimport ia \"" + GO_MODULE + "\"\n\nc := ia.New(os.Getenv(\"IA_TOKEN\"))\nerr := c.ListCheckinsAll(ctx, ia.Params{\"q\": \"coffee\"}, func(k ia.Object) bool {\n\tfmt.Println(k[\"at_iso\"], k[\"place\"].(ia.Object)[\"name\"])\n\treturn true\n})\nvar apiErr *ia.APIError\nif errors.As(err, &apiErr) {\n\tfmt.Println(apiErr.Status, apiErr.Detail, apiErr.RequestID)\n}\n```\n\nGo 1.22+, standard library only.",
      "```sh\ngo test ./...   # the client against an httptest server\n```"),
    "sdks/go/LICENSE": MIT,

    // Ruby: a gem
    "sdks/ruby/lib/internetadventurer.rb": rb,
    "sdks/ruby/internetadventurer.gemspec": `# frozen_string_literal: true

require_relative "lib/internetadventurer"

Gem::Specification.new do |s|
  s.name = "internetadventurer"
  s.version = InternetAdventurer::VERSION
  s.summary = "The Internet Adventurer API client for Ruby"
  s.homepage = "${ORIGIN}/platform/documentation"
  s.license = "MIT"
  s.authors = ["Internet Adventurer"]
  s.files = ["lib/internetadventurer.rb", "README.md", "LICENSE"]
  s.required_ruby_version = ">= 3.1"
  s.metadata = { "documentation_uri" => "${ORIGIN}/platform/documentation/reference", "rubygems_mfa_required" => "true" }
end
`,
    "sdks/ruby/test/test_client.rb": RB_TEST,
    "sdks/ruby/README.md": README("Ruby", "```sh\ngem install internetadventurer   # or in a Gemfile: gem \"internetadventurer\"\n```",
      "```ruby\nrequire \"internetadventurer\"\n\nia = InternetAdventurer::Client.new(ENV.fetch(\"IA_TOKEN\"))\nia.list_checkins_all(q: \"coffee\", from: \"2026-01-01\") { |k| puts \"#{k[\"at_iso\"]} #{k[\"place\"][\"name\"]}\" }\nbegin\n  ia.propose_place_change(place_id, changes: { name: \"Café Central\" }, note: \"Renamed in May.\")\nrescue InternetAdventurer::ApiError => e\n  puts \"#{e.status} #{e.detail} #{e.request_id}\"\nend\n```\n\nRuby 3.1+, standard library only.",
      "```sh\nruby -Ilib test/test_client.rb   # the client against a local stand-in server\n```"),
    "sdks/ruby/LICENSE": MIT,

    // curl and Postman, also in the package tree
    "sdks/curl/curl.sh": curl(ops),
    "sdks/postman/internetadventurer.postman_collection.json": json(postman(ops)),
  };
}

const MIT = `MIT License

Copyright (c) 2026 Internet Adventurer

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
documentation files (the "Software"), to deal in the Software without restriction, including without limitation the
rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit
persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the
Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE
WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR
COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR
OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
`;

// ---------------------------------------------------------------------------------------------- package tests
// Each runs its client against a stand-in of the API: a page that follows, a POST that must carry an Idempotency-Key,
// a 429 then success (the retry), and a problem-details 404 that becomes the library's error.

const TS_TEST = `import { test } from "node:test";
import assert from "node:assert/strict";
import { InternetAdventurer, ApiError } from "../dist/index.js";

function standIn() {
  const seen = [];
  let tries = 0;
  const fetch = async (url, init = {}) => {
    const u = new URL(url); seen.push({ method: init.method, path: u.pathname, headers: init.headers ?? {} });
    const json = (status, body, headers = {}) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });
    if (u.pathname.endsWith("/checkins") && init.method === "GET") return json(200, u.searchParams.get("before") ? { checkins: [{ id: "b" }], next_before: null } : { checkins: [{ id: "a" }], next_before: 5 });
    if (u.pathname.endsWith("/lists") && init.method === "POST") return json(201, { list: { id: "ia_l_1" } });
    if (u.pathname.endsWith("/stats")) return ++tries === 1 ? json(429, { title: "Slow down" }, { "retry-after": "0" }) : json(200, { stats: { countries: 3 } });
    return json(404, { title: "Not found", detail: "No such place.", request_id: "req_1" });
  };
  return { seen, fetch };
}

test("follows pages, sends idempotency keys, retries 429 and raises problems", async () => {
  const s = standIn();
  const ia = new InternetAdventurer({ token: "ia_key_test", baseUrl: "https://api.test/v1", fetch: s.fetch });
  const ids = [];
  for await (const k of ia.listCheckinsAll()) ids.push(k.id);
  assert.deepEqual(ids, ["a", "b"]);
  await ia.createList({ name: "To try" });
  assert.ok(s.seen.find((r) => r.method === "POST").headers["idempotency-key"]);
  assert.equal(s.seen[0].headers.authorization, "Bearer ia_key_test");
  assert.equal((await ia.getStats()).stats.countries, 3);
  await assert.rejects(ia.getPlace("nope"), (e) => e instanceof ApiError && e.status === 404 && e.requestId === "req_1");
});
`;

const PY_TEST = `"""The client against a stand-in of the API (httpx.MockTransport)."""
import httpx
import pytest

from internetadventurer import ApiError, Client


def make() -> tuple[Client, list[httpx.Request]]:
    seen: list[httpx.Request] = []
    tries = {"stats": 0}

    def handler(r: httpx.Request) -> httpx.Response:
        seen.append(r)
        if r.url.path.endswith("/checkins"):
            return httpx.Response(200, json={"checkins": [{"id": "b"}], "next_before": None} if "before" in r.url.params else {"checkins": [{"id": "a"}], "next_before": 5})
        if r.url.path.endswith("/lists") and r.method == "POST":
            return httpx.Response(201, json={"list": {"id": "ia_l_1"}})
        if r.url.path.endswith("/stats"):
            tries["stats"] += 1
            return httpx.Response(429, json={"title": "Slow down"}, headers={"retry-after": "0"}) if tries["stats"] == 1 else httpx.Response(200, json={"stats": {"countries": 3}})
        return httpx.Response(404, json={"title": "Not found", "detail": "No such place.", "request_id": "req_1"})

    c = Client("ia_key_test", base_url="https://api.test/v1")
    c._http = httpx.Client(base_url="https://api.test/v1", transport=httpx.MockTransport(handler), headers=c._http.headers)
    return c, seen


def test_pages_keys_retries_and_errors() -> None:
    ia, seen = make()
    assert [k["id"] for k in ia.list_checkins_all()] == ["a", "b"]
    ia.create_list(name="To try")
    assert any(r.method == "POST" and r.headers.get("idempotency-key") for r in seen)
    assert seen[0].headers["authorization"] == "Bearer ia_key_test"
    assert ia.get_stats()["stats"]["countries"] == 3
    with pytest.raises(ApiError) as e:
        ia.get_place("nope")
    assert e.value.status == 404 and e.value.request_id == "req_1"
`;

const PHP_TEST = `<?php
// The client against a stand-in of the API: PHP's built-in server answering from tests/stand-in.php.
declare(strict_types=1);
require __DIR__ . '/../src/InternetAdventurer.php';

$port = 18000 + random_int(0, 999);
$server = proc_open([PHP_BINARY, '-S', "127.0.0.1:$port", __DIR__ . '/stand-in.php'], [1 => ['file', '/dev/null', 'w'], 2 => ['file', '/dev/null', 'w']], $pipes);
for ($i = 0; $i < 50 && !@fsockopen('127.0.0.1', $port); $i++) usleep(100_000);
$fail = function (string $why) use ($server) { proc_terminate($server); fwrite(STDERR, "FAIL: $why\n"); exit(1); };

$ia = new InternetAdventurer\\Client('ia_key_test', "http://127.0.0.1:$port/v1", 1);
$ids = [];
foreach ($ia->listCheckinsAll() as $k) $ids[] = $k['id'];
if ($ids !== ['a', 'b']) $fail('pages');
if (($ia->createList(['name' => 'To try'])['list']['id'] ?? '') !== 'ia_l_1') $fail('POST without an Idempotency-Key');
try { $ia->getPlace('nope'); $fail('no error'); } catch (InternetAdventurer\\ApiError $e) { if ($e->status !== 404 || $e->requestId !== 'req_1') $fail('error'); }
proc_terminate($server);
echo "ok\n";
`;

const PHP_STANDIN = `<?php
// tests/run.php's stand-in of the API
header('Content-Type: application/json');
$path = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);
if (str_ends_with($path, '/checkins')) { echo json_encode(isset($_GET['before']) ? ['checkins' => [['id' => 'b']], 'next_before' => null] : ['checkins' => [['id' => 'a']], 'next_before' => 5]); return; }
if (str_ends_with($path, '/lists') && $_SERVER['REQUEST_METHOD'] === 'POST') {
    if (empty($_SERVER['HTTP_IDEMPOTENCY_KEY'])) { http_response_code(400); echo '{"detail":"no key"}'; return; }
    http_response_code(201); echo '{"list":{"id":"ia_l_1"}}'; return;
}
http_response_code(404);
echo '{"title":"Not found","detail":"No such place.","request_id":"req_1"}';
`;

const GO_TEST = `package internetadventurer

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

// TestClient runs the client against a stand-in of the API: pages, an idempotent POST, a retried 429 and a problem.
func TestClient(t *testing.T) {
	tries := 0
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		switch {
		case strings.HasSuffix(r.URL.Path, "/checkins"):
			if r.URL.Query().Get("before") != "" {
				_ = json.NewEncoder(w).Encode(map[string]any{"checkins": []any{map[string]any{"id": "b"}}, "next_before": nil})
			} else {
				_ = json.NewEncoder(w).Encode(map[string]any{"checkins": []any{map[string]any{"id": "a"}}, "next_before": 5})
			}
		case strings.HasSuffix(r.URL.Path, "/lists") && r.Method == http.MethodPost:
			if r.Header.Get("Idempotency-Key") == "" {
				w.WriteHeader(400)
				return
			}
			w.WriteHeader(201)
			_, _ = w.Write([]byte(\`{"list":{"id":"ia_l_1"}}\`))
		case strings.HasSuffix(r.URL.Path, "/stats"):
			tries++
			if tries == 1 {
				w.Header().Set("Retry-After", "0")
				w.WriteHeader(429)
				return
			}
			_, _ = w.Write([]byte(\`{"stats":{"countries":3}}\`))
		default:
			w.WriteHeader(404)
			_, _ = w.Write([]byte(\`{"title":"Not found","detail":"No such place.","request_id":"req_1"}\`))
		}
	}))
	defer srv.Close()
	c := New("ia_key_test")
	c.BaseURL = srv.URL + "/v1"
	ctx := context.Background()
	var ids []string
	if err := c.ListCheckinsAll(ctx, nil, func(k Object) bool { ids = append(ids, k["id"].(string)); return true }); err != nil || strings.Join(ids, ",") != "a,b" {
		t.Fatalf("pages: %v %v", ids, err)
	}
	if _, err := c.CreateList(ctx, Params{"name": "To try"}); err != nil {
		t.Fatalf("POST: %v", err)
	}
	if s, err := c.GetStats(ctx); err != nil || s["stats"].(Object)["countries"].(float64) != 3 {
		t.Fatalf("retry: %v %v", s, err)
	}
	_, err := c.GetPlace(ctx, "nope")
	var apiErr *APIError
	if !errors.As(err, &apiErr) || apiErr.Status != 404 || apiErr.RequestID != "req_1" {
		t.Fatalf("problem: %v", err)
	}
}
`;

const RB_TEST = `# frozen_string_literal: true

# The client against a stand-in of the API: a tiny HTTP server on a local port.
require "minitest/autorun"
require "socket"
require "json"
require_relative "../lib/internetadventurer"

class TestClient < Minitest::Test
  def setup
    @server = TCPServer.new("127.0.0.1", 0)
    @port = @server.addr[1]
    @thread = Thread.new { loop { handle(@server.accept) } rescue nil }
  end

  def teardown
    @server.close
    @thread.kill
  end

  def handle(sock)
    line = sock.gets or return
    method, target = line.split
    headers = {}
    while (h = sock.gets) && h != "\\r\\n"
      k, v = h.split(":", 2)
      headers[k.downcase] = v.to_s.strip
    end
    sock.read(headers["content-length"].to_i) if headers["content-length"]
    status, body =
      if target.include?("/checkins")
        [200, target.include?("before=") ? { checkins: [{ id: "b" }], next_before: nil } : { checkins: [{ id: "a" }], next_before: 5 }]
      elsif target.end_with?("/lists") && method == "POST"
        headers["idempotency-key"] ? [201, { list: { id: "ia_l_1" } }] : [400, { detail: "no key" }]
      else
        [404, { title: "Not found", detail: "No such place.", request_id: "req_1" }]
      end
    text = JSON.generate(body)
    sock.write("HTTP/1.1 #{status} X\\r\\nContent-Type: application/json\\r\\nContent-Length: #{text.bytesize}\\r\\nConnection: close\\r\\n\\r\\n#{text}")
    sock.close
  end

  def test_pages_keys_and_errors
    ia = InternetAdventurer::Client.new("ia_key_test", base_url: "http://127.0.0.1:#{@port}/v1", max_retries: 0)
    ids = []
    ia.list_checkins_all { |k| ids << k["id"] }
    assert_equal %w[a b], ids
    assert_equal "ia_l_1", ia.create_list(name: "To try")["list"]["id"]
    err = assert_raises(InternetAdventurer::ApiError) { ia.get_place("nope") }
    assert_equal 404, err.status
    assert_equal "req_1", err.request_id
  end
end
`;


if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const check = process.argv.includes("--check");
  const stale: string[] = [];
  const all = { ...files(), "sdks/php/tests/stand-in.php": PHP_STANDIN };
  for (const [rel, text] of Object.entries(all)) {
    const path = at(rel);
    let now: string | null = null;
    try { now = readFileSync(path, "utf8"); } catch { /* new */ }
    if (now === text) continue;
    if (check) stale.push(rel); else { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, text); }
  }
  if (check && stale.length) { console.error(`The client libraries are out of date (${stale.join(", ")}): run mise run sdk`); process.exit(1); }
  console.log(check ? "The client libraries are up to date." : "Wrote the client libraries to sdks/ and web/public/sdk/.");
  process.exit(0);
}
