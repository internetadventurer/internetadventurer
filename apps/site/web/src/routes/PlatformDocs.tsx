/**
 * /platform/documentation: the developer documentation, one page per job.
 * - Getting started (/platform/documentation): concepts in order: base URL and versions, credentials, scopes and precision,
 *   OAuth 2.1, requests and responses (problem details, pagination, RateLimit headers, Idempotency-Key), MCP and SDKs.
 * - Quick start (/quickstart): from nothing to your own data in five steps.
 * - API reference (/reference): every operation, rendered from the API's own OpenAPI 3.1 document: a list on the left,
 *   the operation in the middle, and a dark panel beside it with the example in seven languages (written with our
 *   client libraries, features/platform/snippets.ts), the response and a live console.
 * - Examples (/examples): the common recipes, end to end.
 * - Webhooks (/webhooks): events (app.disconnected included), payloads, signatures and retries.
 * Server: features/extapi.ts, extapi-spec.ts, oauth.ts and webhooks.ts.
 */
import { useQuery } from "@tanstack/solid-query";
import { createMemo, createSignal, For, Show } from "solid-js";
import { Link } from "@tanstack/solid-router";
import { ArrowRight, Play } from "@lucide/solid";
import { Card } from "~/components/ui/card";
import { Badge } from "~/components/ui/badge";
import { Code, CodeTabs, type Lang } from "~/features/platform/code";
import { DocSection, P, PlatformPage } from "~/features/platform/shell";
import { opParams, SDK_LANGS, snippets } from "~/features/platform/snippets";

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
    <Link to={props.to as any} class="mt-8 flex items-center gap-3 rounded-3xl border bg-card p-5 hover:border-primary/50">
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
        ["limits", "Rate limits"], ["idempotency", "Idempotency"], ["mcp", "MCP"], ["sdks", "Client libraries"]]} />
      <div class="space-y-8 text-[15px] leading-relaxed">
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

        <DocSection id="sdks" title="Client libraries" lead="Seven languages, generated from the OpenAPI document so they never drift from the API (install, errors and pages for each: the Libraries page). Each is one file with no build step: copy it into your project. They send your token, retry 429s and 5xx with backoff (honouring Retry-After), put an Idempotency-Key on every POST so a retry never acts twice, raise problem details as errors, follow pages for you (the …All methods) and stream exports.">
          <ul class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" data-testid="sdk-list">
            <For each={SDK_LANGS}>{(l) => (
              <li class="flex flex-col gap-1 rounded-2xl border bg-card p-4">
                <span class="font-semibold">{l.label}</span><span class="text-xs text-muted-foreground">{l.install}</span>
                <a class="mt-1 text-sm text-primary hover:underline" href={`/sdk/${l.file}`} download>{l.file}</a>
              </li>)}</For>
            <li class="flex flex-col gap-1 rounded-2xl border bg-card p-4">
              <span class="font-semibold">Postman</span><span class="text-xs text-muted-foreground">Every operation with its example; set the token variable.</span>
              <a class="mt-1 text-sm text-primary hover:underline" href="/sdk/internetadventurer.postman_collection.json" download>internetadventurer.postman_collection.json</a>
            </li>
          </ul>
          <CodeTabs tabs={[
            { id: "curl", label: "curl", lang: "bash", code: `curl "${BASE()}/checkins?q=coffee&from=2026-01-01" -H "Authorization: Bearer $IA_TOKEN"` },
            { id: "node", label: "Node.js", lang: "javascript", code: `import { InternetAdventurer } from "./internetadventurer.mjs";\n\nconst ia = new InternetAdventurer({ token: process.env.IA_TOKEN });\nfor await (const k of ia.listCheckinsAll({ q: "coffee", from: "2026-01-01" })) {\n  console.log(k.at_iso, k.place.name);\n}` },
            { id: "typescript", label: "TypeScript", lang: "typescript", code: `import { InternetAdventurer, ApiError } from "./internetadventurer.js";\n\nconst ia = new InternetAdventurer({ token: process.env.IA_TOKEN });\ntry {\n  const { place } = await ia.getPlace("4b0588f9f964a520a5d522e3");\n  await ia.proposePlaceChange(place.id!, { changes: { name: "Time Out Market Lisboa" }, note: "Its signs say so." });\n} catch (e) {\n  if (e instanceof ApiError) console.error(e.status, e.detail, e.requestId);\n}` },
            { id: "python", label: "Python", lang: "python", code: `import os\nfrom internetadventurer import Client\n\nwith Client(os.environ["IA_TOKEN"]) as ia:\n    for k in ia.list_checkins_all(q="coffee", from_="2026-01-01"):\n        print(k["at_iso"], k["place"]["name"])` },
            { id: "php", label: "PHP", lang: "php", code: `<?php\nrequire 'InternetAdventurer.php';\n\n$ia = new InternetAdventurer\\Client(getenv('IA_TOKEN'));\nforeach ($ia->listCheckinsAll(['q' => 'coffee', 'from' => '2026-01-01']) as $k) {\n    echo $k['at_iso'], ' ', $k['place']['name'], PHP_EOL;\n}` },
            { id: "go", label: "Go", lang: "go", code: `c := ia.New(os.Getenv("IA_TOKEN"))\nerr := c.ListCheckinsAll(ctx, ia.Params{"q": "coffee", "from": "2026-01-01"}, func(k ia.Object) bool {\n\tfmt.Println(k["at_iso"], k["place"].(ia.Object)["name"])\n\treturn true\n})` },
            { id: "ruby", label: "Ruby", lang: "ruby", code: `require_relative "internetadventurer"\n\nia = InternetAdventurer::Client.new(ENV.fetch("IA_TOKEN"))\nia.list_checkins_all(q: "coffee", from: "2026-01-01") { |k| puts "#{k["at_iso"]} #{k["place"]["name"]}" }` },
          ]} />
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
      <ol class="space-y-8">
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

// -------------------------------------------------------------------------------------------------------- libraries
type LibDoc = { id: string; install: string; installLang: Lang; setup: string; errors: string; pages: string; test: string };
/** Each library's page content: how to get it, sign in, handle errors and follow pages. Written with the libraries
 * (web/public/sdk/ and sdks/), which scripts/sdks.ts generates from the OpenAPI document. */
const LIBS: Record<string, LibDoc> = {
  node: { id: "node", installLang: "bash", install: "curl -O https://internetadventurer.com/sdk/internetadventurer.mjs\n# once published: npm install @internetadventurer/sdk",
    setup: `import { InternetAdventurer } from "./internetadventurer.mjs";\n\nconst ia = new InternetAdventurer({ token: process.env.IA_TOKEN, maxRetries: 2, timeoutMs: 30_000 });\nconst { name, scopes } = await ia.getMe();`,
    errors: `import { ApiError } from "./internetadventurer.mjs";\n\ntry {\n  await ia.updateCheckin("ia_k3J9", { note: "Lunch with Ana" });\n} catch (e) {\n  if (!(e instanceof ApiError)) throw e;\n  // e.status, e.title, e.detail, e.hint, e.requestId (quote it to us)\n  if (e.status === 409) console.log("Made on Foursquare: propose a change instead");\n}`,
    pages: `for await (const k of ia.listCheckinsAll({ q: "coffee", limit: 200 })) {\n  console.log(k.at_iso, k.place.name);\n}\nfor await (const row of ia.exportCheckins()) save(row);   // NDJSON, one at a time`,
    test: "node --test" },
  typescript: { id: "typescript", installLang: "bash", install: "curl -O https://internetadventurer.com/sdk/internetadventurer.ts\n# once published: npm install @internetadventurer/sdk",
    setup: `import { InternetAdventurer, type ListCheckinsParams, type ListCheckinsResponse } from "./internetadventurer.js";\n\nconst ia = new InternetAdventurer({ token: process.env.IA_TOKEN });\nconst q: ListCheckinsParams = { city: "Lisboa", from: "2025-01-01" };\nconst { checkins, next_before } = await ia.listCheckins(q);   // typed from the OpenAPI document`,
    errors: `try {\n  await ia.getPlace(id);\n} catch (e) {\n  if (e instanceof ApiError && e.status === 404) return null;\n  throw e;\n}`,
    pages: `const all: NonNullable<ListCheckinsResponse["checkins"]> = [];\nfor await (const k of ia.listCheckinsAll({ source: "internetadventurer" })) all.push(k);`,
    test: "tsc && node --test" },
  python: { id: "python", installLang: "bash", install: "curl -O https://internetadventurer.com/sdk/internetadventurer.py   # needs: pip install httpx\n# once published: pip install internetadventurer",
    setup: `import os\nfrom internetadventurer import Client\n\nwith Client(os.environ["IA_TOKEN"], timeout=30, max_retries=2) as ia:\n    me = ia.get_me()`,
    errors: `from internetadventurer import ApiError\n\ntry:\n    ia.update_checkin("ia_k3J9", note="Lunch with Ana")\nexcept ApiError as e:\n    # e.status, e.title, e.detail, e.hint, e.request_id\n    if e.status == 409:\n        print("Made on Foursquare: propose a change instead")`,
    pages: `for k in ia.list_checkins_all(q="coffee", from_="2025-01-01"):   # keyword names get a trailing _\n    print(k["at_iso"], k["place"]["name"])\nfor row in ia.export_checkins():   # NDJSON, streamed\n    save(row)`,
    test: "pytest" },
  php: { id: "php", installLang: "bash", install: "curl -O https://internetadventurer.com/sdk/InternetAdventurer.php\n# once published: composer require internetadventurer/sdk",
    setup: `<?php\nrequire 'InternetAdventurer.php';\n\n$ia = new InternetAdventurer\\Client(getenv('IA_TOKEN'), maxRetries: 2, timeout: 30);\n$me = $ia->getMe();`,
    errors: `try {\n    $ia->updateCheckin('ia_k3J9', ['note' => 'Lunch with Ana']);\n} catch (InternetAdventurer\\ApiError $e) {\n    // $e->status, $e->body['detail'], $e->requestId\n    if ($e->status === 409) echo "Made on Foursquare: propose a change instead\\n";\n}`,
    pages: `foreach ($ia->listCheckinsAll(['q' => 'coffee']) as $k) {\n    echo $k['at_iso'], ' ', $k['place']['name'], PHP_EOL;\n}`,
    test: "php tests/run.php" },
  go: { id: "go", installLang: "bash", install: "curl -O https://internetadventurer.com/sdk/internetadventurer.go   # into a package of your own\n# once published: go get github.com/internetadventurer/internetadventurer.com/sdks/go/v2",
    setup: `c := ia.New(os.Getenv("IA_TOKEN"))\nc.MaxRetries = 2\nc.HTTP.Timeout = 30 * time.Second\nme, err := c.GetMe(ctx)`,
    errors: `_, err := c.UpdateCheckin(ctx, "ia_k3J9", ia.Params{"note": "Lunch with Ana"})\nvar apiErr *ia.APIError\nif errors.As(err, &apiErr) && apiErr.Status == 409 {\n\tfmt.Println("Made on Foursquare: propose a change instead", apiErr.RequestID)\n}`,
    pages: `err := c.ListCheckinsAll(ctx, ia.Params{"q": "coffee"}, func(k ia.Object) bool {\n\tfmt.Println(k["at_iso"])\n\treturn true   // false stops early\n})`,
    test: "go test ./..." },
  ruby: { id: "ruby", installLang: "bash", install: "curl -O https://internetadventurer.com/sdk/internetadventurer.rb\n# once published: gem install internetadventurer",
    setup: `require_relative "internetadventurer"\n\nia = InternetAdventurer::Client.new(ENV.fetch("IA_TOKEN"), max_retries: 2, timeout: 30)\nme = ia.get_me`,
    errors: `begin\n  ia.update_checkin("ia_k3J9", note: "Lunch with Ana")\nrescue InternetAdventurer::ApiError => e\n  # e.status, e.title, e.detail, e.hint, e.request_id\n  puts "Made on Foursquare: propose a change instead" if e.status == 409\nend`,
    pages: `ia.list_checkins_all(q: "coffee") { |k| puts k["at_iso"] }\nia.list_checkins_all(q: "coffee").first(10)   # an Enumerator without a block`,
    test: "ruby -Ilib test/test_client.rb" },
};

/** The libraries: one place for installing and using each, with the behaviour they share. */
export function Libraries() {
  const tab = (k: keyof LibDoc) => SDK_LANGS.filter((l) => LIBS[l.id]).map((l) => ({ id: l.id, label: l.label, lang: k === "install" ? LIBS[l.id].installLang : l.lang, code: LIBS[l.id][k] }));
  return (
    <PlatformPage testid="libraries" title="Client libraries" crumbs={[{ to: P.docs, label: "Documentation" }, { to: P.libraries, label: "Libraries" }]}
      subtitle="Node.js, TypeScript, Python, PHP, Go and Ruby, plus curl and Postman: every operation as a method, generated from the API's OpenAPI document so they never drift from it.">
      <div class="space-y-8">
        <ul class="grid gap-4 sm:grid-cols-2 lg:grid-cols-4" data-testid="lib-list">
          <For each={SDK_LANGS}>{(l) => (
            <li class="flex flex-col gap-1 rounded-2xl border bg-card p-4">
              <span class="font-semibold">{l.label}</span><span class="text-xs text-muted-foreground">{l.install}</span>
              <a class="mt-1 text-sm text-primary hover:underline" href={`/sdk/${l.file}`} download>{l.file}</a>
            </li>)}</For>
          <li class="flex flex-col gap-1 rounded-2xl border bg-card p-4">
            <span class="font-semibold">Postman</span><span class="text-xs text-muted-foreground">Every operation with its example; set the token variable.</span>
            <a class="mt-1 text-sm text-primary hover:underline" href="/sdk/internetadventurer.postman_collection.json" download>Postman collection</a>
          </li>
        </ul>
        <DocSection id="install" title="Install" lead="Each library is one file with no build step. Until the packages reach npm, PyPI, Packagist, the Go proxy and RubyGems, download the file into your project.">
          <CodeTabs tabs={tab("install")} />
        </DocSection>
        <DocSection id="sign-in" title="Sign in" lead="Pass a personal key (your own data) or an OAuth access token (members who connected your app). Never put either in code: read it from the environment.">
          <CodeTabs tabs={tab("setup")} />
        </DocSection>
        <DocSection id="errors" title="Errors" lead="Every refusal is a problem (RFC 9457), raised as the library's error with the status, title, detail, a hint when there's something to do, and the request id. Quote the id when you ask us about it.">
          <CodeTabs tabs={tab("errors")} />
        </DocSection>
        <DocSection id="pages" title="Pages and exports" lead="Listing operations come in two forms: one page (with its cursor), or the …All form that follows the pages and yields each item. Exports stream one record at a time.">
          <CodeTabs tabs={tab("pages")} />
        </DocSection>
        <DocSection id="behaviour" title="What every library does for you">
          <ul class="grid gap-4 text-sm md:grid-cols-2">
            <li class="rounded-2xl border p-4"><b>Retries.</b> 429 and 5xx are retried twice with backoff, waiting as long as <code>Retry-After</code> says (up to a minute). Edits (PATCH) are retried only on 429.</li>
            <li class="rounded-2xl border p-4"><b>Idempotency.</b> Every POST carries an <code>Idempotency-Key</code>, kept across retries, so a retried check-in or proposal happens once.</li>
            <li class="rounded-2xl border p-4"><b>Rate limits.</b> Each answer carries <code>RateLimit</code> and <code>RateLimit-Policy</code>; the libraries wait them out for you on 429.</li>
            <li class="rounded-2xl border p-4"><b>Versions.</b> One version for every library, following the API: new operations are minor releases, a renamed method is a major one. The changelog is in the repository.</li>
          </ul>
        </DocSection>
        <DocSection id="from-source" title="From the source" lead="The libraries are generated with the API, tested in their own languages, and released together. Building one yourself:">
          <CodeTabs tabs={tab("test")} />
          <p class="text-sm text-muted-foreground">In the repository: <code>mise run sdk</code> regenerates them from the OpenAPI document, <code>mise run sdk:test</code> runs each package's tests, and <code>mise run sdk:release -- &lt;version&gt;</code> versions and builds them.</p>
        </DocSection>
      </div>
      <Next to={P.reference} label="API reference" text="Every operation, with its example in each of these libraries and a console to run it live." />
    </PlatformPage>
  );
}

// -------------------------------------------------------------------------------------------------------- reference
const METHOD: Record<string, string> = { GET: "bg-ok-soft text-ok-fg", POST: "bg-ice text-primary", PATCH: "bg-warn/15 text-foreground", DELETE: "bg-bad/10 text-bad" };
const slugOf = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, "-");
type RefOp = { path: string; method: string; op: any };

/** The key or token the console sends: kept in this page's memory only, never stored. */
const [consoleToken, setConsoleToken] = createSignal("");

/**
 * The reference, laid out like the best API references: operations listed on the left; each operation's description
 * and parameters in the middle; its example in every language, the response and a live console in a dark panel that
 * stays beside it.
 */
export function Reference() {
  const spec = useSpec();
  const groups = createMemo(() => {
    const s = spec.data; if (!s) return [] as { tag: string; items: RefOp[] }[];
    const all: RefOp[] = Object.entries<any>(s.paths).flatMap(([path, ms]) => Object.entries<any>(ms).map(([m, op]) => ({ path, method: m.toUpperCase(), op })));
    return (s.tags as { name: string }[]).map((t) => ({ tag: t.name, items: all.filter((o) => o.op.tags[0] === t.name) }));
  });
  const [filter, setFilter] = createSignal("");
  const shown = (o: RefOp) => { const f = filter().trim().toLowerCase(); return !f || `${o.method} ${o.path} ${o.op.summary} ${o.op.operationId}`.toLowerCase().includes(f); };
  return (
    <PlatformPage wide testid="reference" title="API reference" crumbs={[{ to: P.docs, label: "Documentation" }, { to: P.reference, label: "Reference" }]}
      subtitle={<>Every operation, from the API's own <a href="/api/external/v1/openapi.json" class="underline">OpenAPI 3.1 document</a>, with an example in seven languages and a console to run it live. Each is also an MCP tool.</>}>
      <Show when={spec.data} fallback={<p class="text-sm text-muted-foreground">{spec.error ? "The reference couldn't be loaded." : "Loading the reference…"}</p>}>
        <div class="grid gap-4 lg:grid-cols-[15rem_minmax(0,1fr)]">
          <aside class="lg:sticky lg:top-20 lg:max-h-[calc(100dvh-6rem)] lg:self-start lg:overflow-y-auto" aria-label="Operations">
            <label class="mb-3 block"><span class="sr-only">Filter operations</span>
              <input type="search" class="field field-sm w-full" placeholder="Filter operations" value={filter()} onInput={(e) => setFilter(e.currentTarget.value)} data-testid="ref-filter" /></label>
            <nav class="space-y-4 text-sm">
              <For each={groups()}>{(g) => (
                <Show when={g.items.some(shown)}>
                  <div><a href={`#${slugOf(g.tag)}`} class="text-xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground">{g.tag}</a>
                    <ul class="mt-1 space-y-0.5"><For each={g.items.filter(shown)}>{(o) => (
                      <li><a href={`#${o.op.operationId}`} class="flex items-start gap-2 rounded-lg px-2 py-1 leading-snug hover:bg-muted">
                        <span class={`mt-0.5 w-12 shrink-0 rounded px-1 text-center font-mono text-[10px] font-semibold ${METHOD[o.method] ?? "bg-muted"}`}>{o.method}</span>
                        <span>{o.op.summary}</span></a></li>)}</For></ul></div>
                </Show>)}</For>
            </nav>
          </aside>
          <div class="min-w-0 space-y-8">
            <ConsoleToken />
            <For each={groups()}>{(g) => (
              <Show when={g.items.some(shown)}>
                <section id={slugOf(g.tag)} aria-labelledby={`${slugOf(g.tag)}-h`} class="scroll-mt-24 space-y-8">
                  <h2 id={`${slugOf(g.tag)}-h`} class="font-display text-3xl font-semibold tracking-tight">{g.tag}</h2>
                  <For each={g.items.filter(shown)}>{(o) => <Operation {...o} />}</For>
                </section>
              </Show>)}</For>
          </div>
        </div>
      </Show>
    </PlatformPage>
  );
}

function ConsoleToken() {
  return (
    <div class="rounded-3xl border bg-card p-4 text-sm" data-testid="console-token">
      <label class="block space-y-1"><span class="field-label">Your key or access token, to run examples live</span>
        <input type="password" class="field w-full font-mono" autocomplete="off" spellcheck={false} placeholder="ia_key_… (from the dashboard)" value={consoleToken()} onInput={(e) => setConsoleToken(e.currentTarget.value.trim())} /></label>
      <p class="mt-2 text-xs text-muted-foreground">It stays in this page's memory and goes only to {location.host}; reload and it's gone. Open data works without one.
        Prefer Postman? <a href="/sdk/internetadventurer.postman_collection.json" download class="text-primary hover:underline">Download the collection</a> and set its <code>token</code> variable.</p>
    </div>
  );
}

function Operation(o: RefOp) {
  const params = () => opParams(o.op).map((p) => ({ ...p, description: [...(o.op.parameters ?? []), ...Object.entries<any>(o.op.requestBody?.content?.["application/json"]?.schema?.properties ?? {}).map(([name, v]) => ({ name, ...v }))].find((x: any) => x.name === p.name)?.description ?? "" }));
  const status = Object.keys(o.op.responses)[0];
  const example = () => {
    const ct = Object.values<any>(o.op.responses)[0].content ?? {}; const ex = (ct["application/json"] ?? Object.values<any>(ct)[0])?.example;
    return o.op["x-stream"] && !Array.isArray(ex) ? JSON.stringify(ex) : o.op["x-stream"] ? ex.map((x: any) => JSON.stringify(x)).join("\n") : JSON.stringify(ex, null, 2);
  };
  return (
    <article id={o.op.operationId} class="ref-op grid scroll-mt-24 gap-4 border-t pt-8 xl:grid-cols-2" data-testid="api-op">
      <div class="min-w-0 space-y-4 text-sm">
        <h3 class="font-display text-xl font-semibold">{o.op.summary}</h3>
        <div class="flex flex-wrap items-center gap-2">
          <span class={`rounded-full px-2 py-0.5 font-mono text-[11px] font-semibold ${METHOD[o.method] ?? "bg-muted"}`}>{o.method}</span>
          <code class="text-xs">{o.path}</code>
          <Badge variant="outline">{o.op["x-scope"] ? `scope: ${o.op["x-scope"]}` : o.op.security.length ? "any credential" : "no credential"}</Badge>
        </div>
        <Show when={o.op.description}><p class="leading-relaxed">{o.op.description}</p></Show>
        <Show when={params().length}>
          <div><h4 class="mb-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Parameters</h4>
            <dl class="divide-y border-y">
              <For each={params()}>{(p) => (
                <div class="py-2.5">
                  <dt class="flex flex-wrap items-baseline gap-2"><code class="font-semibold">{p.name}</code><span class="text-xs text-muted-foreground">{p.type ?? "string"} · {p.in}</span>
                    <Show when={p.required}><span class="text-xs font-semibold text-bad">required</span></Show></dt>
                  <dd class="mt-0.5 text-muted-foreground">{p.description}</dd>
                </div>)}</For>
            </dl></div>
        </Show>
        <Show when={o.method === "POST" && o.op.security.length}><p class="text-xs text-muted-foreground">Accepts an <Link to={`${P.docs}#idempotency` as any} class="text-primary hover:underline">Idempotency-Key</Link> header; the client libraries send one for you.</p></Show>
        <p class="text-xs text-muted-foreground">MCP tool <code>{snake(o.op.operationId)}</code> · in the libraries <code>{o.op.operationId}</code></p>
      </div>
      <div class="min-w-0 space-y-3 xl:sticky xl:top-20 xl:self-start">
        <CodeTabs tone="dark" title={`${o.method} ${o.path}`} tabs={snippets(BASE(), o.path, o.method, o.op)} />
        <Code tone="dark" lang="json" title={`Response ${status}`} code={example()} />
        <TryIt {...o} />
      </div>
    </article>
  );
}

/** Runs one operation against the live API with the console token, and shows the answer. */
function TryIt(o: RefOp) {
  const ps = opParams(o.op);
  const [open, setOpen] = createSignal(false);
  const [vals, setVals] = createSignal<Record<string, string>>(Object.fromEntries(ps.map((p) => [p.name, p.example === undefined ? "" : typeof p.example === "object" ? JSON.stringify(p.example) : String(p.example)])));
  const [sure, setSure] = createSignal(false);
  const [busy, setBusy] = createSignal(false);
  const [res, setRes] = createSignal<{ status: number; ms: number; body: string; limit: string | null } | null>(null);
  const writes = o.method !== "GET";
  const run = async (e: Event) => {
    e.preventDefault();
    setBusy(true);
    const v = vals();
    const path = o.path.replace(/\{(\w+)\}/g, (_, n) => encodeURIComponent(v[n] ?? ""));
    const url = new URL(`${BASE()}${path}`);
    for (const p of ps.filter((x) => x.in === "query" && v[x.name])) url.searchParams.set(p.name, v[p.name]);
    const body: Record<string, unknown> = {};
    for (const p of ps.filter((x) => x.in === "body" && v[x.name] !== "")) {
      const raw = v[p.name];
      body[p.name] = p.type === "number" || p.type === "integer" ? Number(raw) : p.type === "object" || p.type === "array" ? (() => { try { return JSON.parse(raw); } catch { return raw; } })() : raw;
    }
    const headers: Record<string, string> = {};
    if (consoleToken()) headers.authorization = `Bearer ${consoleToken()}`;
    if (o.method === "POST" || o.method === "PATCH") headers["content-type"] = "application/json";
    if (o.method === "POST") headers["idempotency-key"] = crypto.randomUUID();
    const t0 = performance.now();
    try {
      const r = await fetch(url, { method: o.method, headers, body: o.method === "POST" || o.method === "PATCH" ? JSON.stringify(body) : undefined, credentials: "omit" });
      const text = await r.text();
      let pretty = text;
      try { pretty = o.op["x-stream"] ? text.split("\n").slice(0, 20).join("\n") : JSON.stringify(JSON.parse(text), null, 2); } catch { /* not JSON */ }
      setRes({ status: r.status, ms: Math.round(performance.now() - t0), body: pretty.slice(0, 20_000), limit: r.headers.get("ratelimit") });
    } catch (err) { setRes({ status: 0, ms: 0, body: String(err), limit: null }); }
    setBusy(false);
  };
  return (
    <div class="rounded-xl border border-white/10 bg-night p-3 text-white" data-testid="try-it">
      <button type="button" class="flex w-full items-center gap-2 text-left text-xs font-semibold" aria-expanded={open() ? "true" : "false"} onClick={() => setOpen(!open())}>
        <Play class="h-3.5 w-3.5" aria-hidden="true" />Try it live<span class="ml-auto font-normal text-white/60">{open() ? "Hide" : o.op.security.length && !consoleToken() ? "Paste a key above first" : "Open"}</span></button>
      <Show when={open()}>
        <form class="mt-3 space-y-2" onSubmit={run}>
          <For each={ps}>{(p) => (
            <label class="grid grid-cols-[8rem_1fr] items-center gap-2 text-xs"><span class="truncate font-mono text-white/80">{p.name}{p.required ? " *" : ""}</span>
              <input class="rounded-lg border border-white/15 bg-white/5 px-2 py-1 font-mono text-xs text-white placeholder:text-white/40" value={vals()[p.name] ?? ""} placeholder={p.type ?? "string"}
                required={Boolean(p.required)} onInput={(e) => setVals({ ...vals(), [p.name]: e.currentTarget.value })} /></label>)}</For>
          <Show when={writes}><label class="flex items-center gap-2 text-xs text-white/80"><input type="checkbox" checked={sure()} onChange={(e) => setSure(e.currentTarget.checked)} />This changes real data on the account the key belongs to.</label></Show>
          <button type="submit" disabled={busy() || (writes && !sure())} class="rounded-full bg-white px-4 py-1.5 text-xs font-semibold text-night disabled:opacity-50">{busy() ? "Sending…" : `Send ${o.method}`}</button>
        </form>
        <Show when={res()}>{(r) => (
          <div class="mt-3 space-y-1" role="status">
            <div class="text-xs text-white/70"><span class={r().status >= 200 && r().status < 300 ? "font-semibold text-ok" : "font-semibold text-bad"}>{r().status || "network error"}</span> · {r().ms} ms{r().limit ? ` · RateLimit ${r().limit}` : ""}</div>
            <Code tone="dark" lang="json" title="Live response" code={r().body} />
          </div>)}</Show>
      </Show>
    </div>
  );
}

// --------------------------------------------------------------------------------------------------------- examples
export function Examples() {
  return (
    <PlatformPage testid="examples" title="Examples" crumbs={[{ to: P.docs, label: "Documentation" }, { to: P.examples, label: "Examples" }]}
      subtitle="The recipes most apps need, end to end. Copy them, then change the names.">
      <Contents items={[["sync", "Sync check-ins"], ["connect", "Connect a member"], ["check-in", "Check in"], ["location", "Send location"], ["export", "Export everything"], ["verify", "Verify a webhook"], ["search", "Search and filter"], ["proposals", "Propose corrections"], ["mirror", "Mirror the site"]]} />
      <div class="space-y-8 text-[15px] leading-relaxed">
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

        <DocSection id="search" title="Search and filter a whole history" lead="Every filter combines: words in the note or the place's name, city, category, country, a date range, a distance from a point, where it came from and who was there. The …All methods follow pages for you.">
          <CodeTabs tabs={[
            { id: "node", label: "Node.js", lang: "javascript", code: `import { InternetAdventurer } from "./internetadventurer.mjs";

const ia = new InternetAdventurer({ token: process.env.IA_TOKEN });

// a year-in-review: every check-in within 2 km of the old office, by month
const byMonth = new Map();
for await (const k of ia.listCheckinsAll({ near: "38.7223,-9.1393", radius_km: 2, from: "2025-01-01", to: "2025-12-31" })) {
  const m = k.at_iso.slice(0, 7);
  byMonth.set(m, (byMonth.get(m) ?? 0) + 1);
}
console.table([...byMonth].sort());

// and the days in each country that year
const { years } = await ia.getCountryDays();
console.log(years.find((y) => y.year === 2025)?.countries.map((c) => \`\${c.country}: \${c.days} days\`));` },
            { id: "python", label: "Python", lang: "python", code: `import os
from collections import Counter
from internetadventurer import Client

with Client(os.environ["IA_TOKEN"]) as ia:
    # who you ate with most, from check-ins in restaurants since 2020
    friends = Counter()
    for k in ia.list_checkins_all(category="Restaurant", from_="2020-01-01"):
        friends.update(k["with"])
    print(friends.most_common(5))

    # check-ins you made here that mention "sunset", newest first
    for k in ia.list_checkins_all(q="sunset", source="internetadventurer"):
        print(k["at_iso"], k["place"]["name"], k["note"])` },
            { id: "curl", label: "curl", lang: "bash", code: `curl -G "${BASE()}/checkins" -H "Authorization: Bearer $IA_TOKEN" \\
  --data-urlencode "q=sunset" --data-urlencode "city=Lisboa" \\
  --data-urlencode "from=2025-06-01" --data-urlencode "to=2025-08-31" \\
  --data-urlencode "near=38.7166,-9.1313" --data-urlencode "radius_km=1"` },
          ]} />
          <p class="text-sm text-muted-foreground"><code>near</code> needs exact precision. Dates are whole days in UTC; <code>to</code> includes its day.</p>
        </DocSection>

        <DocSection id="proposals" title="Propose corrections the member accepts" lead="Your app can't change a member's places or Foursquare check-ins directly. It proposes; the member accepts or declines in Account › Suggestions; your app hears proposal.decided either way. Accepted changes are already applied when the webhook arrives.">
          <CodeTabs tabs={[
            { id: "typescript", label: "TypeScript", lang: "typescript", code: `import { InternetAdventurer, ApiError } from "./internetadventurer.js";

const ia = new InternetAdventurer({ token: process.env.IA_TOKEN });

// a clean-up pass: places whose name your directory knows better
for await (const place of ia.listPlacesAll({ cc: "PT" })) {
  const better = await directory.lookup(place);            // your own data source
  if (!better || better.name === place.name) continue;
  try {
    const { proposal } = await ia.proposePlaceChange(place.id!, {
      changes: { name: better.name, address: better.address, url: better.website },
      note: \`\${better.source} lists it as \${better.name}.\`,
    });
    await db.save({ proposalId: proposal?.id, placeId: place.id });
  } catch (e) {
    if (e instanceof ApiError && e.status === 409) break;   // 100 already waiting: let the member catch up
    throw e;
  }
}

// a check-in logged late: suggest the time the watch saw
await ia.proposeCheckinChange(checkinId, { changes: { at: "2026-11-18T12:40:00Z" }, note: "Your watch says you arrived at 12:40." });` },
            { id: "python", label: "Python", lang: "python", code: `# your webhook handler, after verifying the signature
def on_event(event: dict) -> None:
    if event["type"] != "proposal.decided":
        return
    d = event["data"]          # proposal_id, kind, target_id, state
    if d["state"] == "accepted":
        mark_fixed(d["proposal_id"])
    else:
        never_suggest_again(d["target_id"])

# or poll: what's still waiting, and what came back
with Client(os.environ["IA_TOKEN"]) as ia:
    waiting = ia.list_proposals(state="pending")["proposals"]
    answered = [p for p in ia.list_proposals()["proposals"] if p["state"] != "pending"]` },
          ]} />
        </DocSection>

        <DocSection id="mirror" title="Mirror the site in your own app" lead="A companion app that does what the site does: plan with lists, tidy trips, keep a privacy zone around home, edit a check-in made here. Ask for exactly the scopes you use.">
          <CodeTabs tabs={[
            { id: "node", label: "Node.js", lang: "javascript", code: `// scopes: checkins checkin places lists lists.write trips trips.write privacy
const ia = new InternetAdventurer({ token: accessToken });

// 1. a list for the next trip, from places you've loved before
const { list } = await ia.createList({ name: "Lisbon, round two", description: "Back in May" });
for await (const p of ia.listPlacesAll({ cc: "PT", q: "pastelaria" })) {
  if ((p.visits ?? 0) >= 3) await ia.addListPlace(list.id, { place_id: p.id, note: "Regular spot" });
}

// 2. name the trip the way you remember it
const { trips } = await ia.listTrips();
const last = trips.find((t) => t.countries?.includes("PT"));
if (last) await ia.renameTrip(last.id, { name: "Lisbon with Ana" });

// 3. a privacy zone around the new flat: nothing inside it is ever shown or sent
await ia.addPrivacyZone({ name: "Home", lat: 38.7139, lng: -9.1334, radius_m: 400 });

// 4. fix a check-in made from your app
await ia.updateCheckin(checkinId, { note: "Sunset with Ana", utc_offset_minutes: 60 });` },
            { id: "ruby", label: "Ruby", lang: "ruby", code: `ia = InternetAdventurer::Client.new(access_token)

list = ia.create_list(name: "Lisbon, round two")["list"]
ia.list_places_all(cc: "PT", q: "pastelaria") do |p|
  ia.add_list_place(list["id"], place_id: p["id"], note: "Regular spot") if p["visits"].to_i >= 3
end

trip = ia.list_trips["trips"].find { |t| t["countries"]&.include?("PT") }
ia.rename_trip(trip["id"], name: "Lisbon with Ana") if trip

ia.add_privacy_zone(name: "Home", lat: 38.7139, lng: -9.1334, radius_m: 400)` },
            { id: "php", label: "PHP", lang: "php", code: `<?php
$ia = new InternetAdventurer\\Client($accessToken);

$list = $ia->createList(['name' => 'Lisbon, round two'])['list'];
foreach ($ia->listPlacesAll(['cc' => 'PT', 'q' => 'pastelaria']) as $p) {
    if (($p['visits'] ?? 0) >= 3) $ia->addListPlace($list['id'], ['place_id' => $p['id'], 'note' => 'Regular spot']);
}
$ia->addPrivacyZone(['name' => 'Home', 'lat' => 38.7139, 'lng' => -9.1334, 'radius_m' => 400]);` },
          ]} />
          <p class="text-sm text-muted-foreground">Lists and check-ins from Foursquare are its records and answer 409 to edits; propose a change instead. Lists made here have ids starting <code>ia_l_</code>.</p>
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
      <div class="space-y-8 text-[15px] leading-relaxed">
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
