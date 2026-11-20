/**
 * /developers: the developer portal. Docs anyone can read (quickstart, credentials and scopes, a reference rendered
 * from the API's own OpenAPI document with examples in curl, Python and TypeScript, MCP, SDKs), and, signed in, your apps
 * and their credentials. Server: features/extapi.ts and extapi-spec.ts.
 */
import { useQuery, useQueryClient } from "@tanstack/solid-query";
import { createMemo, createSignal, For, Show } from "solid-js";
import { Link } from "@tanstack/solid-router";
import { del, errText, get, post } from "~/lib/api";
import { useSession } from "~/lib/session";
import { date } from "~/lib/utils";
import { Card, CardContent, CardHeader } from "~/components/ui/card";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Badge } from "~/components/ui/badge";
import { PageHeader } from "~/components/Stat";
import { Sure } from "~/features/social/people";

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
  const ses = useSession();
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
      <PageHeader title={<>Build on <span class="vibrant-text">Internet Adventurer</span></>}
        subtitle="An open API for places and travel. Open place data needs no credential; a member's own places, check-ins, lists and trips are read, or written, only by the apps they authorize." />
      <nav aria-label="On this page" class="flex flex-wrap gap-2 text-sm">
        <For each={[["#quickstart", "Quickstart"], ["#credentials", "Credentials and scopes"], ["#reference", "Reference"], ["#mcp", "MCP"], ["#sdks", "SDKs"], ["#apps", "Your apps"]]}>
          {([h, l]) => <a href={h} class="rounded-full px-3 py-1 ring-1 ring-border hover:bg-muted">{l}</a>}</For>
      </nav>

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
                      <pre class={code}><code>{JSON.stringify(Object.values<any>(o.op.responses)[0].content["application/json"].example, null, 2)}</code></pre>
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

      <section id="apps" aria-labelledby="apps-h" class="space-y-3">
        <h2 id="apps-h" class="font-display text-xl font-semibold">Your apps</h2>
        <Show when={ses.data?.user} fallback={<Card><CardContent class="pt-5 text-sm">Sign in to make an app and its credentials. Open data needs neither. <Link to="/" class="text-primary hover:underline">Sign in</Link></CardContent></Card>}>
          <Apps />
        </Show>
      </section>
    </div>
  );
}

function Apps() {
  const qc = useQueryClient();
  const q = useQuery(() => ({ queryKey: ["developer-apps"], queryFn: () => get<any>("/api/v1/developer/apps") }));
  const [name, setName] = createSignal(""), [site, setSite] = createSignal("");
  const [made, setMade] = createSignal(""), [msg, setMsg] = createSignal(""), [err, setErr] = createSignal("");
  const run = async (f: () => Promise<any>, ok: string) => {
    setErr(""); setMsg("");
    try { const r = await f(); qc.setQueryData(["developer-apps"], (x: any) => ({ ...x, apps: r.apps })); if (r.key) setMade(r.key); setMsg(ok); return true; }
    catch (e) { setErr(errText(e, { ref: false })); return false; }
  };
  return (
    <div class="space-y-4" data-testid="developer-apps">
      <Show when={q.error}><p role="alert" class="text-sm text-bad">{errText(q.error)}</p></Show>
      <Show when={made()}>
        <div class="rounded-xl border bg-muted/50 p-3 text-sm" data-testid="api-key-made">
          <p class="mb-1 font-medium">Your new credential. Copy it now: it won't be shown again.</p>
          <div class="flex flex-wrap items-center gap-2"><code class="min-w-0 flex-1 break-all text-xs" data-testid="api-key-value">{made()}</code>
            <Button size="sm" variant="outline" onClick={async () => { try { await navigator.clipboard.writeText(made()); setMsg("Copied."); } catch { setMsg("Select the credential and copy it."); } }}>Copy</Button>
            <Button size="sm" variant="ghost" onClick={() => setMade("")}>Done</Button></div>
        </div>
      </Show>
      <For each={q.data?.apps ?? []}>{(a: any) => (
        <Card data-testid="developer-app"><CardHeader title={a.name} subtitle={[a.description, a.website].filter(Boolean).join(" · ") || `Made ${date(a.created_at, 10)}`}
          action={<Sure label="Delete app" sure="Delete it and its credentials?" onDo={() => run(() => del(`/api/v1/developer/apps/${a.id}`), `${a.name} is deleted; its credentials no longer work.`)} />} />
          <CardContent class="space-y-3 text-sm">
            <Show when={a.keys.length} fallback={<p class="text-muted-foreground">No credentials yet.</p>}>
              <ul class="divide-y">
                <For each={a.keys}>{(k: any) => (
                  <li class="flex flex-wrap items-center gap-2 py-2">
                    <span class="min-w-0 flex-1"><b>{k.name}</b> <code class="text-xs text-muted-foreground">…{k.hint}</code>
                      <span class="block text-xs text-muted-foreground">{k.scopes.join(", ")} · {k.precision === "city" ? "cities only" : "exact places"}
                        {k.last_used_at ? ` · last used ${date(k.last_used_at, 10)}` : " · never used"} · {k.used_this_hour} of {q.data.limits.requests_per_hour} requests this hour</span></span>
                    <Sure label="Revoke" sure="Revoke it?" onDo={() => run(() => del(`/api/v1/developer/keys/${k.id}`), `${k.name} no longer works.`)} />
                  </li>)}</For>
              </ul>
            </Show>
            <NewKey app={a} scopes={q.data.scopes} help={q.data.scope_help} onMake={(b) => run(() => post(`/api/v1/developer/apps/${a.id}/keys`, b), "Credential made.")} />
          </CardContent></Card>)}</For>
      <Card><CardHeader title="New app" subtitle="An app is a name for what you're building; its credentials do the work. Members with an app get the Developer badge." />
        <CardContent>
          <form class="grid gap-2 sm:grid-cols-[1fr_1fr_auto]" onSubmit={async (e) => { e.preventDefault(); if (await run(() => post("/api/v1/developer/apps", { name: name(), website: site() }), "App made. Add a credential to it.")) { setName(""); setSite(""); } }}>
            <div><label for="app-name" class="mb-1 block text-xs font-medium">Name</label><Input id="app-name" value={name()} maxlength={60} autocomplete="off" placeholder="My travel site" onInput={(e) => setName(e.currentTarget.value)} /></div>
            <div><label for="app-site" class="mb-1 block text-xs font-medium">Website (optional)</label><Input id="app-site" type="url" value={site()} autocomplete="off" placeholder="https://example.com" onInput={(e) => setSite(e.currentTarget.value)} /></div>
            <Button type="submit" class="self-end" disabled={!name().trim()} data-testid="app-create">Make app</Button>
          </form>
        </CardContent></Card>
      <Show when={msg()}><p role="status" class="text-xs text-muted-foreground">{msg()}</p></Show>
      <Show when={err()}><p role="alert" class="text-xs text-bad">{err()}</p></Show>
    </div>
  );
}

function NewKey(props: { app: any; scopes: string[]; help: Record<string, string>; onMake: (b: any) => void }) {
  const [open, setOpen] = createSignal(false);
  const [name, setName] = createSignal(""), [scopes, setScopes] = createSignal<string[]>(["places"]), [precision, setPrecision] = createSignal("exact");
  return (
    <Show when={open()} fallback={<Button size="sm" variant="outline" onClick={() => setOpen(true)} data-testid="key-new">New credential</Button>}>
      <form class="space-y-3 rounded-xl border p-3" onSubmit={(e) => { e.preventDefault(); props.onMake({ name: name(), scopes: scopes(), precision: precision() }); setOpen(false); setName(""); }}>
        <div><label for={`k-name-${props.app.id}`} class="mb-1 block text-xs font-medium">Credential name</label>
          <Input id={`k-name-${props.app.id}`} value={name()} maxlength={60} autocomplete="off" placeholder="Production" onInput={(e) => setName(e.currentTarget.value)} /></div>
        <fieldset><legend class="mb-1 text-xs font-medium">It may</legend>
          <For each={props.scopes}>{(s) => (
            <label class="flex items-start gap-2 py-0.5"><input type="checkbox" class="mt-1" checked={scopes().includes(s)}
              onChange={(e) => setScopes((x) => (e.currentTarget.checked ? [...x, s] : x.filter((y) => y !== s)))} />
              <span><code class="text-xs">{s}</code> <span class="text-muted-foreground">{props.help[s]}</span></span></label>)}</For>
        </fieldset>
        <label class="flex flex-wrap items-center gap-2"><span class="text-xs font-medium">How precisely</span>
          <select class="rounded-lg border bg-background px-2 py-1.5" value={precision()} onChange={(e) => setPrecision(e.currentTarget.value)}>
            <option value="exact">Exact places (with coordinates)</option><option value="city">Cities only (no coordinates or addresses)</option>
          </select></label>
        <div class="flex gap-2"><Button type="submit" size="sm" disabled={!scopes().length} data-testid="key-create">Make credential</Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button></div>
      </form>
    </Show>
  );
}
