/**
 * /platform/developers: the developer portal (/developers redirects here). Onboarding, use cases and the showcase, then
 * docs anyone can read: quickstart, credentials and scopes, OAuth, webhooks, a reference rendered from the API's own
 * OpenAPI document with examples in curl, Python and TypeScript, MCP and SDKs. Apps are managed in the dashboard
 * (DevDashboard.tsx). Server: features/extapi.ts, extapi-spec.ts, oauth.ts and webhooks.ts.
 */
import { useQuery } from "@tanstack/solid-query";
import { createMemo, createSignal, For, Show } from "solid-js";
import { Link } from "@tanstack/solid-router";
import { Card, CardContent, CardHeader } from "~/components/ui/card";
import { Badge } from "~/components/ui/badge";
import { PageHeader } from "~/components/Stat";
import { Showcase } from "./Platform";

const BASE = () => `${location.origin}/api/external/v1`;
const code = "overflow-x-auto rounded-lg bg-muted p-3 text-xs leading-relaxed";
type Lang = "curl" | "python" | "typescript";
const snake = (s: string) => s.replace(/[A-Z]/g, (m) => `_${m.toLowerCase()}`);

/** A runnable example of one operation, built from its parameters' own examples. */
function sample(lang: Lang, path: string, method: string, op: any) {
  const needsKey = op.security?.length > 0;
  const q = (op.parameters ?? []).filter((p: any) => p.in === "query" && p.schema?.example !== undefined).slice(0, 2);
  const url = path.replace(/\{(\w+)\}/g, (_: string, n: string) => String((op.parameters ?? []).find((p: any) => p.name === n)?.schema?.example ?? n));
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

export default function Developers() {
  const spec = useQuery(() => ({ queryKey: ["openapi"], queryFn: () => fetch("/api/external/v1/openapi.json").then((r) => r.json()), staleTime: 300_000 }));
  const [lang, setLang] = createSignal<Lang>("curl");
  const ops = createMemo(() => {
    const s = spec.data; if (!s) return [] as { tag: string; items: { path: string; method: string; op: any }[] }[];
    const all = Object.entries<any>(s.paths).flatMap(([path, ms]) => Object.entries<any>(ms).map(([m, op]) => ({ path, method: m.toUpperCase(), op })));
    return (s.tags as { name: string }[]).map((t) => ({ tag: t.name, items: all.filter((o) => o.op.tags[0] === t.name) }));
  });
  const mcpUrl = () => `${location.origin}/api/external/mcp`;
  return (
    <div class="mx-auto max-w-4xl space-y-6" data-testid="developers">
      <PageHeader eyebrow="Platform" title={<>Build on <span class="vibrant-text">Internet Adventurer</span></>}
        crumbs={<Link to="/platform" class="hover:underline">Platform</Link>}
        subtitle="An open API for places and travel. Open place data needs no credential; a member's own places, check-ins, trail, lists and trips are read, or written, only by the apps they authorize."
        actions={<Link to="/platform/developers/dashboard" class="aurora inline-flex items-center rounded-full px-4 py-2 text-sm font-semibold" data-testid="open-dashboard">Your dashboard</Link>} />
      <nav aria-label="On this page" class="flex flex-wrap gap-2 text-sm">
        <For each={[["#start", "Get started"], ["#use-cases", "Use cases"], ["#quickstart", "Quickstart"], ["#credentials", "Credentials and scopes"], ["#oauth", "OAuth"], ["#webhooks", "Webhooks"],
          ["#reference", "Reference"], ["#mcp", "MCP"], ["#sdks", "SDKs"], ["#showcase", "Showcase"]]}>
          {([h, l]) => <a href={h} class="rounded-full px-3 py-1 ring-1 ring-border hover:bg-muted">{l}</a>}</For>
      </nav>

      <Card id="start"><CardHeader title="Get started" subtitle="Five steps from nothing to an app other members can connect." />
        <CardContent>
          <ol class="grid gap-3 text-sm sm:grid-cols-2">
            <For each={[
              ["Try the open data", "No account: search places with the first quickstart call below."],
              ["Make an app", "In your dashboard: a name, website and redirect address. You get a client id, and the Developer badge."],
              ["Use your own data", "Make a personal key for scripts, or connect your own account through OAuth while the app is in development."],
              ["Add a webhook", "Pick events, press Send test, and read the exact request and response in the delivery log."],
              ["Ask for review", "With a description, website and redirect address, request review. Approved apps work for everyone and can join the gallery."],
              ["Watch it run", "Requests by day, endpoint and status, an error rate, and the last 100 requests, all in the dashboard."],
            ]}>{([t, d], i) => (
              <li class="flex gap-3 rounded-xl border p-3"><span class="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-primary/15 text-xs font-semibold text-primary">{i() + 1}</span>
                <span><b>{t}.</b> <span class="text-muted-foreground">{d}</span></span></li>)}</For>
          </ol>
        </CardContent></Card>

      <Card id="use-cases"><CardHeader title="Use cases" subtitle="What people build, and the parts of the API each one uses." />
        <CardContent>
          <div class="grid gap-3 sm:grid-cols-2">
            <For each={[
              ["A personal site's travel map", "OAuth, GET /checkins?after=, webhooks", "Countries, cities and a live \"now in\" from your own history. See the dustinwhittle.com case study."],
              ["Replacing Foursquare or Swarm", "GET /checkins, /places, /lists, export", "Familiar shapes, stable cursors and a one-request NDJSON export of everything."],
              ["A tracker or wearable", "POST /location/points, location.added", "Send points from a watch, phone or car; read the trail back with GET /location/points."],
              ["An assistant that knows your places", "MCP, a read-only key", "\"Where did I eat in Lisbon?\" answered from your data, with the scopes you chose."],
              ["A check-in button", "GET /checkins/places, POST /checkins", "Your own app or a Shortcut checks in for you, with a note and who you were with."],
              ["Research on open places", "/open/search, /open/places/{id}", "No key: cities, parks, trails and heritage sites with Wikidata ids."],
            ]}>{([t, uses, d]) => (
              <div class="rounded-xl border p-3 text-sm"><div class="font-semibold">{t}</div><div class="mt-0.5 font-mono text-[11px] text-muted-foreground">{uses}</div><p class="mt-1">{d}</p></div>)}</For>
          </div>
        </CardContent></Card>

      <Card id="quickstart"><CardHeader title="Quickstart" subtitle="Two calls: one that needs nothing, one with a credential." />
        <CardContent class="space-y-3 text-sm">
          <p>1. Search the open place reference. No sign-up, no key:</p>
          <pre class={code}><code>{`curl "${BASE()}/open/search?q=lisbon&kind=city"`}</code></pre>
          <p>2. <a href="#apps" class="text-primary hover:underline">Make an app and a credential</a>, then read your own places:</p>
          <pre class={code}><code>{`export IA_KEY=ia_key_…\ncurl "${BASE()}/places?cc=PT&limit=100" -H "Authorization: Bearer $IA_KEY"`}</code></pre>
          <p>3. Check in from your app (the credential needs the <code>checkin</code> scope):</p>
          <pre class={code}><code>{`curl -X POST "${BASE()}/checkins" -H "Authorization: Bearer $IA_KEY" \\\n  -H "Content-Type: application/json" -d '{"name":"Miradouro da Graça","lat":38.7166,"lng":-9.1313,"note":"Sunset"}'`}</code></pre>
        </CardContent></Card>

      <Card id="credentials"><CardHeader title="Credentials and scopes" subtitle="Like a library card rather than a house key: a credential does only what its scopes name, and you can cancel it at any time." />
        <CardContent class="space-y-3 text-sm">
          <ul class="list-disc space-y-1 pl-5">
            <li>Send it as <code>Authorization: Bearer ia_key_…</code>. It is shown once; we keep only a one-way hash.</li>
            <li>Each credential belongs to one member and reads only that member's data. Places inside their privacy zones, and private homes, are never returned.</li>
            <li>Precision is set per credential: exact places, or cities only (no coordinates or addresses).</li>
            <li>{spec.data?.["x-rate-limit"]?.requests_per_hour_per_credential ?? 600} requests an hour per credential, then <code>429</code>. Open data is limited per network address.</li>
            <li>Errors are JSON: <code>{`{"detail": "This key can't read lists."}`}</code> with 400, 401, 403, 404 or 429.</li>
            <li>Lists page with a cursor: pass <code>next_cursor</code> (or <code>next_before</code> for check-ins) until it is null.</li>
          </ul>
          <Show when={spec.data}>
            <table class="w-full text-left text-sm"><caption class="sr-only">Scopes</caption>
              <thead><tr class="text-xs uppercase tracking-wider text-muted-foreground"><th scope="col" class="py-1 pr-3">Scope</th><th scope="col">Allows</th></tr></thead>
              <tbody><For each={Object.entries<string>(spec.data["x-scopes"])}>{([s, d]) => <tr class="border-t"><th scope="row" class="py-1.5 pr-3 font-mono text-xs font-normal">{s}</th><td>{d}</td></tr>}</For></tbody>
            </table>
          </Show>
        </CardContent></Card>

      <Card id="oauth"><CardHeader title="OAuth 2.1: connecting other members" subtitle="Personal keys read your own data. For anyone else's, send them to our consent screen; they choose what you may do, and can give less than you asked." />
        <CardContent class="space-y-3 text-sm">
          <ol class="list-decimal space-y-1 pl-5">
            <li>Make a PKCE verifier and its S256 challenge (every app must; there is no implicit flow).</li>
            <li>Send the member to <code>/oauth/authorize</code> with your client id, a registered redirect address, the scopes and a state.</li>
            <li>They come back to your redirect with <code>code</code> and <code>state</code>. Swap the code at <code>POST /api/oauth/token</code> with the verifier.</li>
            <li>Use the access token (<code>ia_at_…</code>, one hour) as a bearer token. Refresh with the refresh token (<code>ia_rt_…</code>), which changes every time: presenting an old one ends the grant.</li>
          </ol>
          <pre class={code}><code>{`GET ${location.origin}/oauth/authorize?response_type=code&client_id=ia_app_…
  &redirect_uri=https://you.example/callback&scope=checkins%20places
  &state=…&code_challenge=…&code_challenge_method=S256

curl -X POST ${location.origin}/api/oauth/token \\
  -d grant_type=authorization_code -d code=ia_code_… -d client_id=ia_app_… \\
  -d redirect_uri=https://you.example/callback -d code_verifier=…`}</code></pre>
          <p>Discovery: <a class="text-primary hover:underline" href="/.well-known/oauth-authorization-server">/.well-known/oauth-authorization-server</a> (RFC 8414) and <a class="text-primary hover:underline" href="/.well-known/oauth-protected-resource">/.well-known/oauth-protected-resource</a> (RFC 9728), so MCP clients find the sign-in on their own. Apps in development can be connected only by their developer; approved apps by anyone. Members see and disconnect apps in their privacy center.</p>
        </CardContent></Card>

      <Card id="webhooks"><CardHeader title="Webhooks" subtitle="Hear about changes within seconds instead of polling." />
        <CardContent class="space-y-3 text-sm">
          <ul class="list-disc space-y-1 pl-5">
            <li>Events: <code>checkin.created</code>, <code>checkin.deleted</code>, <code>checkins.synced</code>, <code>location.added</code>, and <code>ping</code> from Send test. Each is sent only for members who gave your app the matching scope.</li>
            <li>Thin payloads: ids and counts, never the data itself. Read it through the API, under the same privacy rules.</li>
            <li>Signed the <a class="text-primary hover:underline" href="https://www.standardwebhooks.com/" target="_blank" rel="noopener">Standard Webhooks</a> way: <code>webhook-id</code>, <code>webhook-timestamp</code>, and <code>webhook-signature: v1,&lt;base64 HMAC-SHA256 of id.timestamp.body&gt;</code> with your <code>whsec_…</code> secret.</li>
            <li>Answer 2xx within 10 seconds. Otherwise we retry after 1 minute, 5, 30, 2 hours, 6 and 24, then mark it failed. The dashboard shows every attempt and can redeliver any of them.</li>
          </ul>
          <pre class={code}><code>{`import base64, hashlib, hmac, time

def verify(headers, body: bytes, secret: str) -> bool:
    key = base64.b64decode(secret.removeprefix("whsec_"))
    signed = f"{headers['webhook-id']}.{headers['webhook-timestamp']}.".encode() + body
    want = base64.b64encode(hmac.new(key, signed, hashlib.sha256).digest()).decode()
    fresh = abs(time.time() - int(headers["webhook-timestamp"])) < 300
    return fresh and any(hmac.compare_digest(want, s.split(",", 1)[1])
                         for s in headers["webhook-signature"].split())`}</code></pre>
        </CardContent></Card>

      <section id="reference" class="space-y-4" aria-labelledby="ref-h">
        <div class="flex flex-wrap items-center gap-2"><h2 id="ref-h" class="font-display text-xl font-semibold">Reference</h2>
          <a class="text-sm text-primary hover:underline" href="/api/external/v1/openapi.json">OpenAPI 3.1 document</a>
          <div class="ml-auto flex gap-1" role="group" aria-label="Example language">
            <For each={["curl", "python", "typescript"] as Lang[]}>{(l) => <button type="button" aria-pressed={lang() === l ? "true" : "false"}
              class={`rounded-full px-3 py-1 text-xs ring-1 ring-border ${lang() === l ? "bg-foreground text-background" : "hover:bg-muted"}`} onClick={() => setLang(l)}>{l === "curl" ? "curl" : l === "python" ? "Python" : "TypeScript"}</button>}</For>
          </div></div>
        <Show when={spec.data} fallback={<p class="text-sm text-muted-foreground">{spec.error ? "The reference couldn't be loaded." : "Loading the reference…"}</p>}>
          <For each={ops()}>{(g) => (
            <Card><CardHeader title={g.tag} />
              <CardContent class="space-y-3">
                <For each={g.items}>{(o) => (
                  <details class="rounded-xl border p-3" data-testid="api-op">
                    <summary class="flex cursor-pointer flex-wrap items-center gap-2 text-sm">
                      <span class={`rounded px-1.5 py-0.5 font-mono text-[11px] font-semibold ${o.method === "GET" ? "bg-good/15 text-good" : o.method === "POST" ? "bg-primary/15 text-primary" : "bg-bad/15 text-bad"}`}>{o.method}</span>
                      <code class="text-xs">{o.path}</code><span class="text-muted-foreground">{o.op.summary}</span>
                      <span class="ml-auto"><Badge variant="outline">{o.op["x-scope"] ? `scope: ${o.op["x-scope"]}` : o.op.security.length ? "any credential" : "no credential"}</Badge></span>
                    </summary>
                    <div class="mt-3 space-y-3 text-sm">
                      <Show when={o.op.description}><p>{o.op.description}</p></Show>
                      <Show when={(o.op.parameters?.length ?? 0) + (o.op.requestBody ? 1 : 0)}>
                        <table class="w-full text-left text-xs"><caption class="sr-only">Parameters</caption><tbody>
                          <For each={[...(o.op.parameters ?? []).map((p: any) => ({ ...p, type: p.schema.type })),
                            ...Object.entries<any>(o.op.requestBody?.content["application/json"].schema.properties ?? {}).map(([name, v]) => ({ name, in: "body", type: v.type, description: v.description }))]}>
                            {(p: any) => <tr class="border-t"><th scope="row" class="w-40 py-1 pr-2 font-mono font-normal">{p.name}{p.required ? " *" : ""}</th>
                              <td class="w-24 text-muted-foreground">{p.in} · {p.type}</td><td>{p.description}</td></tr>}</For>
                        </tbody></table>
                      </Show>
                      <pre class={code}><code>{sample(lang(), o.path, o.method, o.op)}</code></pre>
                      <p class="text-xs font-medium text-muted-foreground">Response</p>
                      <pre class={code}><code>{(() => { const ct = Object.values<any>(o.op.responses)[0].content ?? {}; const ex = (ct["application/json"] ?? Object.values<any>(ct)[0])?.example;
                        return o.op["x-stream"] && Array.isArray(ex) ? ex.map((x: any) => JSON.stringify(x)).join("\n") : JSON.stringify(ex, null, 2); })()}</code></pre>
                      <p class="text-xs text-muted-foreground">MCP tool: <code>{snake(o.op.operationId)}</code></p>
                    </div>
                  </details>)}</For>
              </CardContent></Card>)}</For>
        </Show>
      </section>

      <Card id="mcp"><CardHeader title="MCP: for AI assistants" subtitle="Every operation is also a Model Context Protocol tool, so an assistant can search open places, or, with a member's credential, read their places and check in." />
        <CardContent class="space-y-3 text-sm">
          <p>The server is at <code>{mcpUrl()}</code> (HTTP, POST only, stateless). Add it to an MCP client with the credential as a bearer token:</p>
          <pre class={code}><code>{JSON.stringify({ mcpServers: { internetadventurer: { type: "http", url: mcpUrl(), headers: { Authorization: "Bearer ia_key_…" } } } }, null, 2)}</code></pre>
          <p>Without a credential only the open-data tools work. Give an assistant a read-only credential unless you want it to check in for you.</p>
        </CardContent></Card>

      <Card id="sdks"><CardHeader title="SDKs" subtitle="One file each, no build step: copy it into your project. Both follow pages for you and retry only reads." />
        <CardContent class="space-y-3 text-sm">
          <div class="flex flex-wrap gap-2">
            <a class="rounded-lg px-3 py-1.5 ring-1 ring-border hover:bg-muted" href="/sdk/internetadventurer.py" download>Python (httpx)</a>
            <a class="rounded-lg px-3 py-1.5 ring-1 ring-border hover:bg-muted" href="/sdk/internetadventurer.ts" download>TypeScript (fetch)</a>
          </div>
          <pre class={code}><code>{`from internetadventurer import Client\n\nwith Client(os.environ["IA_KEY"]) as ia:\n    for place in ia.places(cc="PT"):\n        print(place["name"], place.get("visits"))\n    new = list(ia.checkins(after=last_synced_at))   # only what's new since your last sync\n    ia.check_in(name="Miradouro da Graça", lat=38.7166, lng=-9.1313, note="Sunset")`}</code></pre>
        </CardContent></Card>

      <section id="showcase"><Showcase /></section>
    </div>
  );
}
