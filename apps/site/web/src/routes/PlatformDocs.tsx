/**
 * /platform/documentation: the developer documentation, one page per job.
 * - Getting started (/platform/documentation): concepts in order: base URL and versions, credentials, scopes and precision,
 *   OAuth 2.1, requests and responses (problem details, pagination, RateLimit headers, Idempotency-Key), MCP and SDKs.
 * - Quick start (/quickstart): from nothing to your own data in five steps.
 * - API reference (/reference): every operation, rendered from the API's own OpenAPI 3.1 document, with examples in
 *   curl, Python and TypeScript.
 * - Examples (/examples): the common recipes, end to end.
 * - Webhooks (/webhooks): events (app.disconnected included), payloads, signatures and retries.
 * Server: features/extapi.ts, extapi-spec.ts, oauth.ts and webhooks.ts.
 */
import { useQuery } from "@tanstack/solid-query";
import { createMemo, For, Show } from "solid-js";
import { Link } from "@tanstack/solid-router";
import { ArrowRight } from "@lucide/solid";
import { Card } from "~/components/ui/card";
import { Badge } from "~/components/ui/badge";
import { Code, CodeTabs, type Lang } from "~/features/platform/code";
import { DocSection, P, PlatformPage } from "~/features/platform/shell";

const ORIGIN = () => (typeof location === "undefined" ? "https://internetadventurer.com" : location.origin);
const BASE = () => `${ORIGIN()}/api/external/v1`;
const snake = (s: string) => s.replace(/[A-Z]/g, (m) => `_${m.toLowerCase()}`);
const useSpec = () => useQuery(() => ({ queryKey: ["openapi"], queryFn: () => fetch("/api/external/v1/openapi.json").then((r) => r.json()), staleTime: 300_000 }));
const tabs = (curl: string, python: string, ts: string) => [
  { id: "curl", label: "curl", lang: "bash" as Lang, code: curl },
  { id: "python", label: "Python", lang: "python" as Lang, code: python },
  { id: "typescript", label: "TypeScript", lang: "typescript" as Lang, code: ts },
];
/** On-page contents, so long pages read like a guide. */
function Contents(props: { items: [string, string][] }) {
  return (
    <nav aria-label="On this page" class="mb-8 flex flex-wrap gap-2 text-sm">
      <For each={props.items}>{([h, l]) => <a href={`#${h}`} class="rounded-full px-3 py-1 ring-1 ring-border hover:bg-muted">{l}</a>}</For>
    </nav>
  );
}
function Next(props: { to: string; label: string; text: string }) {
  return (
    <Link to={props.to as any} class="mt-12 flex items-center gap-3 rounded-3xl border bg-card p-5 hover:border-primary/50">
      <div class="flex-1"><div class="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Next</div>
        <div class="font-semibold">{props.label}</div><p class="text-sm text-muted-foreground">{props.text}</p></div>
      <ArrowRight class="h-5 w-5 text-primary" aria-hidden="true" />
    </Link>
  );
}

// ------------------------------------------------------------------------------------------------- getting started
export function DocsHome() {
  const spec = useSpec();
  return (
    <PlatformPage testid="developers" title="Getting started" crumbs={[{ to: P.docs, label: "Documentation" }]}
      subtitle="How the API works, in the order you'll meet it: where to send requests, how to authenticate, what a credential may see, and how answers, errors and limits behave.">
      <Contents items={[["base", "Base URL"], ["credentials", "Credentials"], ["scopes", "Scopes"], ["oauth", "OAuth 2.1"], ["requests", "Requests and errors"],
        ["limits", "Rate limits"], ["idempotency", "Idempotency"], ["mcp", "MCP"], ["sdks", "SDKs"]]} />
      <div class="space-y-12 text-[15px] leading-relaxed">
        <DocSection id="base" title="Base URL and versions" lead="Every endpoint lives under one versioned base. Changes inside v1 only add things; anything that would break you becomes v2, announced months ahead.">
          <Code lang="http" title="Base URL" code={BASE()} />
          <p>The whole API is described by an <a class="text-primary hover:underline" href="/api/external/v1/openapi.json">OpenAPI 3.1 document</a>: generate a client from it, import it into Postman, or read the <Link to={P.reference as any} class="text-primary hover:underline">reference</Link>, which is rendered from it.</p>
        </DocSection>

        <DocSection id="credentials" title="Credentials" lead="Open data needs nothing. A member's data needs a credential, sent as a bearer token.">
          <div class="grid gap-4 md:grid-cols-2">
            <Card class="p-5"><h3 class="font-semibold">Personal keys <code class="text-xs text-muted-foreground">ia_key_…</code></h3>
              <p class="mt-1 text-sm text-muted-foreground">For your own data: scripts, your site's build, an assistant. Made in the dashboard, shown once, revoked in one click.</p></Card>
            <Card class="p-5"><h3 class="font-semibold">OAuth access tokens <code class="text-xs text-muted-foreground">ia_at_…</code></h3>
              <p class="mt-1 text-sm text-muted-foreground">For other members, who connect your app on the consent screen. They last an hour; refresh tokens rotate on every use.</p></Card>
          </div>
          <Code lang="bash" code={`curl "${BASE()}/me" -H "Authorization: Bearer $IA_KEY"`} />
          <p>We keep only a one-way hash of keys, client secrets and tokens, so a secret is shown once, when it's made. Keep it in your server's environment, never in a browser or a repository. Client ids (<code>ia_app_</code> and 32 random hex characters) are public and can't be guessed.</p>
        </DocSection>

        <DocSection id="scopes" title="Scopes and precision" lead="A credential does only what its scopes name, and sees places at the precision chosen for it: exact, or cities only (no coordinates or addresses).">
          <Show when={spec.data} fallback={<p class="text-sm text-muted-foreground">Loading the scopes…</p>}>
            <div class="overflow-hidden rounded-3xl border bg-card"><table class="w-full text-left text-sm"><caption class="sr-only">Scopes</caption>
              <thead class="bg-muted/60"><tr class="text-xs uppercase tracking-wider text-muted-foreground"><th scope="col" class="px-4 py-2">Scope</th><th scope="col" class="px-4 py-2">Allows</th></tr></thead>
              <tbody><For each={Object.entries<string>(spec.data["x-scopes"])}>{([s, d]) => <tr class="border-t"><th scope="row" class="px-4 py-2 font-mono text-xs font-normal">{s}</th><td class="px-4 py-2">{d}</td></tr>}</For></tbody>
            </table></div>
          </Show>
          <p>Places inside a member's privacy zones, private homes and anything they hid are removed on the server before an answer is built, whatever the scopes.</p>
        </DocSection>

        <DocSection id="oauth" title="OAuth 2.1: connecting other members" lead="Authorization code with PKCE (S256) for every app; no implicit flow, no passwords. The member chooses what you get, and can give less than you asked.">
          <ol class="list-decimal space-y-1 pl-5">
            <li>Make a PKCE verifier (43 to 128 random characters) and its S256 challenge.</li>
            <li>Send the member to <code>/oauth/authorize</code> with your client id, a registered redirect URI, the scopes and a state.</li>
            <li>They return to your redirect with <code>code</code> and <code>state</code>. Check the state, then swap the code at <code>POST /api/oauth/token</code> with the verifier.</li>
            <li>Use the access token for an hour. Refresh with the refresh token, which changes every time: presenting an old one ends the whole grant.</li>
            <li>When a member disconnects your app, its tokens stop working and you get an <Link to={`${P.webhooks}#app-disconnected` as any} class="text-primary hover:underline">app.disconnected</Link> webhook.</li>
          </ol>
          <Code lang="http" title="1. Send the member to the consent screen" code={`GET ${ORIGIN()}/oauth/authorize?response_type=code
  &client_id=ia_app_9c2e5d…
  &redirect_uri=https://you.example/callback
  &scope=checkins%20places
  &state=…&code_challenge=…&code_challenge_method=S256`} />
          <CodeTabs title="2. Swap the code for tokens" tabs={tabs(
            `curl -X POST ${ORIGIN()}/api/oauth/token \\
  -d grant_type=authorization_code -d code=$CODE \\
  -d client_id=ia_app_9c2e5d… -d redirect_uri=https://you.example/callback \\
  -d code_verifier=$VERIFIER`,
            `import httpx

tokens = httpx.post("${ORIGIN()}/api/oauth/token", data={
    "grant_type": "authorization_code", "code": code, "client_id": CLIENT_ID,
    "redirect_uri": REDIRECT_URI, "code_verifier": verifier,
}).raise_for_status().json()
access, refresh = tokens["access_token"], tokens["refresh_token"]`,
            `const r = await fetch("${ORIGIN()}/api/oauth/token", {
  method: "POST",
  body: new URLSearchParams({ grant_type: "authorization_code", code, client_id: CLIENT_ID,
    redirect_uri: REDIRECT_URI, code_verifier: verifier }),
});
const { access_token, refresh_token, expires_in } = await r.json();`)} />
          <p>Server apps may also send a client secret (HTTP Basic or <code>client_secret</code>); apps that run in a browser or on a phone use PKCE alone. Discovery documents: <a class="text-primary hover:underline" href="/.well-known/oauth-authorization-server">authorization server</a> (RFC 8414) and <a class="text-primary hover:underline" href="/.well-known/oauth-protected-resource">protected resource</a> (RFC 9728). Revoke a token with <code>POST /api/oauth/revoke</code> (RFC 7009).</p>
          <p>Apps in development can be connected only by their developer. To reach other members, an app is reviewed: see the <Link to={P.guidelines as any} class="text-primary hover:underline">guidelines</Link>.</p>
        </DocSection>

        <DocSection id="requests" title="Requests, answers and errors">
          <ul class="list-disc space-y-1 pl-5">
            <li>Send and receive JSON (<code>application/json</code>, UTF-8). Times are ISO 8601 in UTC, and Unix seconds where a field ends in <code>at</code>.</li>
            <li>Lists page with a cursor: pass <code>next_cursor</code> (or <code>next_before</code> for check-ins) until it's null. Cursors don't break when new data arrives.</li>
            <li>Errors are problem details (<a class="text-primary hover:underline" href="https://www.rfc-editor.org/rfc/rfc9457" target="_blank" rel="noopener">RFC 9457</a>, <code>application/problem+json</code>) with a <code>detail</code> that names the problem and, often, a <code>hint</code>. Every answer carries <code>X-Request-Id</code>; quote it when you ask for help.</li>
            <li>401 means no valid credential (with a <code>WWW-Authenticate</code> header pointing at OAuth discovery), 403 a missing scope, 404 nothing there, 409 a conflict, 422 a reused Idempotency-Key, 429 the hourly limit.</li>
          </ul>
          <Code lang="json" title="403 Forbidden" code={JSON.stringify({ title: "Forbidden", status: 403, detail: "This credential can't use lists.", request_id: "req_01JD…" }, null, 2)} />
        </DocSection>

        <DocSection id="limits" title="Rate limits" lead={`Each credential may make ${spec.data?.["x-rate-limit"]?.requests_per_hour_per_credential ?? 600} requests an hour (reviewed apps can ask for more). Open data is limited per network address.`}>
          <p>Every answer says where you stand, with the IETF <code>RateLimit</code> headers. Slow down as <code>r</code> nears zero; after a 429, wait <code>Retry-After</code> seconds.</p>
          <Code lang="http" title="Response headers" code={`RateLimit-Policy: "hourly";q=600;w=3600\nRateLimit: "hourly";r=412;t=1730`} />
        </DocSection>

        <DocSection id="idempotency" title="Idempotency" lead="Networks drop answers. Send an Idempotency-Key with a write, and a retry returns the first answer instead of checking in twice.">
          <Code lang="bash" code={`curl -X POST "${BASE()}/checkins" -H "Authorization: Bearer $IA_KEY" \\
  -H "Idempotency-Key: $(uuidgen)" -H "Content-Type: application/json" \\
  -d '{"name":"Time Out Market","lat":38.7069,"lng":-9.1459}'`} />
          <p>Keys are kept 24 hours per credential. A replayed answer carries <code>Idempotent-Replayed: true</code>; the same key with a different body is a 422.</p>
        </DocSection>

        <DocSection id="mcp" title="MCP: for AI assistants" lead="Every operation is also a Model Context Protocol tool, so an assistant can search open places or, with a member's credential, read their places and check in.">
          <Code lang="json" title="MCP client configuration" code={JSON.stringify({ mcpServers: { internetadventurer: { type: "http", url: `${ORIGIN()}/api/external/mcp`, headers: { Authorization: "Bearer ia_key_…" } } } }, null, 2)} />
          <p>Without a credential only the open-data tools work. Give an assistant a read-only key unless you want it to check in for you.</p>
        </DocSection>

        <DocSection id="sdks" title="SDKs" lead="One file each, no build step: copy it into your project. Both follow pages for you and retry only reads.">
          <div class="flex flex-wrap gap-2">
            <a class="rounded-full px-4 py-1.5 text-sm ring-1 ring-border hover:bg-muted" href="/sdk/internetadventurer.py" download>Python (httpx)</a>
            <a class="rounded-full px-4 py-1.5 text-sm ring-1 ring-border hover:bg-muted" href="/sdk/internetadventurer.ts" download>TypeScript (fetch)</a>
          </div>
          <Code lang="python" title="internetadventurer.py" code={`import os
from internetadventurer import Client

with Client(os.environ["IA_KEY"]) as ia:
    for place in ia.places(cc="PT"):
        print(place["name"], place.get("visits"))
    new = list(ia.checkins(after=last_synced_at))   # only what's new since your last sync`} />
        </DocSection>
      </div>
      <Next to={P.quickstart} label="Quick start" text="Your first request, your first app, your own data." />
    </PlatformPage>
  );
}

// ------------------------------------------------------------------------------------------------------ quick start
export function Quickstart() {
  return (
    <PlatformPage testid="quickstart" title="Quick start" crumbs={[{ to: P.docs, label: "Documentation" }, { to: P.quickstart, label: "Quick start" }]}
      subtitle="Five steps, about fifteen minutes: from no account to reading and writing your own data.">
      <ol class="space-y-10">
        <Step n={1} title="Search open places, no key">
          <CodeTabs tabs={tabs(`curl "${BASE()}/open/search?q=lisbon&kind=city"`,
            `import httpx\n\nr = httpx.get("${BASE()}/open/search", params={"q": "lisbon", "kind": "city"})\nprint(r.json()["places"])`,
            `const r = await fetch("${BASE()}/open/search?q=lisbon&kind=city");\nconsole.log((await r.json()).places);`)} />
        </Step>
        <Step n={2} title="Create an app">
          <p>Open the <Link to={P.newApp as any} class="text-primary hover:underline">new app wizard</Link>. A name is enough to start; add the logo, category, privacy policy and terms before you ask for review.</p>
        </Step>
        <Step n={3} title="Make a personal key">
          <p>On your app's <b>Credentials</b> tab, make a key with the <code>places</code> and <code>checkins</code> scopes. Copy it from the dialog; it's shown once. Then keep it in your environment:</p>
          <Code lang="bash" code={"export IA_KEY=ia_key_…"} />
        </Step>
        <Step n={4} title="Read your own places">
          <CodeTabs tabs={tabs(`curl "${BASE()}/places?cc=PT&limit=100" -H "Authorization: Bearer $IA_KEY"`,
            `import os, httpx\n\nr = httpx.get("${BASE()}/places", params={"cc": "PT", "limit": 100},\n              headers={"Authorization": f"Bearer {os.environ['IA_KEY']}"})\nr.raise_for_status()\nfor p in r.json()["places"]:\n    print(p["name"], p.get("city"))`,
            `const r = await fetch("${BASE()}/places?cc=PT&limit=100", {\n  headers: { authorization: \`Bearer \${process.env.IA_KEY}\` },\n});\nif (!r.ok) throw new Error((await r.json()).detail);\nconst { places } = await r.json();`)} />
        </Step>
        <Step n={5} title="Check in">
          <p>Give a key the <code>checkin</code> scope, then:</p>
          <CodeTabs tabs={tabs(`curl -X POST "${BASE()}/checkins" -H "Authorization: Bearer $IA_KEY" \\\n  -H "Idempotency-Key: $(uuidgen)" -H "Content-Type: application/json" \\\n  -d '{"name":"Miradouro da Graça","lat":38.7166,"lng":-9.1313,"note":"Sunset"}'`,
            `import os, uuid, httpx\n\nr = httpx.post("${BASE()}/checkins",\n    headers={"Authorization": f"Bearer {os.environ['IA_KEY']}", "Idempotency-Key": str(uuid.uuid4())},\n    json={"name": "Miradouro da Graça", "lat": 38.7166, "lng": -9.1313, "note": "Sunset"})\nprint(r.status_code, r.json())`,
            `const r = await fetch("${BASE()}/checkins", {\n  method: "POST",\n  headers: { authorization: \`Bearer \${process.env.IA_KEY}\`, "idempotency-key": crypto.randomUUID(), "content-type": "application/json" },\n  body: JSON.stringify({ name: "Miradouro da Graça", lat: 38.7166, lng: -9.1313, note: "Sunset" }),\n});`)} />
        </Step>
      </ol>
      <Next to={P.examples} label="Examples" text="Syncing check-ins, connecting members, sending location, verifying webhooks." />
    </PlatformPage>
  );
}
function Step(props: { n: number; title: string; children: any }) {
  return (
    <li class="grid gap-3 md:grid-cols-[3rem_1fr]">
      <span class="grid h-10 w-10 place-items-center rounded-full bg-ice font-display text-lg font-semibold text-primary">{props.n}</span>
      <div class="min-w-0 space-y-3 text-[15px] leading-relaxed"><h2 class="font-display text-xl font-semibold">{props.title}</h2>{props.children}</div>
    </li>
  );
}

// -------------------------------------------------------------------------------------------------------- reference
/** A runnable example of one operation, built from its parameters' own examples. */
function sample(lang: "curl" | "python" | "typescript", path: string, method: string, op: any) {
  const needsKey = op.security?.length > 0;
  const params = (op.parameters ?? []).filter((p: any) => !p.$ref);
  const q = params.filter((p: any) => p.in === "query" && p.schema?.example !== undefined).slice(0, 2);
  const url = path.replace(/\{(\w+)\}/g, (_: string, n: string) => String(params.find((p: any) => p.name === n)?.schema?.example ?? n));
  const body = op.requestBody ? Object.fromEntries(Object.entries<any>(op.requestBody.content["application/json"].schema.properties).filter(([, v]) => v.example !== undefined).map(([k, v]) => [k, v.example])) : null;
  const qs = q.length ? `?${q.map((p: any) => `${p.name}=${encodeURIComponent(p.schema.example)}`).join("&")}` : "";
  if (lang === "curl") return [`curl ${method !== "GET" ? `-X ${method} ` : ""}"${BASE()}${url}${qs}"`, ...(needsKey ? [`  -H "Authorization: Bearer $IA_KEY"`] : []),
    ...(body ? [`  -H "Content-Type: application/json"`, `  -d '${JSON.stringify(body)}'`] : [])].join(" \\\n");
  if (lang === "python") return [`import os, httpx`, ``, `r = httpx.${method.toLowerCase()}(`, `    "${BASE()}${url}",`,
    ...(q.length ? [`    params=${JSON.stringify(Object.fromEntries(q.map((p: any) => [p.name, p.schema.example])))},`] : []),
    ...(needsKey ? [`    headers={"Authorization": f"Bearer {os.environ['IA_KEY']}"},`] : []), ...(body ? [`    json=${JSON.stringify(body)},`] : []), `)`, `r.raise_for_status()`, `print(r.json())`].join("\n");
  return [`const r = await fetch("${BASE()}${url}${qs}", {`, ...(method !== "GET" ? [`  method: "${method}",`] : []),
    `  headers: { ${[needsKey ? "authorization: `Bearer ${process.env.IA_KEY}`" : "", body ? `"content-type": "application/json"` : ""].filter(Boolean).join(", ")} },`,
    ...(body ? [`  body: JSON.stringify(${JSON.stringify(body)}),`] : []), `});`, `if (!r.ok) throw new Error((await r.json()).detail);`, `console.log(await r.json());`].join("\n");
}
const METHOD: Record<string, string> = { GET: "bg-ok-soft text-ok-fg", POST: "bg-ice text-primary", DELETE: "bg-bad/10 text-bad" };

export function Reference() {
  const spec = useSpec();
  const groups = createMemo(() => {
    const s = spec.data; if (!s) return [] as { tag: string; items: { path: string; method: string; op: any }[] }[];
    const all = Object.entries<any>(s.paths).flatMap(([path, ms]) => Object.entries<any>(ms).map(([m, op]) => ({ path, method: m.toUpperCase(), op })));
    return (s.tags as { name: string }[]).map((t) => ({ tag: t.name, items: all.filter((o) => o.op.tags[0] === t.name) }));
  });
  const slug = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  return (
    <PlatformPage testid="reference" title="API reference" crumbs={[{ to: P.docs, label: "Documentation" }, { to: P.reference, label: "Reference" }]}
      subtitle={<>Every operation, from the API's own <a href="/api/external/v1/openapi.json" class="underline">OpenAPI 3.1 document</a>. Each is also an MCP tool.</>}>
      <Show when={spec.data} fallback={<p class="text-sm text-muted-foreground">{spec.error ? "The reference couldn't be loaded." : "Loading the reference…"}</p>}>
        <Contents items={groups().map((g) => [slug(g.tag), g.tag])} />
        <div class="space-y-12">
          <For each={groups()}>{(g) => (
            <DocSection id={slug(g.tag)} title={g.tag}>
              <div class="space-y-3">
                <For each={g.items}>{(o) => (
                  <details class="group rounded-3xl border bg-card p-4" data-testid="api-op" id={o.op.operationId}>
                    <summary class="flex cursor-pointer list-none flex-wrap items-center gap-2 text-sm">
                      <span class={`rounded-full px-2 py-0.5 font-mono text-[11px] font-semibold ${METHOD[o.method] ?? "bg-muted"}`}>{o.method}</span>
                      <code class="text-xs">{o.path}</code><span class="text-muted-foreground">{o.op.summary}</span>
                      <span class="ml-auto"><Badge variant="outline">{o.op["x-scope"] ? `scope: ${o.op["x-scope"]}` : o.op.security.length ? "any credential" : "no credential"}</Badge></span>
                    </summary>
                    <div class="mt-4 space-y-4 text-sm">
                      <Show when={o.op.description}><p>{o.op.description}</p></Show>
                      <Show when={(o.op.parameters?.filter((p: any) => !p.$ref).length ?? 0) + (o.op.requestBody ? 1 : 0)}>
                        <table class="w-full text-left text-xs"><caption class="sr-only">Parameters</caption>
                          <thead><tr class="text-muted-foreground"><th scope="col" class="py-1">Parameter</th><th scope="col">In · type</th><th scope="col">About</th></tr></thead><tbody>
                          <For each={[...(o.op.parameters ?? []).filter((p: any) => !p.$ref).map((p: any) => ({ ...p, type: p.schema.type })),
                            ...Object.entries<any>(o.op.requestBody?.content["application/json"].schema.properties ?? {}).map(([name, v]) => ({ name, in: "body", type: v.type, description: v.description }))]}>
                            {(p: any) => <tr class="border-t"><th scope="row" class="w-40 py-1.5 pr-2 font-mono font-normal">{p.name}{p.required ? " *" : ""}</th>
                              <td class="w-28 text-muted-foreground">{p.in} · {p.type}</td><td>{p.description}</td></tr>}</For>
                        </tbody></table>
                      </Show>
                      <Show when={o.method === "POST" && o.op.security.length}><p class="text-xs text-muted-foreground">Accepts an <Link to={`${P.docs}#idempotency` as any} class="text-primary hover:underline">Idempotency-Key</Link> header.</p></Show>
                      <CodeTabs title="Request" tabs={tabs(sample("curl", o.path, o.method, o.op), sample("python", o.path, o.method, o.op), sample("typescript", o.path, o.method, o.op))} />
                      <Code lang="json" title={`Response ${Object.keys(o.op.responses)[0]}`} code={(() => {
                        const ct = Object.values<any>(o.op.responses)[0].content ?? {}; const ex = (ct["application/json"] ?? Object.values<any>(ct)[0])?.example;
                        return o.op["x-stream"] && Array.isArray(ex) ? ex.map((x: any) => JSON.stringify(x)).join("\n") : JSON.stringify(ex, null, 2); })()} />
                      <p class="text-xs text-muted-foreground">MCP tool: <code>{snake(o.op.operationId)}</code></p>
                    </div>
                  </details>)}</For>
              </div>
            </DocSection>)}</For>
        </div>
      </Show>
    </PlatformPage>
  );
}

// --------------------------------------------------------------------------------------------------------- examples
export function Examples() {
  return (
    <PlatformPage testid="examples" title="Examples" crumbs={[{ to: P.docs, label: "Documentation" }, { to: P.examples, label: "Examples" }]}
      subtitle="The recipes most apps need, end to end. Copy them, then change the names.">
      <Contents items={[["sync", "Sync check-ins"], ["connect", "Connect a member"], ["check-in", "Check in"], ["location", "Send location"], ["export", "Export everything"], ["verify", "Verify a webhook"]]} />
      <div class="space-y-12 text-[15px] leading-relaxed">
        <DocSection id="sync" title="Sync check-ins incrementally" lead="Backfill once, newest first, then ask only for what's new. Store the newest at you've seen.">
          <CodeTabs tabs={tabs(`# backfill: follow next_before until it's null
curl "${BASE()}/checkins?limit=500" -H "Authorization: Bearer $IA_KEY"
curl "${BASE()}/checkins?limit=500&before=$NEXT_BEFORE" -H "Authorization: Bearer $IA_KEY"
# then, on a schedule or a checkins.synced webhook:
curl "${BASE()}/checkins?after=$NEWEST_AT" -H "Authorization: Bearer $IA_KEY"`,
            `import os, httpx

ia = httpx.Client(base_url="${BASE()}", headers={"Authorization": f"Bearer {os.environ['IA_KEY']}"})

def backfill():
    before = None
    while True:
        page = ia.get("/checkins", params={"limit": 500, **({"before": before} if before else {})}).raise_for_status().json()
        save(page["checkins"])
        before = page.get("next_before")
        if not before:
            break

def catch_up(newest_at: int):
    save(ia.get("/checkins", params={"after": newest_at}).raise_for_status().json()["checkins"])`,
            `const ia = (path: string) => fetch(\`${BASE()}\${path}\`, { headers: { authorization: \`Bearer \${process.env.IA_KEY}\` } }).then((r) => r.json());

export async function backfill() {
  let before: string | undefined;
  do {
    const page = await ia(\`/checkins?limit=500\${before ? \`&before=\${before}\` : ""}\`);
    await save(page.checkins);
    before = page.next_before ?? undefined;
  } while (before);
}
export const catchUp = async (newestAt: number) => save((await ia(\`/checkins?after=\${newestAt}\`)).checkins);`)} />
        </DocSection>

        <DocSection id="connect" title="Connect a member (OAuth with PKCE)" lead="A server route that starts the flow and one that finishes it. Keep the verifier and state in a short-lived, HTTP-only cookie.">
          <CodeTabs tabs={tabs(`# make a verifier and its challenge
VERIFIER=$(openssl rand -base64 48 | tr -d '=+/' | cut -c1-64)
CHALLENGE=$(printf %s "$VERIFIER" | openssl dgst -sha256 -binary | openssl base64 | tr '+/' '-_' | tr -d '=')
open "${ORIGIN()}/oauth/authorize?response_type=code&client_id=$CLIENT_ID&redirect_uri=$REDIRECT&scope=checkins%20places&state=$STATE&code_challenge=$CHALLENGE&code_challenge_method=S256"`,
            `import base64, hashlib, secrets
from urllib.parse import urlencode

def start():
    verifier = secrets.token_urlsafe(48)
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b"=").decode()
    state = secrets.token_urlsafe(16)
    url = "${ORIGIN()}/oauth/authorize?" + urlencode({
        "response_type": "code", "client_id": CLIENT_ID, "redirect_uri": REDIRECT_URI,
        "scope": "checkins places", "state": state, "code_challenge": challenge, "code_challenge_method": "S256"})
    return url, verifier, state   # keep verifier and state in a sealed cookie`,
            `const b64url = (b: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\\+/g, "-").replace(/\\//g, "_").replace(/=+$/, "");

export async function start() {
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(48)).buffer);
  const challenge = b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
  const state = crypto.randomUUID();
  const url = "${ORIGIN()}/oauth/authorize?" + new URLSearchParams({ response_type: "code", client_id: CLIENT_ID,
    redirect_uri: REDIRECT_URI, scope: "checkins places", state, code_challenge: challenge, code_challenge_method: "S256" });
  return { url, verifier, state };   // keep verifier and state in a sealed cookie
}`)} />
          <p>Then swap the code as shown in <Link to={`${P.docs}#oauth` as any} class="text-primary hover:underline">OAuth 2.1</Link>, and refresh before the hour is up.</p>
        </DocSection>

        <DocSection id="check-in" title="Check in for a member" lead="Find the place first, then check in with an Idempotency-Key so a retry can't make two.">
          <CodeTabs tabs={tabs(`curl "${BASE()}/checkins/places?lat=38.7069&lng=-9.1459&q=market" -H "Authorization: Bearer $IA_KEY"
curl -X POST "${BASE()}/checkins" -H "Authorization: Bearer $IA_KEY" \\
  -H "Idempotency-Key: $(uuidgen)" -H "Content-Type: application/json" \\
  -d '{"place_id":"4adcda09f964a520af3521e3","note":"Lunch"}'`,
            `near = ia.get("/checkins/places", params={"lat": 38.7069, "lng": -9.1459, "q": "market"}).json()["places"]
made = ia.post("/checkins", headers={"Idempotency-Key": str(uuid.uuid4())},
               json={"place_id": near[0]["id"], "note": "Lunch"}).raise_for_status().json()`,
            `const { places } = await ia("/checkins/places?lat=38.7069&lng=-9.1459&q=market");
const made = await fetch("${BASE()}/checkins", { method: "POST",
  headers: { authorization: \`Bearer \${token}\`, "idempotency-key": crypto.randomUUID(), "content-type": "application/json" },
  body: JSON.stringify({ place_id: places[0].id, note: "Lunch" }) }).then((r) => r.json());`)} />
        </DocSection>

        <DocSection id="location" title="Send location from a device" lead="Batch points (up to 1,000 a request) with a time, a position and an accuracy; we turn them into days, trips and visits.">
          <CodeTabs tabs={tabs(`curl -X POST "${BASE()}/location/points" -H "Authorization: Bearer $IA_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"source":"My watch","points":[{"t":1795140000,"lat":27.64,"lng":-80.39,"acc":12}]}'`,
            `ia.post("/location/points", json={"source": "My watch", "points": [
    {"t": 1795140000, "lat": 27.64, "lng": -80.39, "acc": 12},
]}).raise_for_status()`,
            `await fetch("${BASE()}/location/points", { method: "POST",
  headers: { authorization: \`Bearer \${token}\`, "content-type": "application/json" },
  body: JSON.stringify({ source: "My watch", points: [{ t: 1795140000, lat: 27.64, lng: -80.39, acc: 12 }] }) });`)} />
        </DocSection>

        <DocSection id="export" title="Export everything" lead="One streamed request returns every check-in as NDJSON, one JSON object a line; pipe it straight into a database.">
          <CodeTabs tabs={tabs(`curl -N "${BASE()}/export/checkins.ndjson" -H "Authorization: Bearer $IA_KEY" > checkins.ndjson`,
            `import json
with ia.stream("GET", "/export/checkins.ndjson") as r:
    for line in r.iter_lines():
        save_one(json.loads(line))`,
            `const r = await fetch("${BASE()}/export/checkins.ndjson", { headers: { authorization: \`Bearer \${token}\` } });
for await (const line of r.body!.pipeThrough(new TextDecoderStream()).pipeThrough(splitLines())) saveOne(JSON.parse(line));`)} />
        </DocSection>

        <DocSection id="verify" title="Verify a webhook" lead="Check the signature and the timestamp before you trust a delivery. The Standard Webhooks libraries do it for you.">
          <CodeTabs tabs={tabs(`# the official libraries verify for you:
pip install standardwebhooks      # Python
npm install standardwebhooks      # TypeScript`,
            `from standardwebhooks import Webhook

wh = Webhook(os.environ["IA_WEBHOOK_SECRET"])   # whsec_…

def receive(request):
    event = wh.verify(request.body, request.headers)   # raises if forged or older than 5 minutes
    if event["type"] == "app.disconnected":
        forget(event["member"]["handle"])
    return 204`,
            `import { Webhook } from "standardwebhooks";

const wh = new Webhook(process.env.IA_WEBHOOK_SECRET!);   // whsec_…

export async function POST(req: Request) {
  const body = await req.text();
  const event = wh.verify(body, Object.fromEntries(req.headers)) as any;   // throws if forged or stale
  if (event.type === "app.disconnected") await forget(event.member.handle);
  return new Response(null, { status: 204 });
}`)} />
        </DocSection>
      </div>
      <Next to={P.webhooks} label="Webhooks" text="Every event, its payload, signatures and retries." />
    </PlatformPage>
  );
}

// --------------------------------------------------------------------------------------------------------- webhooks
const EVENT_EXAMPLE: Record<string, unknown> = {
  "checkin.created": { id: "ia_k3J9", at: 1795140000, place_id: "4adcda09f964a520af3521e3" },
  "checkin.deleted": { id: "ia_k3J9" },
  "checkins.synced": { added: 12, newest_at: 1795140000 },
  "location.added": { added: 240, from: 1795100000, to: 1795140000 },
  "app.disconnected": { connection_id: "8f2c1a…", by: "member", at: "2026-11-20T12:00:00.000Z" },
};
export function WebhooksDoc() {
  const spec = useSpec();
  return (
    <PlatformPage testid="webhooks-doc" title="Webhooks" crumbs={[{ to: P.docs, label: "Documentation" }, { to: P.webhooks, label: "Webhooks" }]}
      subtitle="Hear about changes within seconds instead of polling: signed requests to your server, retried for a day, with a delivery log you can replay.">
      <Contents items={[["events", "Events"], ["payload", "Payload"], ["signing", "Signing secret"], ["verify", "Verifying"], ["retries", "Retries"]]} />
      <div class="space-y-12 text-[15px] leading-relaxed">
        <DocSection id="events" title="Events" lead="Choose events per endpoint in your app's Webhooks tab. Each is sent only for members whose connection has the scope it names.">
          <div class="space-y-4">
            <For each={Object.entries<any>(spec.data?.webhooks ?? {})}>{([name, w]) => (
              <Card class="space-y-3 p-5" id={name.replace(".", "-")}>
                <div class="flex flex-wrap items-center gap-2"><code class="font-semibold">{name}</code><Badge variant="outline">{w.post.description}</Badge></div>
                <p class="text-sm">{w.post.summary}</p>
                <Code lang="json" title="data" code={JSON.stringify(EVENT_EXAMPLE[name] ?? {}, null, 2)} />
              </Card>)}</For>
            <Show when={!spec.data}><p class="text-sm text-muted-foreground">Loading the events…</p></Show>
          </div>
        </DocSection>
        <DocSection id="payload" title="Payload" lead="Thin by design: ids and counts, never the data itself. Read it through the API, under the same privacy rules.">
          <Code lang="json" code={JSON.stringify({ type: "checkin.created", timestamp: "2026-11-20T12:00:00.000Z", member: { handle: "max" }, data: EVENT_EXAMPLE["checkin.created"] }, null, 2)} />
          <p><code>member.handle</code> is the same handle <code>GET /me</code> returns for that member's token, so an app serving many members can tell them apart.</p>
        </DocSection>
        <DocSection id="signing" title="The signing secret" lead="Each endpoint has its own whsec_ secret. We sign every delivery with it; you verify with it.">
          <p>Find it on your app's <b>Webhooks</b> tab: <b>Show signing secret</b> reveals it and copies it in one click. <b>Rotate</b> makes a new one, and the old one stops working at once.</p>
        </DocSection>
        <DocSection id="verify" title="Verifying a delivery" lead="Signed the Standard Webhooks way: webhook-id, webhook-timestamp and webhook-signature (v1, then a base64 HMAC-SHA256 of id.timestamp.body).">
          <Code lang="python" title="verify.py (without a library)" code={`import base64, hashlib, hmac, time

def verify(headers, body: bytes, secret: str) -> bool:
    key = base64.b64decode(secret.removeprefix("whsec_"))
    signed = f"{headers['webhook-id']}.{headers['webhook-timestamp']}.".encode() + body
    want = base64.b64encode(hmac.new(key, signed, hashlib.sha256).digest()).decode()
    fresh = abs(time.time() - int(headers["webhook-timestamp"])) < 300
    return fresh and any(hmac.compare_digest(want, s.split(",", 1)[1])
                         for s in headers["webhook-signature"].split())`} />
          <p>Or use a <Link to={`${P.examples}#verify` as any} class="text-primary hover:underline">Standard Webhooks library</Link>. Deduplicate on <code>webhook-id</code>: a retry carries the same id.</p>
        </DocSection>
        <DocSection id="retries" title="Answers and retries">
          <p>Answer with any 2xx within 10 seconds. Otherwise we retry after 1 minute, 5 minutes, 30 minutes, 2 hours, 6 hours and 24 hours, then mark the delivery failed. The dashboard shows every attempt with your server's answer, and can send any delivery again. <b>Send test</b> sends a <code>ping</code> at any time.</p>
        </DocSection>
      </div>
    </PlatformPage>
  );
}
