/**
 * Generates the client libraries, the curl examples and the Postman collection from the OpenAPI document
 * (server/features/extapi-spec.ts openapi()), into web/public/sdk/. Each library is one file: a small hand-written
 * core (auth, retries with backoff and Retry-After, an Idempotency-Key on every POST so retries never act twice,
 * problem-details errors, pages followed for you, NDJSON exports streamed) and one generated method per operation.
 *
 *   npx tsx scripts/sdks.ts           write the files
 *   npx tsx scripts/sdks.ts --check   fail if they are out of date (the docs check and tests/sdks.test.ts run this)
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

process.env.DATABASE_URL ??= "postgres://sdk@127.0.0.1:1/none";   // the spec module imports the db client; it never connects
const { openapi } = await import("../server/features/extapi-spec.js");

const ORIGIN = "https://internetadventurer.com";
const VERSION = "2.0.0";
const OUT = join(dirname(fileURLToPath(import.meta.url)), "../web/public/sdk");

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
  const L: string[] = [`"""Internet Adventurer API client (Python 3.10+, needs httpx). Generated from the OpenAPI document by scripts/sdks.ts.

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
            if (!$again) throw new ApiError($status, json_decode((string) $text, true) ?: ['detail' => (string) $text], $respHeaders['x-request-id'] ?? null);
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

/** Every generated file, by its name under web/public/sdk/. */
export function files(): Record<string, string> {
  const spec = openapi(ORIGIN);
  const ops = operations(spec);
  return {
    "internetadventurer.ts": typescript(ops),
    "internetadventurer.mjs": typescript(ops, true),
    "internetadventurer.py": python(ops),
    "InternetAdventurer.php": php(ops),
    "internetadventurer.go": golang(ops),
    "internetadventurer.rb": ruby(ops),
    "curl.sh": curl(ops),
    "internetadventurer.postman_collection.json": JSON.stringify(postman(ops), null, 2) + "\n",
    "openapi.json": JSON.stringify(spec, null, 2) + "\n",
  };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const check = process.argv.includes("--check");
  const stale: string[] = [];
  mkdirSync(OUT, { recursive: true });
  for (const [name, text] of Object.entries(files())) {
    const path = join(OUT, name);
    let now = "";
    try { now = readFileSync(path, "utf8"); } catch { /* new */ }
    if (now === text) continue;
    if (check) stale.push(name); else writeFileSync(path, text);
  }
  if (check && stale.length) { console.error(`SDKs are out of date (${stale.join(", ")}): run npx tsx scripts/sdks.ts`); process.exit(1); }
  console.log(check ? "SDKs are up to date." : `Wrote the SDKs to ${OUT}.`);
  process.exit(0);
}
