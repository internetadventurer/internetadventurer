/**
 * /platform/developers/dashboard: a developer's apps. For each one: its lifecycle (development → review → approved,
 * or rejected or suspended, with the reviewer's note), OAuth settings (client id, secret, redirect addresses), personal
 * keys, usage (requests by day, endpoint and status, the error rate, the last 100 requests), and webhooks with a test
 * button, the delivery log and redelivery. Server: features/extapi.ts (apps, keys, usage) and webhooks.ts.
 */
import { useQuery, useQueryClient } from "@tanstack/solid-query";
import { createMemo, createSignal, For, Show } from "solid-js";
import { Link } from "@tanstack/solid-router";
import { BadgeCheck } from "@lucide/solid";
import { del, errText, get, post, put } from "~/lib/api";
import { useSession } from "~/lib/session";
import { date } from "~/lib/utils";
import { Card, CardContent, CardHeader } from "~/components/ui/card";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Badge } from "~/components/ui/badge";
import { PageHeader, Stat } from "~/components/Stat";
import { Sure } from "~/features/social/people";

const STATE: Record<string, { label: string; tone: string; what: string }> = {
  development: { label: "In development", tone: "bg-muted text-foreground", what: "Only you can connect it over OAuth. Personal keys work. Request review when it's ready for other members." },
  review: { label: "Waiting for review", tone: "bg-warn/15 text-warn", what: "We'll look at it soon. You can keep using it yourself meanwhile, or withdraw the request to change things." },
  approved: { label: "Approved", tone: "bg-good/15 text-good", what: "Any member can connect it. You can list it in the gallery." },
  rejected: { label: "Changes needed", tone: "bg-bad/15 text-bad", what: "Fix what the note says, then request review again." },
  suspended: { label: "Suspended", tone: "bg-bad/15 text-bad", what: "It can't be used until we restore it. Write to us if you think this is a mistake." },
};
const area = "w-full rounded-lg border bg-background px-3 py-2 text-sm";
const label = "mb-1 block text-xs font-medium";

export default function DevDashboard() {
  const ses = useSession();
  return (
    <div class="mx-auto max-w-5xl space-y-6" data-testid="dev-dashboard">
      <PageHeader eyebrow="Platform" title="Developer dashboard" subtitle="Your apps, their credentials, usage and webhooks."
        crumbs={<Link to="/platform/developers" class="hover:underline">Developers</Link>}
        actions={<Link to="/platform/developers" class="rounded-full border bg-card px-4 py-2 text-sm font-semibold">Docs</Link>} />
      <Show when={ses.data?.user} fallback={<Card><CardContent class="pt-5 text-sm">Sign in to make and manage apps. Reading open data needs no account. <Link to="/authentication/login" class="text-primary hover:underline">Sign in</Link></CardContent></Card>}>
        <Apps />
      </Show>
    </div>
  );
}

function Apps() {
  const qc = useQueryClient();
  const q = useQuery(() => ({ queryKey: ["developer-apps"], queryFn: () => get<any>("/api/v1/developer/apps") }));
  const [pick, setPick] = createSignal<string | null>(null);
  const [secret, setSecret] = createSignal<{ what: string; value: string } | null>(null);
  const [msg, setMsg] = createSignal(""), [err, setErr] = createSignal("");
  const app = createMemo(() => { const all = q.data?.apps ?? []; return all.find((a: any) => a.id === pick()) ?? all[0]; });
  const run = async (f: () => Promise<any>, ok: string) => {
    setErr(""); setMsg("");
    try {
      const r = await f();
      if (r?.apps) qc.setQueryData(["developer-apps"], (x: any) => ({ ...x, apps: r.apps }));
      if (r?.key) setSecret({ what: "Your new key", value: r.key });
      if (r?.client_secret) setSecret({ what: "Your client secret", value: r.client_secret });
      if (r?.id && r?.apps) setPick(r.id);
      setMsg(ok); return r;
    } catch (e) { setErr(errText(e, { ref: false })); return null; }
  };
  return (
    <div class="space-y-6" data-testid="developer-apps">
      <Show when={q.error}><p role="alert" class="text-sm text-bad">{errText(q.error)}</p></Show>
      <Show when={secret()}>{(s) => <Reveal what={s().what} value={s().value} onDone={() => setSecret(null)} />}</Show>
      <Show when={msg()}><p role="status" class="text-sm text-muted-foreground">{msg()}</p></Show>
      <Show when={err()}><p role="alert" class="text-sm text-bad">{err()}</p></Show>
      <Show when={(q.data?.apps ?? []).length > 1}>
        <nav aria-label="Your apps" class="flex flex-wrap gap-2">
          <For each={q.data.apps}>{(a: any) => (
            <button type="button" aria-current={app()?.id === a.id ? "page" : undefined} onClick={() => setPick(a.id)}
              class={`rounded-full px-3 py-1.5 text-sm ring-1 ring-border ${app()?.id === a.id ? "bg-foreground text-background" : "hover:bg-muted"}`}>{a.name}</button>)}</For>
        </nav>
      </Show>
      <Show when={app()} keyed>{(a: any) => <AppPanel app={a} data={q.data} run={run} />}</Show>
      <NewApp onMake={(b) => run(() => post("/api/v1/developer/apps", b), "App made. You have the Developer badge; add a redirect address or a key next.")} />
    </div>
  );
}

function Reveal(props: { what: string; value: string; onDone: () => void }) {
  const [copied, setCopied] = createSignal("");
  return (
    <div class="rounded-xl border bg-muted/50 p-3 text-sm" data-testid="secret-made">
      <p class="mb-1 font-medium">{props.what}. Copy it now: it won't be shown again.</p>
      <div class="flex flex-wrap items-center gap-2"><code class="min-w-0 flex-1 break-all text-xs" data-testid="secret-value">{props.value}</code>
        <Button size="sm" variant="outline" onClick={async () => { try { await navigator.clipboard.writeText(props.value); setCopied("Copied."); } catch { setCopied("Select it and copy."); } }}>Copy</Button>
        <Button size="sm" variant="ghost" onClick={props.onDone}>Done</Button></div>
      <Show when={copied()}><p role="status" class="mt-1 text-xs text-muted-foreground">{copied()}</p></Show>
    </div>
  );
}

function AppPanel(props: { app: any; data: any; run: (f: () => Promise<any>, ok: string) => Promise<any> }) {
  const a = () => props.app;
  const st = () => STATE[a().state] ?? STATE.development;
  return (
    <div class="space-y-6">
      <Card data-testid="developer-app">
        <CardHeader title={<span class="inline-flex items-center gap-2">{a().name}<Show when={a().verified}><BadgeCheck class="h-4 w-4 text-primary" aria-label="Verified" /></Show></span>}
          subtitle={a().tagline ?? a().description ?? `Made ${date(a().created_at, 10)}`}
          action={<span class={`rounded-full px-2.5 py-1 text-xs font-semibold ${st().tone}`} data-testid="app-state">{st().label}</span>} />
        <CardContent class="space-y-4 text-sm">
          <p class="text-muted-foreground">{st().what}</p>
          <Show when={a().review_note}><p class="rounded-lg border-l-4 border-warn bg-warn/5 p-3" data-testid="review-note"><b>From the reviewer:</b> {a().review_note}</p></Show>
          <div class="grid gap-3 sm:grid-cols-4">
            <Stat label="Members connected" value={a().members} />
            <Stat label="Hourly limit" value={a().limit.toLocaleString()} hint="per key or token" />
            <Stat label="Keys" value={a().keys.length} />
            <Stat label="Gallery" value={a().gallery ? "Listed" : "Not listed"} />
          </div>
          <div class="flex flex-wrap gap-2">
            <Show when={["development", "rejected"].includes(a().state)}>
              <Button size="sm" data-testid="request-review" onClick={() => props.run(() => post(`/api/v1/developer/apps/${a().id}/review`), "Review requested.")}>Request review</Button></Show>
            <Show when={a().state === "review"}>
              <Button size="sm" variant="outline" onClick={() => props.run(() => del(`/api/v1/developer/apps/${a().id}/review`), "Request withdrawn.")}>Withdraw request</Button></Show>
            <Show when={a().state === "approved"}>
              <Button size="sm" variant="outline" onClick={() => props.run(() => put(`/api/v1/developer/apps/${a().id}`, { gallery: !a().gallery }), a().gallery ? "Taken out of the gallery." : "Listed in the gallery.")}>
                {a().gallery ? "Remove from gallery" : "List in gallery"}</Button></Show>
          </div>
        </CardContent>
      </Card>

      <div class="grid gap-6 lg:grid-cols-2">
        <Card><CardHeader title="OAuth" subtitle="For connecting other members (and yourself) on the consent screen." />
          <CardContent class="space-y-3 text-sm">
            <div><span class={label}>Client id</span><code class="break-all text-xs" data-testid="client-id">{a().client_id}</code></div>
            <div class="flex flex-wrap items-center gap-2"><span class="text-xs font-medium">Client secret</span>
              <span class="text-xs text-muted-foreground">{a().has_secret ? "set (server apps send it to the token endpoint)" : "none: a public client using PKCE alone"}</span>
              <Sure label={a().has_secret ? "Rotate secret" : "Make a secret"} sure={a().has_secret ? "The old one stops working now. Rotate?" : "Make a secret?"}
                onDo={() => props.run(() => post(`/api/v1/developer/apps/${a().id}/secret`), "New secret made.")} /></div>
            <p class="text-xs text-muted-foreground">Endpoints: <code>/oauth/authorize</code>, <code>/api/oauth/token</code>, <code>/api/oauth/revoke</code>. <Link to="/platform/developers" hash="oauth" class="text-primary hover:underline">How OAuth works here</Link></p>
          </CardContent></Card>
        <Settings app={a()} run={props.run} />
      </div>

      <Keys app={a()} data={props.data} run={props.run} />
      <Usage app={a()} />
      <Webhooks app={a()} />
      <Card><CardHeader title="Delete this app" subtitle="Its keys, tokens and webhooks stop working, and members are disconnected." />
        <CardContent><Sure label="Delete app" sure={`Delete ${a().name} for good?`} onDo={() => props.run(() => del(`/api/v1/developer/apps/${a().id}`), `${a().name} is deleted.`)} /></CardContent></Card>
    </div>
  );
}

function Settings(props: { app: any; run: (f: () => Promise<any>, ok: string) => Promise<any> }) {
  const a = props.app;
  const [f, setF] = createSignal({ name: a.name ?? "", description: a.description ?? "", website: a.website ?? "", tagline: a.tagline ?? "",
    category: a.category ?? "", logo_url: a.logo_url ?? "", redirect_uris: (a.redirect_uris ?? []).join("\n") });
  const set = (k: string) => (e: { currentTarget: { value: string } }) => setF((x) => ({ ...x, [k]: e.currentTarget.value }));
  return (
    <Card><CardHeader title="Details" subtitle="What members see on the consent screen and in the gallery." />
      <CardContent>
        <form class="space-y-3 text-sm" data-testid="app-settings" onSubmit={(e) => { e.preventDefault();
          props.run(() => put(`/api/v1/developer/apps/${a.id}`, { ...f(), redirect_uris: f().redirect_uris.split(/\s+/).filter(Boolean) }), "Saved."); }}>
          <div class="grid gap-3 sm:grid-cols-2">
            <div><label for="s-name" class={label}>Name</label><Input id="s-name" value={f().name} maxlength={60} onInput={set("name")} /></div>
            <div><label for="s-web" class={label}>Website</label><Input id="s-web" type="url" value={f().website} placeholder="https://" onInput={set("website")} /></div>
            <div><label for="s-tag" class={label}>Tagline</label><Input id="s-tag" value={f().tagline} maxlength={140} onInput={set("tagline")} /></div>
            <div><label for="s-cat" class={label}>Category</label><Input id="s-cat" value={f().category} maxlength={40} placeholder="Personal sites" onInput={set("category")} /></div>
          </div>
          <div><label for="s-desc" class={label}>What it does with members' data</label>
            <textarea id="s-desc" class={area} rows={3} maxlength={600} value={f().description} onInput={set("description")} /></div>
          <div><label for="s-logo" class={label}>Logo (https address of a square image)</label><Input id="s-logo" type="url" value={f().logo_url} onInput={set("logo_url")} /></div>
          <div><label for="s-redir" class={label}>Redirect addresses, one a line (https, or http://localhost while building)</label>
            <textarea id="s-redir" class={`${area} font-mono text-xs`} rows={3} value={f().redirect_uris} onInput={set("redirect_uris")} /></div>
          <Button type="submit" size="sm" data-testid="app-save">Save</Button>
        </form>
      </CardContent></Card>
  );
}

function Keys(props: { app: any; data: any; run: (f: () => Promise<any>, ok: string) => Promise<any> }) {
  const [open, setOpen] = createSignal(false);
  const [name, setName] = createSignal(""), [scopes, setScopes] = createSignal<string[]>(["places"]), [precision, setPrecision] = createSignal("exact");
  return (
    <Card><CardHeader title="Personal keys" subtitle="For your own data: scripts, your site's build, an assistant. They read only your account." />
      <CardContent class="space-y-3 text-sm">
        <Show when={props.app.keys.length} fallback={<p class="text-muted-foreground">No keys yet.</p>}>
          <ul class="divide-y">
            <For each={props.app.keys}>{(k: any) => (
              <li class="flex flex-wrap items-center gap-2 py-2">
                <span class="min-w-0 flex-1"><b>{k.name}</b> <code class="text-xs text-muted-foreground">…{k.hint}</code>
                  <span class="block text-xs text-muted-foreground">{k.scopes.join(", ")} · {k.precision === "city" ? "cities only" : "exact places"}
                    {k.last_used_at ? ` · last used ${date(k.last_used_at, 10)}` : " · never used"} · {k.used_this_hour} of {props.app.limit} this hour</span></span>
                <Sure label="Revoke" sure="Revoke it?" onDo={() => props.run(() => del(`/api/v1/developer/keys/${k.id}`), `${k.name} no longer works.`)} />
              </li>)}</For>
          </ul>
        </Show>
        <Show when={open()} fallback={<Button size="sm" variant="outline" onClick={() => setOpen(true)} data-testid="key-new">New key</Button>}>
          <form class="space-y-3 rounded-xl border p-3" onSubmit={async (e) => { e.preventDefault();
            if (await props.run(() => post(`/api/v1/developer/apps/${props.app.id}/keys`, { name: name(), scopes: scopes(), precision: precision() }), "Key made.")) { setOpen(false); setName(""); } }}>
            <div><label for="k-name" class={label}>Key name</label><Input id="k-name" value={name()} maxlength={60} autocomplete="off" placeholder="Production" onInput={(e) => setName(e.currentTarget.value)} /></div>
            <fieldset><legend class="mb-1 text-xs font-medium">It may</legend>
              <For each={props.data.scopes as string[]}>{(s) => (
                <label class="flex items-start gap-2 py-0.5"><input type="checkbox" class="mt-1" checked={scopes().includes(s)}
                  onChange={(e) => setScopes((x) => (e.currentTarget.checked ? [...x, s] : x.filter((y) => y !== s)))} />
                  <span><code class="text-xs">{s}</code> <span class="text-muted-foreground">{props.data.scope_help[s]}</span></span></label>)}</For>
            </fieldset>
            <label class="flex flex-wrap items-center gap-2"><span class="text-xs font-medium">How precisely</span>
              <select class="rounded-lg border bg-background px-2 py-1.5" value={precision()} onChange={(e) => setPrecision(e.currentTarget.value)}>
                <option value="exact">Exact places (with coordinates)</option><option value="city">Cities only (no coordinates or addresses)</option></select></label>
            <div class="flex gap-2"><Button type="submit" size="sm" disabled={!scopes().length} data-testid="key-create">Make key</Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button></div>
          </form>
        </Show>
      </CardContent></Card>
  );
}

/** Requests a day as one bar series, with the numbers in a table beside it for anyone who can't read the bars. */
export function UsageView(props: { u: any; log?: boolean }) {
  const max = () => Math.max(1, ...props.u.by_day.map((d: any) => d.requests));
  const opMax = () => Math.max(1, ...props.u.by_op.map((o: any) => o.requests));
  return (
    <div class="space-y-4 text-sm">
      <div class="grid gap-3 sm:grid-cols-4">
        <Stat label="Requests" value={props.u.total.toLocaleString()} hint={`last ${props.u.days} days`} />
        <Stat label="Errors" value={props.u.errors.toLocaleString()} hint={`${props.u.error_rate}% of requests`} />
        <Stat label="Endpoints used" value={props.u.by_op.length} />
        <Stat label="Rate limited" value={props.u.by_day.reduce((n: number, d: any) => n + (d.limited ?? 0), 0)} hint="429 answers" />
      </div>
      <Show when={props.u.by_day.length} fallback={<p class="text-muted-foreground">No requests yet.</p>}>
        <figure>
          <figcaption class="mb-2 text-xs font-medium text-muted-foreground">Requests a day</figcaption>
          <div class="flex h-32 items-end gap-0.5 border-b" role="img" aria-label="Requests a day; the table below has the numbers">
            <For each={props.u.by_day}>{(d: any) => (
              <div class="group relative flex h-full flex-1 items-end" title={`${d.day}: ${d.requests} requests, ${d.errors ?? 0} errors, ${d.avg_ms ?? 0} ms average`}>
                <div class="w-full rounded-t-[4px] bg-primary" style={{ height: `${Math.max(2, (100 * d.requests) / max())}%` }} />
              </div>)}</For>
          </div>
        </figure>
        <table class="w-full text-left text-xs"><caption class="sr-only">Requests by endpoint</caption>
          <thead><tr class="text-muted-foreground"><th scope="col" class="py-1">Endpoint</th><th scope="col" class="w-1/3"><span class="sr-only">Share</span></th>
            <th scope="col" class="text-right">Requests</th><th scope="col" class="text-right">Errors</th><th scope="col" class="text-right">Avg ms</th></tr></thead>
          <tbody><For each={props.u.by_op}>{(o: any) => (
            <tr class="border-t" data-testid="usage-op"><th scope="row" class="py-1.5 font-mono font-normal">{o.op}</th>
              <td><div class="h-1.5 rounded-full bg-primary" style={{ width: `${(100 * o.requests) / opMax()}%` }} /></td>
              <td class="text-right tabular-nums">{o.requests.toLocaleString()}</td><td class="text-right tabular-nums">{o.errors ?? 0}</td><td class="text-right tabular-nums">{o.avg_ms ?? "–"}</td></tr>)}</For></tbody>
        </table>
        <div class="flex flex-wrap gap-2 text-xs">
          <For each={props.u.by_status}>{(s: any) => <Badge variant="outline">{s.status} · {s.requests.toLocaleString()}</Badge>}</For>
        </div>
      </Show>
      <Show when={props.log !== false && props.u.recent.length}>
        <details><summary class="cursor-pointer text-xs font-medium">The last {props.u.recent.length} requests</summary>
          <div class="mt-2 max-h-80 overflow-auto">
            <table class="w-full text-left text-xs"><caption class="sr-only">Recent requests</caption>
              <thead><tr class="text-muted-foreground"><th scope="col">When</th><th scope="col">Request</th><th scope="col">Status</th><th scope="col" class="text-right">ms</th></tr></thead>
              <tbody><For each={props.u.recent}>{(r: any) => (
                <tr class="border-t" data-testid="usage-request"><td class="whitespace-nowrap py-1 pr-2">{new Date(r.at * 1000).toLocaleString()}</td>
                  <td class="font-mono">{r.method} {r.path}<Show when={r.error}><span class="block text-bad">{r.error}</span></Show></td>
                  <td class={r.status >= 400 ? "text-bad" : ""}>{r.status}</td><td class="text-right tabular-nums">{r.ms}</td></tr>)}</For></tbody>
            </table>
          </div></details>
      </Show>
    </div>
  );
}

function Usage(props: { app: any }) {
  const [days, setDays] = createSignal(30);
  const q = useQuery(() => ({ queryKey: ["app-usage", props.app.id, days()], queryFn: () => get<any>(`/api/v1/developer/apps/${props.app.id}/usage`, { days: days() }) }));
  return (
    <Card data-testid="app-usage"><CardHeader title="Usage" subtitle="Every request from this app's keys and tokens, by day, endpoint and status."
      action={<div class="flex gap-1" role="group" aria-label="Period"><For each={[7, 30, 90]}>{(d) => (
        <button type="button" aria-pressed={days() === d ? "true" : "false"} onClick={() => setDays(d)}
          class={`rounded-full px-2.5 py-1 text-xs ring-1 ring-border ${days() === d ? "bg-foreground text-background" : "hover:bg-muted"}`}>{d} days</button>)}</For></div>} />
      <CardContent>
        <Show when={q.data} fallback={<p class="text-sm text-muted-foreground">{q.error ? errText(q.error) : "Loading…"}</p>}>{(u) => <UsageView u={u()} />}</Show>
      </CardContent></Card>
  );
}

function Webhooks(props: { app: any }) {
  const qc = useQueryClient();
  const key = () => ["webhooks", props.app.id];
  const q = useQuery(() => ({ queryKey: key(), queryFn: () => get<any>(`/api/v1/developer/apps/${props.app.id}/webhooks`) }));
  const [url, setUrl] = createSignal(""), [events, setEvents] = createSignal<string[]>(["checkin.created"]);
  const [secret, setSecret] = createSignal(""), [err, setErr] = createSignal(""), [open, setOpen] = createSignal<string | null>(null);
  const run = async (f: () => Promise<any>) => {
    setErr("");
    try { const r = await f(); if (r?.webhooks) qc.setQueryData(key(), r); if (r?.secret) setSecret(r.secret); return r; }
    catch (e) { setErr(errText(e, { ref: false })); return null; }
  };
  return (
    <Card data-testid="app-webhooks"><CardHeader title="Webhooks" subtitle="Signed requests to your server when something changes. Send a test to see exactly what arrives." />
      <CardContent class="space-y-4 text-sm">
        <Show when={secret()}><Reveal what="The webhook's signing secret" value={secret()} onDone={() => setSecret("")} /></Show>
        <Show when={err()}><p role="alert" class="text-bad">{err()}</p></Show>
        <For each={q.data?.webhooks ?? []}>{(h: any) => (
          <div class="rounded-xl border p-3" data-testid="webhook">
            <div class="flex flex-wrap items-center gap-2">
              <code class="min-w-0 flex-1 break-all text-xs">{h.url}</code>
              <Badge variant="outline">{h.active ? "on" : "off"}</Badge>
              <Show when={h.last_status}><Badge variant="outline">last {h.last_status}</Badge></Show>
            </div>
            <p class="mt-1 text-xs text-muted-foreground">{h.events.join(", ")}{h.failures ? ` · ${h.failures} failures in a row` : ""}</p>
            <div class="mt-2 flex flex-wrap gap-2">
              <Button size="sm" data-testid="webhook-test" onClick={async () => { await run(() => post(`/api/v1/developer/webhooks/${h.id}/test`)); setOpen(h.id); qc.invalidateQueries({ queryKey: ["deliveries", h.id] }); qc.invalidateQueries({ queryKey: key() }); }}>Send test</Button>
              <Button size="sm" variant="outline" onClick={() => setOpen(open() === h.id ? null : h.id)}>{open() === h.id ? "Hide deliveries" : "Deliveries"}</Button>
              <Button size="sm" variant="outline" onClick={() => run(() => put(`/api/v1/developer/webhooks/${h.id}`, { url: h.url, events: h.events, active: !h.active }))}>{h.active ? "Pause" : "Resume"}</Button>
              <Sure label="Rotate secret" sure="The old secret stops working. Rotate?" onDo={() => run(() => post(`/api/v1/developer/webhooks/${h.id}/secret`))} />
              <Sure label="Delete" sure="Delete this webhook?" onDo={() => run(() => del(`/api/v1/developer/webhooks/${h.id}`))} />
            </div>
            <Show when={open() === h.id}><Deliveries id={h.id} onError={setErr} /></Show>
          </div>)}</For>
        <form class="space-y-2 rounded-xl border border-dashed p-3" onSubmit={async (e) => { e.preventDefault();
          if (await run(() => post(`/api/v1/developer/apps/${props.app.id}/webhooks`, { url: url(), events: events() }))) setUrl(""); }}>
          <div><label for="wh-url" class={label}>Endpoint (https)</label><Input id="wh-url" type="url" value={url()} placeholder="https://you.example/webhooks/internetadventurer" onInput={(e) => setUrl(e.currentTarget.value)} /></div>
          <fieldset><legend class="mb-1 text-xs font-medium">Events</legend>
            <For each={Object.entries<any>(q.data?.events ?? {})}>{([ev, d]) => (
              <label class="flex items-start gap-2 py-0.5"><input type="checkbox" class="mt-1" checked={events().includes(ev)}
                onChange={(e) => setEvents((x) => (e.currentTarget.checked ? [...x, ev] : x.filter((y) => y !== ev)))} />
                <span><code class="text-xs">{ev}</code> <span class="text-muted-foreground">{d.about} Needs {d.scope}.</span></span></label>)}</For>
          </fieldset>
          <Button type="submit" size="sm" disabled={!url() || !events().length} data-testid="webhook-create">Add webhook</Button>
        </form>
      </CardContent></Card>
  );
}

function Deliveries(props: { id: string; onError: (m: string) => void }) {
  const qc = useQueryClient();
  const q = useQuery(() => ({ queryKey: ["deliveries", props.id], queryFn: () => get<any>(`/api/v1/developer/webhooks/${props.id}/deliveries`) }));
  return (
    <div class="mt-3 space-y-2" data-testid="deliveries">
      <Show when={(q.data?.deliveries ?? []).length} fallback={<p class="text-xs text-muted-foreground">{q.isLoading ? "Loading…" : "Nothing sent yet."}</p>}>
        <For each={q.data.deliveries}>{(d: any) => (
          <details class="rounded-lg border p-2 text-xs" data-testid="delivery">
            <summary class="flex cursor-pointer flex-wrap items-center gap-2">
              <code>{d.event}</code>
              <span class={d.state === "delivered" ? "text-good" : d.state === "failed" ? "text-bad" : "text-warn"}>{d.state}</span>
              <span class="text-muted-foreground">{d.response_code ?? "no answer"} · {d.attempts} {d.attempts === 1 ? "try" : "tries"} · {new Date(d.created_at * 1000).toLocaleString()}</span>
              <span class="ml-auto"><Button size="sm" variant="outline" onClick={async (e) => { e.preventDefault();
                try { await post(`/api/v1/developer/deliveries/${d.id}/redeliver`); qc.invalidateQueries({ queryKey: ["deliveries", props.id] }); } catch (x) { props.onError(errText(x, { ref: false })); } }}>Redeliver</Button></span>
            </summary>
            <div class="mt-2 grid gap-2 md:grid-cols-2">
              <div><div class="mb-1 font-medium">Sent</div><pre class="overflow-x-auto rounded bg-muted p-2">{JSON.stringify(d.payload, null, 2)}</pre></div>
              <div><div class="mb-1 font-medium">Your server answered{d.ms ? ` in ${d.ms} ms` : ""}</div><pre class="overflow-x-auto whitespace-pre-wrap rounded bg-muted p-2">{d.response_body || "(empty)"}</pre>
                <Show when={d.state === "pending" && d.next_at}><p class="mt-1 text-muted-foreground">Next try {new Date(d.next_at * 1000).toLocaleString()}</p></Show></div>
            </div>
          </details>)}</For>
      </Show>
    </div>
  );
}

function NewApp(props: { onMake: (b: any) => Promise<any> }) {
  const [name, setName] = createSignal(""), [site, setSite] = createSignal("");
  return (
    <Card><CardHeader title="New app" subtitle="A name for what you're building. Members with an app get the Developer badge." />
      <CardContent>
        <form class="grid gap-2 sm:grid-cols-[1fr_1fr_auto]" onSubmit={async (e) => { e.preventDefault(); if (await props.onMake({ name: name(), website: site() })) { setName(""); setSite(""); } }}>
          <div><label for="app-name" class={label}>Name</label><Input id="app-name" value={name()} maxlength={60} autocomplete="off" placeholder="My travel site" onInput={(e) => setName(e.currentTarget.value)} /></div>
          <div><label for="app-site" class={label}>Website (optional)</label><Input id="app-site" type="url" value={site()} autocomplete="off" placeholder="https://example.com" onInput={(e) => setSite(e.currentTarget.value)} /></div>
          <Button type="submit" class="self-end" disabled={!name().trim()} data-testid="app-create">Make app</Button>
        </form>
      </CardContent></Card>
  );
}
