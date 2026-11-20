import { useMutation, useQuery, useQueryClient } from "@tanstack/solid-query";
import { createEffect, createSignal, For, lazy, onSettled, Show } from "solid-js";
import { Link, useParams } from "@tanstack/solid-router";
import { Activity, AlertTriangle, ArrowRight, Check, CheckCheck, ChevronDown, ExternalLink, Globe, Mail, MailWarning, Rocket, Search, ShieldCheck, Users, X } from "@lucide/solid";
import { ListPublisher, member, SyncProgress } from "~/components/SyncPanel";
import { Drill, Fleet } from "~/components/Ops";
import { CleanupPanel } from "~/components/Cleanup";
import { errText, get, post, put } from "~/lib/api";
import { useSession } from "~/lib/session";
import { Card, CardContent, CardHeader } from "~/components/ui/card";
import { Button } from "~/components/ui/button";
import { Badge } from "~/components/ui/badge";
import { PageHeader } from "~/components/Stat";
import { date } from "~/lib/utils";
import { Toggle } from "./Account";
import { ADMIN_GROUPS, ADMIN_SECTIONS, adminPath, useAdminQueue } from "~/lib/admin-nav";
import { KpiPanel } from "~/features/admin/KpiPanel";
import { DevelopersPanel } from "~/features/admin/DevelopersPanel";
import { DocsPanel, GuideLink } from "~/features/admin/DocsPanel";
import { External } from "~/components/Links";
import { billingOf, PARTIES } from "~/lib/links";
import { SwitchesPanel } from "~/components/Switches";
import { SourcesPanel } from "~/components/SourcesPanel";
// Admin › Content and its code editor are their own chunk, loaded when the section opens
const ContentPanel = lazy(() => import("~/components/ContentPanel"));


type Filter = "pending" | "approved" | "rejected" | "all";

/** Administrator (first account): approve or deny beta access; each decision emails the person. */
export default function Admin() {
  const ses = useSession();
  const params = useParams({ strict: false });
  return (
    <Show when={ses.data?.user?.is_owner} fallback={<Card class="p-6">Only the administrator can see this page.</Card>}>
      <AdminPanel tab={(params() as any).tab ?? "overview"} />
    </Show>
  );
}

function AdminPanel(props: { tab: string }) {
  const qc = useQueryClient();
  const queue = useAdminQueue(() => true);
  let stack: HTMLDivElement | undefined;
  const section = () => ADMIN_SECTIONS.find((s) => s.id === props.tab) ?? ADMIN_SECTIONS[0];
  const q = useQuery(() => ({ queryKey: ["admin-users"], queryFn: () => get("/api/v1/admin/users"), refetchInterval: 60_000 }));
  const [filter, setFilter] = createSignal<Filter>("pending");
  const [term, setTerm] = createSignal("");
  const [denying, setDenying] = createSignal<string | null>(null);
  const [reason, setReason] = createSignal("");
  const [note, setNote] = createSignal<{ ok: boolean; text: string } | null>(null);
  const [open, setOpen] = createSignal<string | null>(null);
  const decide = useMutation(() => ({
    mutationFn: (a: { id: string; status: string; reason?: string }) => post(`/api/v1/admin/users/${a.id}/status`, { status: a.status, reason: a.reason }),
    onSuccess: (r: any) => {
      const who = r.user.name || `@${r.user.handle}`;
      setNote({ ok: r.email.sent, text: r.email.sent ? `${who} ${r.user.status === "approved" ? "approved" : "denied"} · email sent`
        : `${who} ${r.user.status === "approved" ? "approved" : "denied"} · email not sent (${r.email.skipped ?? r.email.error})` });
      setDenying(null); setReason("");
    },
    onError: (e: Error) => setNote({ ok: false, text: errText(e) }),
    onSettled: () => { qc.invalidateQueries({ queryKey: ["admin-users"] }); qc.invalidateQueries({ queryKey: ["admin-queue"] }); },
  }));
  const all = () => q.data?.users ?? [];
  const count = (s: Filter) => (s === "all" ? all().length : all().filter((u: any) => u.status === s).length);
  const users = () => all().filter((u: any) => (filter() === "all" || u.status === filter()) &&
    (!term() || `${u.name} ${u.handle} ${u.email ?? ""} ${u.home_city ?? ""}`.toLowerCase().includes(term().toLowerCase())));
  return (
    <>
      <PageHeader title={section().id === "overview" ? "Admin" : section().label} subtitle={section().what} />
      <div class="-mt-3 mb-4"><GuideLink section={section().id} /></div>
      {/* phones (no sidebar): the sections as a scrollable, grouped tab bar; on larger screens the sidebar holds them */}
      <nav class="-mt-2 mb-6 flex items-center gap-1.5 overflow-x-auto md:hidden" aria-label="Admin sections" data-testid="admin-tabs">
        <For each={ADMIN_GROUPS}>{(g, gi) => (<>
          <Show when={gi() > 0}><span class="mx-1 h-5 w-px shrink-0 bg-border" aria-hidden="true" /></Show>
          <For each={g.sections}>{(s) => (
            <Link to={adminPath(s.id) as any} aria-current={props.tab === s.id ? "page" : undefined}
              class={`whitespace-nowrap rounded-full px-3.5 py-1.5 text-sm ring-1 ring-border transition ${props.tab === s.id ? "bg-primary text-primary-foreground ring-primary" : "hover:bg-muted"}`}>
              {s.label}{queue.data?.[s.id] ? <span class="ml-1.5 rounded-full bg-warn px-1.5 text-[11px] text-primary-foreground">{queue.data[s.id]}</span> : null}</Link>)}</For>
        </>)}</For>
      </nav>
      <OnThisPage root={() => stack} tab={props.tab} />
      <div class="admin-stack" ref={stack} data-testid="admin-stack">
      <Show when={props.tab === "overview"}><Overview users={all()} decide={(id, status) => decide.mutate({ id, status })} busy={decide.isPending} mail={q.data?.mail} /></Show>
      <Show when={props.tab === "members" && q.data && !q.data.mail.configured}>
        <Card class="mb-4 border-warn/40 p-4 text-sm"><MailWarning class="mr-1.5 inline h-4 w-4 text-warn" />
          Email isn't configured, so decisions are saved but not emailed. Set <code>RESEND_API_KEY</code> in Vercel and verify the sending domain in Resend.</Card>
      </Show>
      <Show when={props.tab === "analytics"}><AnalyticsPanel /></Show>
      <Show when={props.tab === "kpis"}><KpiPanel /></Show>
      <Show when={props.tab === "docs"}><DocsPanel /></Show>
      <Show when={props.tab === "developers"}><DevelopersPanel /></Show>
      <Show when={props.tab === "operations"}>
        <VercelPanel />
        <Card class="mb-6"><CardHeader title="Sync fleet" subtitle="Every member's sync: queue, Foursquare rate limits, calls and real-time pushes. Click a member to drill down." />
          <CardContent><Fleet /></CardContent></Card>
        <div class="mb-6 grid gap-6 lg:grid-cols-[1fr_1.4fr]">
          <SearchEngines />
          <Research />
        </div>
        <CleanupPanel />
        <MapPanel />
        <OpsTokensPanel />
      </Show>
      <Show when={props.tab === "data"}><DataPanel /><OpenDataPanel /><PaidPlacesPanel /></Show>
      <Show when={props.tab === "sources"}><SwitchesPanel /><SourcesPanel /></Show>
      <Show when={props.tab === "costs"}><CostsPanel /><HostingPanel /><StoragePanel /></Show>
      <Show when={props.tab === "security"}><SecurityPanel /><SecurityCsp /></Show>
      <Show when={props.tab === "backups"}><ArchivePanel /><StorageLayoutPanel /></Show>
      <Show when={props.tab === "setup"}><SetupPanel /></Show>
      <Show when={props.tab === "settings"}><SettingsPanel /></Show>
      <Show when={props.tab === "content"}><ContentPanel /></Show>
      <Show when={note()}>{(n) => (
        <div role="status" class={`mb-4 rounded-xl px-4 py-2.5 text-sm ${n().ok ? "bg-ok/10 text-ok" : "bg-warn/10 text-warn"}`}>{n().text}</div>
      )}</Show>
      <Show when={props.tab === "members"}>
      <Card>
        <CardHeader title={<><ShieldCheck class="mr-1.5 inline h-4 w-4" />Explorers</>}
          subtitle={<Show when={q.data}><Mail class="mr-1 inline h-3.5 w-3.5" />Emails from {q.data.mail.from}</Show>} />
        <CardContent>
          <div class="mb-4 flex flex-wrap items-center gap-2">
            <For each={["pending", "approved", "rejected", "all"] as Filter[]}>{(f) => (
              <button onClick={() => setFilter(f)} aria-pressed={filter() === f ? "true" : "false"}
                class={`rounded-full px-3 py-1 text-sm capitalize ring-1 ring-border ${filter() === f ? "bg-primary text-primary-foreground ring-primary" : "hover:bg-muted"}`}>
                {f === "rejected" ? "denied" : f} <span class="opacity-70">{count(f)}</span></button>
            )}</For>
            <label class="relative ml-auto"><Search class="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
              <input type="search" placeholder="Search name, handle, email" value={term()} onInput={(e) => setTerm(e.currentTarget.value)}
                class="field w-64 pl-8 pr-3" /></label>
          </div>
          <div class="divide-y text-sm">
            <For each={users()} fallback={<p class="py-6 text-center text-muted-foreground">{filter() === "pending" ? "No one is waiting for access." : "Nobody here."}</p>}>{(x: any) => (
              <div class="py-3" data-testid={`admin-user-${x.handle}`}>
                <div class="flex flex-wrap items-center gap-3">
                  <Show when={x.photo} fallback={<div class="h-9 w-9 rounded-full bg-muted" />}><img src={x.photo} alt="" class="h-9 w-9 rounded-full" referrerpolicy="no-referrer" /></Show>
                  <div class="min-w-0 flex-1">
                    <div class="truncate font-medium">{x.name} <span class="text-muted-foreground">@{x.handle}</span>
                      <Show when={x.status === "approved" && x.public}><Link to={`/u/${x.handle}` as any} class="ml-2 text-xs font-normal text-primary hover:underline">public page</Link></Show>
                      <Show when={x.fsq_id}><External href={`https://foursquare.com/user/${x.fsq_id}`} class="ml-2 text-xs font-normal">Foursquare</External></Show></div>
                    <div class="text-xs text-muted-foreground">{[x.email ?? "no email on file", x.home_city, `joined ${date(x.created_at)}`, x.sync_state].filter(Boolean).join(" · ")}</div>
                    <Show when={x.status === "rejected" && x.status_reason}><div class="mt-0.5 text-xs text-bad">Denied: {x.status_reason}</div></Show>
                  </div>
                  <Badge variant={x.is_owner ? "ok" : x.status === "approved" ? "ok" : x.status === "pending" ? "warn" : "bad"}>
                    {x.is_owner ? "administrator" : x.status === "rejected" ? "denied" : x.status}</Badge>
                  <Show when={x.status === "approved"}>
                    <Button size="sm" variant="ghost" aria-expanded={open() === x.id ? "true" : "false"} onClick={() => setOpen(open() === x.id ? null : x.id)}>
                      Manage<ChevronDown class={`h-4 w-4 transition ${open() === x.id ? "rotate-180" : ""}`} /></Button>
                  </Show>
                  <Show when={!x.is_owner}>
                    <Show when={x.status !== "approved"}>
                      <Button size="sm" disabled={decide.isPending} onClick={() => decide.mutate({ id: x.id, status: "approved" })}><Check class="h-4 w-4" />Approve</Button></Show>
                    <Show when={x.status !== "rejected" && denying() !== x.id}>
                      <Button size="sm" variant="outline" onClick={() => { setDenying(x.id); setReason(""); }}><X class="h-4 w-4" />{x.status === "approved" ? "Revoke" : "Deny"}</Button></Show>
                  </Show>
                </div>
                <Show when={open() === x.id && x.status !== "approved"}>
                  <p class="mt-3 rounded-xl border bg-muted/30 p-4 text-sm text-muted-foreground lg:ml-12">Nothing is synced or stored for this
                    account until it's approved, so declining or deleting it leaves nothing behind.</p>
                </Show>
                <Show when={open() === x.id && x.status === "approved"}>
                  <div class="mt-3 grid gap-4 rounded-xl border bg-muted/30 p-4 lg:grid-cols-2 lg:pl-12">
                    <div><div class="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Sync</div>
                      <SyncProgress target={member(x.id)} /></div>
                    <div><div class="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Best-of lists</div>
                      <ListPublisher target={member(x.id)} writes={!!x.allow_writes} /></div>
                    <div class="lg:col-span-2"><div class="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Operations</div>
                      <Drill uid={x.id} /></div>
                  </div>
                </Show>
                <Show when={denying() === x.id}>
                  <form class="mt-3 flex flex-wrap gap-2 pl-12" onSubmit={(e) => { e.preventDefault(); decide.mutate({ id: x.id, status: "rejected", reason: reason() }); }}>
                    <input required autofocus maxlength={500} placeholder="Reason (included in the email)" value={reason()} onInput={(e) => setReason(e.currentTarget.value)}
                      aria-label="Reason for denying" class="field min-w-64 flex-1" />
                    <Button size="sm" type="submit" class="bg-bad text-primary-foreground" disabled={!reason().trim() || decide.isPending}>Deny & email</Button>
                    <Button size="sm" variant="outline" type="button" onClick={() => setDenying(null)}>Cancel</Button>
                  </form>
                </Show>
              </div>
            )}</For>
          </div>
        </CardContent>
      </Card>
      </Show>
      </div>
    </>
  );
}

/** Search engines: robots.txt and the robots meta tag. Off by default; people pages have their own switch. */
function SearchEngines() {
  const qc = useQueryClient();
  const q = useQuery(() => ({ queryKey: ["admin-settings"], queryFn: () => get("/api/v1/admin/settings") }));
  // the live robots.txt, fetched fresh so the effect of each switch shows right away
  const robots = useQuery(() => ({ queryKey: ["robots-txt"], queryFn: () => fetch(`/robots.txt?t=${Date.now()}`, { cache: "no-store" }).then((r) => r.text()) }));
  const save = useMutation(() => ({
    mutationFn: (b: { site?: boolean; people?: boolean }) => put("/api/v1/admin/settings/indexing", b),
    onMutate: (b) => qc.setQueryData(["admin-settings"], (d: any) => ({ ...d, indexing: { ...(d?.indexing ?? {}), ...b } })),   // flip at once
    onSuccess: (r: any) => qc.setQueryData(["admin-settings"], (d: any) => ({ ...d, indexing: r.indexing })),
    onSettled: () => { qc.invalidateQueries({ queryKey: ["indexing"] }); qc.invalidateQueries({ queryKey: ["robots-txt"] }); },
  }));
  const ix = () => q.data?.indexing ?? { site: false, people: false };
  return (
    <Card data-testid="admin-search"><CardHeader title="Search engines" subtitle="What robots.txt, the sitemap and each page's robots tag allow. Private share links, account and admin pages are never indexed. Page tags follow within a minute, robots.txt within 5 minutes and the sitemap within the hour (the CDN keeps them that long)." />
      <CardContent class="space-y-4 text-sm">
        <div class="flex items-start justify-between gap-4">
          <div><div class="font-medium">Allow search engines</div>
            <div class="text-xs text-muted-foreground">Off: robots.txt disallows everything and every page is noindex.</div></div>
          <Toggle label="Allow search engines" on={ix().site} disabled={save.isPending} onChange={(v) => save.mutate({ site: v })} />
        </div>
        <div class="flex items-start justify-between gap-4">
          <div><div class="font-medium">Index people pages</div>
            <div class="text-xs text-muted-foreground">Public profiles, community boards and comparisons, for everyone. Needs search engines on.</div></div>
          <Toggle label="Index people pages" on={ix().people} disabled={save.isPending || !ix().site} onChange={(v) => save.mutate({ people: v })} />
        </div>
        <div>
          <div class="mb-1 flex items-center justify-between text-xs text-muted-foreground"><span>Live robots.txt</span>
            <span class="flex gap-2"><Link to={"/administration/content" as any} hash="robots" class="text-primary hover:underline">Add rules</Link>
              <a href="/robots.txt" target="_blank" rel="noopener" class="text-primary hover:underline">Open</a>
              <a href="/sitemap.xml" target="_blank" rel="noopener" class="text-primary hover:underline">Sitemap</a></span></div>
          <pre data-testid="robots-preview" class="max-h-40 overflow-auto rounded-lg bg-muted p-2 text-[11px] leading-snug">{robots.data ?? "…"}</pre>
        </div>
      </CardContent>
    </Card>
  );
}

/** The weekly Firecrawl research run: budget, each job's last result, suggestions for the curated lists. */
function Research() {
  const qc = useQueryClient();
  const q = useQuery(() => ({ queryKey: ["admin-research"], queryFn: () => get("/api/v1/admin/research"), refetchInterval: 60_000 }));
  const run = useMutation(() => ({ mutationFn: () => post("/api/v1/admin/research/run"),
    onSettled: () => qc.invalidateQueries({ queryKey: ["admin-research"] }) }));
  const results = () => Object.entries(q.data?.results ?? {}) as [string, any][];
  return (
    <Card data-testid="admin-research"><CardHeader title="Weekly research"
      subtitle={<Show when={q.data}>{(d) => <>Firecrawl · {d().used} of {d().budget} credits this week ({d().week}){d().enabled ? "" : " · FIRECRAWL_API_KEY not set: health check only"}</>}</Show>} />
      <CardContent class="space-y-3 text-sm">
        <div class="flex flex-wrap items-center gap-3">
          <Button size="sm" disabled={run.isPending} onClick={() => run.mutate()}>{run.isPending ? "Researching…" : "Run now"}</Button>
          <Show when={q.data?.run}>{(r) => <span class="text-xs text-muted-foreground">
            Last run started {date(r().started, 16).replace("T", " ")} · {r().finished ? "finished" : `${r().queue.length} jobs left`}</span>}</Show>
        </div>
        <div class="divide-y">
          <For each={results()} fallback={<p class="py-3 text-muted-foreground">No research yet. It runs once a week from the scheduler.</p>}>{([k, r]) => (
            <details class="py-2">
              <summary class="flex cursor-pointer items-center gap-2">
                <Badge variant={r.ok ? "ok" : "warn"}>{r.ok ? "ok" : "check"}</Badge>
                <span class="flex-1 font-medium">{r.title}</span>
                <span class="text-xs text-muted-foreground">{r.detail ?? (k === "stickers" ? `${r.found} found · ${r.added} new`
                  : k.startsWith("list:") ? `${r.matched} of ${r.checked} on our list` : k.startsWith("fill:") ? `${r.parks} parks`
                  : k === "health" ? `${r.sources?.filter((s: any) => s.ok).length}/${r.sources?.length} sources up` : "")}</span>
              </summary>
              <div class="mt-2 space-y-1 pl-2 text-xs text-muted-foreground">
                <Show when={r.sources}><For each={r.sources}>{(s: any) => (
                  <div>{s.ok ? "✓" : "✗"} {s.name} · {s.status} · {s.ms} ms{s.error ? ` · ${s.error}` : ""}
                    <For each={s.hints ?? []}>{(h: any) => <a href={h.url} target="_blank" rel="noopener" class="ml-2 text-primary">{h.title}</a>}</For></div>
                )}</For></Show>
                <Show when={r.source}><div>Checked against <a href={r.source.url} target="_blank" rel="noopener" class="text-primary">{r.source.title}</a></div></Show>
                <Show when={(r.missing ?? []).length}><div>Not on our list yet: {r.missing.map((p: any) => [p.name, p.country].filter(Boolean).join(", ")).join(" · ")}</div></Show>
                <Show when={r.from}><div>From {Array.isArray(r.from) ? r.from.join(", ") : r.from}</div></Show>
              </div>
            </details>
          )}</For>
        </div>
      </CardContent>
    </Card>
  );
}

/** Security: what tripped the limits, who's blocked, and manual blocks (by address or account). */
/** Admin › Security › Content-Security-Policy: what this deployment allows, built from its configured services, and what got reported. */
function CspPanel(props: { csp: any; events: any[] }) {
  const reports = () => (props.events ?? []).filter((e: any) => e.kind === "csp_violation" || e.kind === "csp_report_only");
  return (
    <Card class="mb-6" data-testid="admin-csp"><CardHeader title="Content-Security-Policy"
      subtitle="Built at each deploy from the services this deployment has configured: a host is allowed only while its feature is on. A stricter policy (images limited to the hosts we use, Trusted Types) runs in report-only mode first; browsers report what either would block." />
      <CardContent class="space-y-3 text-xs">
        <div class="flex flex-wrap gap-1.5"><For each={props.csp?.services ?? []}>{(s: any) => (
          <span class={`rounded-full px-2.5 py-1 ring-1 ${s.on ? "ring-ok/50 text-ok" : "ring-border text-muted-foreground"}`} title={s.hosts.join(" ")}>{s.on ? "on" : "off"} · {s.name}</span>)}</For></div>
        <details><summary class="cursor-pointer text-muted-foreground">Enforced policy</summary><code class="mt-1 block break-all rounded-xl bg-muted p-2" data-testid="csp-enforced">{props.csp?.enforced}</code></details>
        <details><summary class="cursor-pointer text-muted-foreground">Report-only (next step)</summary><code class="mt-1 block break-all rounded-xl bg-muted p-2">{props.csp?.report_only}</code></details>
        <div data-testid="csp-reports"><div class="mb-1 font-semibold uppercase tracking-wide text-muted-foreground">Recent reports</div>
          <Show when={reports().length} fallback={<p class="text-muted-foreground">None recently: nothing the site loads is being blocked.</p>}>
            <ul class="divide-y rounded-2xl border"><For each={reports().slice(0, 12)}>{(e: any) => (
              <li class="flex justify-between gap-2 px-3 py-1.5"><span class="truncate"><b>{e.kind === "csp_violation" ? "blocked" : "would block"}</b> {e.detail}</span><span class="shrink-0 text-muted-foreground">{e.path ?? ""}</span></li>)}</For></ul>
          </Show></div>
      </CardContent></Card>
  );
}

function SecurityCsp() {
  const q = useQuery(() => ({ queryKey: ["admin-security"], queryFn: () => get("/api/v1/admin/security"), refetchInterval: 30_000 }));
  return <Show when={q.data}>{(d) => <CspPanel csp={d().csp} events={d().events} />}</Show>;
}

function SecurityPanel() {
  const qc = useQueryClient();
  const q = useQuery(() => ({ queryKey: ["admin-security"], queryFn: () => get("/api/v1/admin/security"), refetchInterval: 30_000 }));
  const [ip, setIp] = createSignal("");
  const [mins, setMins] = createSignal("60");
  const [err, setErr] = createSignal("");
  const act = async (path: string, body: any) => { setErr(""); try { qc.setQueryData(["admin-security"], { ...(q.data ?? {}), ...(await post(`/api/v1/admin/security/${path}`, body)) }); } catch (e: any) { setErr(errText(e)); } };
  const when = (t: number) => new Date(t * 1000).toLocaleString();
  return (
    <Card class="mb-6" data-testid="admin-security"><CardHeader title={<><ShieldCheck class="mr-1.5 inline h-4 w-4" />Security</>}
      subtitle="Rate limits answer 429; five hits in an hour or ten failed sign-ins in 15 minutes block an address for 15 minutes, doubling on repeats. Administrators are never blocked. Edge rules live in Vercel Firewall." />
      <CardContent class="space-y-4">
        <Show when={q.data}>{(d) => <>
          <div class="flex flex-wrap gap-2 text-xs">
            <For each={d().last_24h} fallback={<span class="text-muted-foreground">Nothing in the last 24 hours.</span>}>{(k: any) => <Badge>{k.kind.replace(/_/g, " ")} · {k.n}</Badge>}</For>
          </div>
          <div class="grid gap-4 lg:grid-cols-2">
            <div>
              <div class="mb-1 text-sm font-semibold">Blocked now</div>
              <For each={d().blocks} fallback={<p class="text-xs text-muted-foreground">No one is blocked.</p>}>{(b: any) => (
                <div class="flex items-center justify-between gap-2 border-b py-1.5 text-xs">
                  <span><b>{b.kind === "user" ? b.name ?? b.value : b.value}</b> · {b.reason} · {b.until ? `until ${when(b.until)}` : "until lifted"}{b.auto ? " · auto" : ""}</span>
                  <Button size="sm" variant="outline" onClick={() => act("unblock", { kind: b.kind, value: b.value })}>Unblock</Button>
                </div>)}</For>
              <form class="mt-3 flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); act("block", { kind: "ip", value: ip(), minutes: mins() || null, reason: "Blocked by the administrator" }); }}>
                <label class="field-label">Block an address<input aria-label="IP address to block" value={ip()} onInput={(e) => setIp(e.currentTarget.value)} placeholder="203.0.113.7" class="field field-sm" /></label>
                <label class="field-label">Minutes (empty = until lifted)<input aria-label="Minutes" value={mins()} onInput={(e) => setMins(e.currentTarget.value)} class="field field-sm w-24" /></label>
                <Button size="sm" type="submit">Block</Button>
              </form>
              <Show when={err()}><p role="alert" class="mt-1 text-xs text-bad">{err()}</p></Show>
              <div class="mt-3 text-sm font-semibold">Busiest addresses (24 h)</div>
              <For each={d().top_ips}>{(t: any) => <div class="flex justify-between text-xs"><span class="font-mono">{t.ip}</span><span>{t.n} events · {when(t.last)}
                <button class="ml-2 underline" onClick={() => act("block", { kind: "ip", value: t.ip, minutes: 60, reason: "Blocked by the administrator" })}>block 1 h</button></span></div>}</For>
            </div>
            <div>
              <div class="mb-1 text-sm font-semibold">Recent events</div>
              <div class="max-h-80 overflow-auto text-xs">
                <For each={d().events} fallback={<p class="text-muted-foreground">No events yet.</p>}>{(e: any) => (
                  <div class="border-b py-1"><span class="text-muted-foreground">{when(e.at)}</span> · <b>{e.kind.replace(/_/g, " ")}</b>
                    {e.ip ? <> · <span class="font-mono">{e.ip}</span></> : null}{e.name ? ` · ${e.name}` : ""}{e.path ? ` · ${e.path}` : ""}{e.detail ? ` · ${e.detail}` : ""}</div>)}</For>
              </div>
              <details class="mt-3 text-xs"><summary class="cursor-pointer font-semibold">Limits</summary>
                <For each={d().rules}>{(r: any) => <div>{r.name}: {r.limit} per {r.window >= 3600 ? `${r.window / 3600} h` : r.window >= 60 ? `${r.window / 60} min` : `${r.window} s`} per {r.by === "ip" ? "address" : "account or address"}</div>}</For></details>
            </div>
          </div>
        </>}</Show>
      </CardContent></Card>
  );
}

/**
 * Admin › Backups › Storage layout: the bucket's four folders (media, backups, cache, tiles), which bucket and storage
 * class each uses, and the move of backups between them.
 */
/** One bucket's settings: provider, account or endpoint, region and name. Keys are only ever named, never shown or set here. */
function BucketForm(props: { id: "primary" | "backup"; b: any; onSave: (v: any) => void; onCheck?: () => void }) {
  const [v, setV] = createSignal({ provider: props.b.provider, account: props.b.account ?? "", endpoint: props.b.endpoint ?? "", region: props.b.region, bucket: props.b.bucket });
  const field = "field field-sm";
  const set = (k: string) => (e: Event) => setV({ ...v(), [k]: (e.currentTarget as HTMLInputElement).value });
  const label = props.id === "primary" ? "Primary bucket" : "Backup bucket";
  return (
    <form class="space-y-2 rounded-2xl border p-3" data-testid={`bucket-${props.id}`} onSubmit={(e) => { e.preventDefault(); props.onSave(v()); }}>
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="font-semibold">{label}</div>
        <span class={`rounded-full px-2 py-0.5 text-xs ${props.b.keys ? "bg-good/10 text-good" : "bg-warn/10 text-warn"}`} data-testid={`bucket-${props.id}-keys`}>
          {props.b.keys ? "keys set" : `keys missing: ${props.b.key_names.join(", ")}`}</span>
      </div>
      <p class="text-xs text-muted-foreground">{props.id === "primary" ? "Everything the site uses: media, the offline cache, map tiles and recent backups (daily, weekly, on-demand), all in Standard." : "Long-term storage only: the monthly and yearly backups, with its own keys, so a leaked primary key can't touch them."}
        <Show when={props.b.provider === "r2"}> <External href={PARTIES.cloudflare.console!}>Open R2</External> · <External href={PARTIES.cloudflare.keys!}>create a token for this bucket</External></Show></p>
      <div class="grid gap-4 sm:grid-cols-2">
        <label class="field-label">Provider<select aria-label={`${label} provider`} class={field} value={v().provider} onChange={set("provider")}>
          <option value="r2">Cloudflare R2</option><option value="s3">Any S3-compatible store</option></select></label>
        <Show when={v().provider === "r2"} fallback={<label class="field-label">Endpoint<input aria-label={`${label} endpoint`} class={field} value={v().endpoint} onInput={set("endpoint")} placeholder="https://s3.eu-central-1.amazonaws.com" /></label>}>
          <label class="field-label">Cloudflare account id<input aria-label={`${label} account id`} class={field} value={v().account} onInput={set("account")} placeholder="32 hexadecimal characters" /></label></Show>
        <label class="field-label">Bucket<input aria-label={`${label} name`} class={field} value={v().bucket} onInput={set("bucket")} /></label>
        <label class="field-label">Region<input aria-label={`${label} region`} class={field} value={v().region} onInput={set("region")} placeholder="auto" /></label>
      </div>
      <Show when={props.id === "backup"}>
        <p class="text-xs" data-testid="bucket-backup-status">{props.b.active ? "Taking the monthly and yearly backups." : !props.b.enabled ? "Turned off: long-term backups stay in the primary bucket."
          : props.b.check?.ok === false ? `Check failed: ${props.b.check.error}` : !props.b.keys ? "Waiting for its keys; long-term backups stay in the primary bucket." : "Not checked yet: the scheduler checks it within 30 minutes."}</p>
      </Show>
      <div class="flex flex-wrap gap-2">
        <Button size="sm" type="submit">Save</Button>
        <Show when={props.onCheck}><Button size="sm" variant="outline" type="button" onClick={() => props.onCheck!()}>Check now</Button></Show>
        <Show when={props.id === "backup"}><Button size="sm" variant="ghost" type="button" onClick={() => props.onSave({ enabled: !props.b.enabled })}>{props.b.enabled ? "Turn off" : "Turn on"}</Button></Show>
      </div>
    </form>
  );
}

function StorageLayoutPanel() {
  const qc = useQueryClient();
  const q = useQuery(() => ({ queryKey: ["admin-layout"], queryFn: () => get("/api/v1/admin/storage/layout"), refetchInterval: 30_000 }));
  const [note, setNote] = createSignal("");
  const act = async (path: string, body: any, ok: string) => {
    try { qc.setQueryData(["admin-layout"], await post(path, body)); setNote(ok); } catch (e: any) { setNote(errText(e)); }
  };
  const gb = (b: number) => (b >= 1024 ** 3 ? `${(b / 1024 ** 3).toFixed(1)} GB` : `${(b / 1024 ** 2).toFixed(1)} MB`);
  const CLASS: Record<string, string> = { STANDARD: "Standard", STANDARD_IA: "Infrequent Access" };
  const saveBucket = (id: "primary" | "backup") => (v: any) => act("/api/v1/admin/storage/layout", { buckets: { [id]: v } }, id === "backup" ? "Saved and checked." : "Saved.");
  return (
    <Card class="mb-6" data-testid="admin-layout"><CardHeader title="Storage"
      subtitle="Two buckets: the primary one for everything the site uses, recent backups included, and a backup bucket for long-term storage only (monthly and yearly backups) in Infrequent Access: about a third cheaper, but every object is billed for at least 30 days, so short-lived daily backups stay in Standard. Any S3-compatible store works. Settings live here; each bucket's keys live in the environment." />
      <CardContent><Show when={q.data}>{(d) => (<div class="space-y-4 text-sm">
        <Show when={!d().configured}><p class="rounded-xl bg-warn/10 px-3 py-2 text-warn">Object storage isn't configured: {!d().buckets.primary.keys
          ? <>set <code>{d().buckets.primary.key_names[0]}</code> and <code>{d().buckets.primary.key_names[1]}</code> in the environment</>
          : d().buckets.primary.provider === "r2" ? "enter the Cloudflare account id for the primary bucket below" : "enter the primary bucket's endpoint below"}.</p></Show>
        <div class="grid gap-3 lg:grid-cols-2">
          <BucketForm id="primary" b={d().buckets.primary} onSave={saveBucket("primary")} onCheck={async () => {
            try { const r = await post("/api/v1/admin/storage/check", { bucket: "primary" }); qc.setQueryData(["admin-layout"], r); setNote(r.ok ? "Primary bucket: write, read and delete all worked." : `Primary bucket check failed: ${r.error}`); } catch (e: any) { setNote(errText(e)); } }} />
          <BucketForm id="backup" b={d().buckets.backup} onSave={saveBucket("backup")} onCheck={() => act("/api/v1/admin/storage/check", { bucket: "backup" }, "Checked the backup bucket.")} />
        </div>
        <Show when={d().folders.length}>
          <p class="text-xs" data-testid="layout-costs">A month to keep: <b>primary ${d().folders.filter((f: any) => f.bucket === "primary").reduce((a: number, f: any) => a + f.monthly_usd, 0).toFixed(2)}</b>
            {" · "}<b>backup ${d().folders.filter((f: any) => f.bucket === "backup").reduce((a: number, f: any) => a + f.monthly_usd, 0).toFixed(2)}</b>
            <span class="text-muted-foreground"> (storage only; R2 has no egress fees, and reads from Infrequent Access cost $0.01 per GB). Every hosting design uses these same buckets.</span></p></Show>
        <div class="overflow-x-auto rounded-2xl border"><table class="w-full text-xs" data-testid="layout-folders">
          <thead class="text-muted-foreground"><tr class="text-left"><th class="px-3 py-2 font-medium">Folder</th><th class="px-3 py-2 font-medium">Bucket</th><th class="px-3 py-2 font-medium">Storage class</th>
            <th class="px-3 py-2 text-right font-medium">Objects</th><th class="px-3 py-2 text-right font-medium">Size</th><th class="px-3 py-2 text-right font-medium">Per month</th></tr></thead>
          <tbody class="divide-y"><For each={d().folders}>{(f: any) => (
            <tr data-testid={`layout-${f.area}`}>
              <td class="px-3 py-1.5"><code class="font-medium">{f.folder}</code><div class="text-muted-foreground">{f.what}{f.to_move ? ` · ${f.to_move} to move` : ""}</div></td>
              <td class="px-3 py-1.5">{f.bucket === "backup" ? "backup" : "primary"}</td>
              <td class="px-3 py-1.5">{f.configurable.includes("class")
                ? <select aria-label={`${f.folder} storage class`} value={f.area === "long-term" ? d().layout.backups.class : d().layout.media.class} class="field field-sm"
                    onChange={(e) => act("/api/v1/admin/storage/layout", { layout: { [f.area === "long-term" ? "backups" : f.area]: { class: e.currentTarget.value } } }, "Saved: new files use that class.")}>
                    <option value="STANDARD">Standard</option><option value="STANDARD_IA">Infrequent Access</option></select>
                : CLASS[f.class]}</td>
              <td class="px-3 py-1.5 text-right tabular-nums">{n2(f.objects)}</td><td class="px-3 py-1.5 text-right tabular-nums">{gb(f.bytes)}</td>
              <td class="px-3 py-1.5 text-right tabular-nums">${f.monthly_usd.toFixed(2)}</td></tr>)}</For></tbody>
        </table></div>
        <div class="flex flex-wrap items-center gap-2 text-xs" data-testid="layout-move">
          <span>Move: <b>{d().migration.status}</b>{d().migration.moved ? ` · ${n2(d().migration.moved)} moved (${gb(d().migration.bytes)})` : ""}{d().migration.error ? ` · last error: ${d().migration.error}` : ""}</span>
          <Button size="sm" variant="outline" onClick={() => act("/api/v1/admin/storage/move", { action: d().migration.status === "running" ? "step" : "start" }, "Moved a slice; the scheduler carries on every 30 minutes.")}>
            {d().migration.status === "running" ? "Move a slice now" : "Check and move"}</Button>
        </div>
        <p class="text-xs text-muted-foreground">Backups move between the buckets as their place changes: each is copied, checked (size and checksum) and only then deleted; reads find it in either bucket until it has moved. Same from a terminal: <code>ia storage</code>, <code>ia storage set backup.bucket=…</code>, <code>ia storage check</code>.</p>
        <Show when={note()}><p class="text-xs text-muted-foreground" role="status" data-testid="layout-note">{note()}</p></Show>
      </div>)}</Show></CardContent></Card>
  );
}

/** Getting started: what's done, exactly what's missing (by environment name for keys), and where to fix it. */
function SetupPanel() {
  const qc = useQueryClient();
  const q = useQuery(() => ({ queryKey: ["admin-setup"], queryFn: () => get("/api/v1/admin/setup") }));
  const [note, setNote] = createSignal("");
  const TONE: Record<string, string> = { done: "bg-ok/10 text-ok", todo: "bg-warn/10 text-warn", optional: "bg-muted text-muted-foreground" };
  return (
    <Card class="mb-6" data-testid="admin-setup"><CardHeader title="Getting started"
      subtitle="Keys and client ids go in the environment (Vercel, or a Kubernetes Secret); everything else is chosen here and in Settings, and can be changed any time." />
      <CardContent><Show when={q.data}>{(d) => (<div class="space-y-3 text-sm">
        <ol class="space-y-2">
          <For each={d().steps}>{(s: any, i) => (
            <li class="flex items-start gap-3 rounded-2xl border p-3" data-testid={`setup-${s.id}`}>
              <span class="mt-0.5 w-5 shrink-0 text-right text-xs tabular-nums text-muted-foreground">{i() + 1}.</span>
              <div class="min-w-0 flex-1">
                <div class="flex flex-wrap items-center gap-2"><span class="font-medium">{s.title}</span>
                  <span class={`rounded-full px-2 py-0.5 text-xs ${TONE[s.status]}`}>{s.status === "done" ? "done" : s.status === "todo" ? "to do" : "optional"}</span></div>
                <p class="mt-0.5 text-xs text-muted-foreground">{s.detail}</p>
              </div>
              <Show when={s.fix && s.status !== "done"}><Link to={`/administration/${s.fix.tab}` as any} class="shrink-0 text-xs underline">{s.fix.label}</Link></Show>
            </li>)}</For>
        </ol>
        <div class="flex flex-wrap items-center gap-2">
          <Show when={d().completed} fallback={<Button size="sm" disabled={d().remaining > 0} onClick={async () => {
            try { qc.setQueryData(["admin-setup"], await post("/api/v1/admin/setup/complete")); setNote("Setup is complete. This list stays here as a health check."); } catch (e: any) { setNote(errText(e)); } }}>
            {d().remaining ? `${d().remaining} required step${d().remaining === 1 ? "" : "s"} left` : "Finish setup"}</Button>}>
            <span class="text-xs text-ok">Set up on {date(d().completed)}; this list now works as a health check.</span></Show>
          <Show when={note()}><span class="text-xs text-muted-foreground" role="status">{note()}</span></Show>
        </div>
      </div>)}</Show></CardContent></Card>
  );
}

/** Settings: every non-secret setting with its default and where its value came from; the environment by name only. */
function SettingsPanel() {
  const qc = useQueryClient();
  const q = useQuery(() => ({ queryKey: ["admin-settings"], queryFn: () => get("/api/v1/admin/settings") }));
  const [draft, setDraft] = createSignal<Record<string, any>>({});
  const [note, setNote] = createSignal<{ ok: boolean; text: string } | null>(null);
  const field = "field w-full";
  const val = (s: any) => (s.key in draft() ? draft()[s.key] : s.value);
  const save = async () => {
    try { qc.setQueryData(["admin-settings"], await post("/api/v1/admin/settings", { values: draft() })); setDraft({}); setNote({ ok: true, text: "Saved. Every server picks it up within 30 seconds." }); }
    catch (e: any) { setNote({ ok: false, text: errText(e) }); }
  };
  return (<Show when={q.data}>{(d) => (<>
    <Card class="mb-6" data-testid="admin-settings"><CardHeader title="Settings" subtitle="Stored in the database and editable here. Defaults are what the site uses when nothing is saved." />
      <CardContent class="space-y-8 text-sm">
        <For each={d().groups}>{(g: any) => (
          <section class="space-y-4 border-t pt-6 first:border-t-0 first:pt-0" aria-label={g.label}>
            <div><h3 class="font-display text-lg font-semibold">{g.label}</h3><p class="text-sm text-muted-foreground">{g.help}</p></div>
            <div class="grid gap-x-6 gap-y-5 md:grid-cols-2">
              <For each={d().settings.filter((s: any) => s.group === g.id)}>{(s: any) => (
                <label class={s.type === "bool" ? "flex items-start gap-3 rounded-xl border p-3" : "field-label"} data-testid={`setting-${s.key}`}>
                  <span class={s.type === "bool" ? "order-2 font-medium" : ""}>{s.label} <span class="text-xs font-normal text-muted-foreground">· {s.source}</span></span>
                  {s.type === "bool"
                    ? <input type="checkbox" class="order-1 mt-1" aria-label={s.label} checked={Boolean(val(s))} onChange={(e) => setDraft({ ...draft(), [s.key]: e.currentTarget.checked })} />
                    : s.type === "path" ? <TilesPicker label={s.label} value={String(val(s) ?? "")} onChange={(v) => setDraft({ ...draft(), [s.key]: v })} />
                    : <input aria-label={s.label} class={field} type={s.type === "int" || s.type === "number" ? "number" : "text"} min={s.min} max={s.max}
                        step={s.type === "number" ? "any" : undefined} value={String(val(s) ?? "")} placeholder={String(s.default || "")}
                        onInput={(e) => setDraft({ ...draft(), [s.key]: e.currentTarget.value })} />}
                  <span class={s.type === "bool" ? "order-3 basis-full pl-7 text-xs font-normal text-muted-foreground" : "text-xs font-normal text-muted-foreground"}>{s.help}</span>
                </label>)}</For>
            </div></section>)}</For>
        <div class="sticky bottom-4 z-10 flex flex-wrap items-center gap-2 rounded-2xl border bg-card/95 p-3 shadow-lg backdrop-blur">
          <Button size="sm" disabled={!Object.keys(draft()).length} onClick={save}>Save {Object.keys(draft()).length ? `(${Object.keys(draft()).length})` : ""}</Button>
          <Show when={Object.keys(draft()).length}><Button size="sm" variant="ghost" onClick={() => setDraft({})}>Discard</Button></Show>
          <Show when={note()}>{(n) => <span role="status" class={`text-xs ${n().ok ? "text-ok" : "text-bad"}`} data-testid="settings-note">{n().text}</span>}</Show>
        </div>
      </CardContent></Card>
    <Card class="mb-6" data-testid="admin-environment"><CardHeader title="Environment" subtitle="Keys, client ids and the few boot settings. Set them in Vercel (or your Kubernetes Secret); values are never shown here." />
      <CardContent class="space-y-4 text-sm">
        <div class="overflow-x-auto rounded-2xl border"><table class="w-full text-xs">
          <thead class="text-muted-foreground"><tr class="text-left"><th class="px-3 py-2 font-medium">Name</th><th class="px-3 py-2 font-medium">For</th><th class="px-3 py-2 font-medium">Kind</th><th class="px-3 py-2 font-medium">Status</th><th class="px-3 py-2 font-medium">Comes from</th></tr></thead>
          <tbody class="divide-y"><For each={d().environment}>{(e: any) => (
            <tr data-testid={`env-${e.name}`}><td class="px-3 py-1.5"><code>{e.name}</code></td><td class="px-3 py-1.5 text-muted-foreground">{e.why}</td><td class="px-3 py-1.5">{e.kind}</td>
              <td class={`px-3 py-1.5 ${e.set ? "text-ok" : e.required ? "text-bad" : "text-muted-foreground"}`}>{e.set ? "set" : e.required ? "missing" : e.planned ? "not used yet" : "not set"}</td>
              <td class="px-3 py-1.5">{e.how ? <External href={e.how}>{e.from}</External> : e.from}</td></tr>)}</For></tbody>
        </table></div>
        <p class="text-xs text-muted-foreground">Set and change these in the <External href={`${PARTIES.vercel.console}/settings/environment-variables`}>Vercel project's environment variables</External>; a change takes effect on the next deploy.</p>
      </CardContent></Card>
  </>)}</Show>);
}

/** The map tiles setting as a picker: the planet files actually in the primary bucket's tiles/ folder (typing a path
 * stays possible while the bucket can't be listed). */
function TilesPicker(props: { label: string; value: string; onChange: (v: string) => void }) {
  const [files, setFiles] = createSignal<{ path: string; bytes: number }[] | null>(null);
  const [why, setWhy] = createSignal("");
  onSettled(() => {
    get("/api/v1/admin/content/tiles").then((r) => { setFiles(r.configured && !r.error ? r.files : null); setWhy(r.error ?? (r.configured ? "" : "object storage isn't set up")); })
      .catch((e) => setWhy(errText(e)));
  });
  const gb = (n: number) => (n > 1e9 ? `${(n / 1e9).toFixed(1)} GB` : `${(n / 1e6).toFixed(0)} MB`);
  return (
    <Show when={files()} fallback={<>
      <input aria-label={props.label} class="field field-sm w-full" value={props.value} placeholder="/tiles/planet.pmtiles" onInput={(e) => props.onChange(e.currentTarget.value)} />
      <Show when={why()}><span class="text-muted-foreground">Can't list the bucket ({why()}): type the path.</span></Show></>}>{(fs) => (
      <select aria-label={props.label} class="field field-sm w-full" value={props.value} onChange={(e) => props.onChange(e.currentTarget.value)} data-testid="tiles-picker">
        <option value="">None (Protomaps isn't offered)</option>
        <For each={fs()}>{(f) => <option value={f.path}>{f.path} · {gb(f.bytes)}</option>}</For>
        <Show when={props.value && !fs().some((f) => f.path === props.value)}><option value={props.value}>{props.value} (not in the bucket)</option></Show>
      </select>)}</Show>
  );
}

/** Backups (R2), restore, the master copy, media archive and the emergency email sign-in. */
function ArchivePanel() {
  const qc = useQueryClient();
  const q = useQuery(() => ({ queryKey: ["admin-archive"], queryFn: () => get("/api/v1/admin/archive"), refetchInterval: 60_000 }));
  const [err, setErr] = createSignal("");
  const [confirm, setConfirm] = createSignal<{ id: string; text: string } | null>(null);
  const [mailConfirm, setMailConfirm] = createSignal("");
  const [mailed, setMailed] = createSignal<any>(null);
  const set = (d: any) => qc.setQueryData(["admin-archive"], d);
  const act = async (path: string, body?: any) => { setErr(""); try { const d = await post(`/api/v1/admin/archive/${path}`, body); set(d); return d; } catch (e: any) { setErr(errText(e)); } };
  // while a job runs, keep it moving (each call does ~40 s of work)
  let driving = false;
  const drive = async () => { if (driving) return; driving = true; try { for (let i = 0; i < 200; i++) { const d = await act("step"); if (!d?.job || d.job.done || d.job.error || d.job.paused) break; } } finally { driving = false; } };
  const running = () => q.data?.job && !q.data.job.done && !q.data.job.error;
  const [stopArmed, setStopArmed] = createSignal(false);
  const jobCtl = async (action: "pause" | "resume" | "stop") => {
    setErr("");
    try { await post(`/api/v1/admin/archive/job/${action}`, {}); await qc.invalidateQueries({ queryKey: ["admin-archive"] }); qc.invalidateQueries({ queryKey: ["admin-storage"] }); if (action === "resume") drive(); }
    catch (e: any) { setErr(errText(e)); }
  };
  const mb = (b: number) => (b > 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.round(b / 1e3)} kB`);
  const when = (t: number) => new Date(t * 1000).toLocaleString();
  return (
    <Card class="mb-6" data-testid="admin-archive"><CardHeader title="Backups & archive"
      subtitle="Everything needed to run without Foursquare: full database backups to object storage (R2), the daily master copy, an archive of your photos and every sticker image, and email sign-in for emergencies." />
      <CardContent class="space-y-5">
        <Show when={q.data}>{(d) => <>
          <Show when={!d().configured}><p class="rounded-xl bg-warn/10 p-3 text-sm text-warn">Object storage isn't set up. Put the primary bucket's keys in the environment (<code>S3_ACCESS_KEY_ID</code>, <code>S3_SECRET_ACCESS_KEY</code>: an R2 API token with Object Read &amp; Write on that bucket) and its account and name under Storage below.</p></Show>
          <div class="grid gap-5 lg:grid-cols-3">
            <div class="space-y-2 text-sm">
              <div class="font-semibold">Schedule</div>
              <div class="grid grid-cols-2 gap-3">
                <select aria-label="Backup schedule" class="field w-full" value={d().settings.schedule} onChange={(e) => act("settings", { schedule: e.currentTarget.value })}>
                  <option value="daily">Daily</option><option value="weekly">Weekly</option><option value="off">Off (on demand only)</option></select>
                <select aria-label="Backup hour (UTC)" class="field w-full" value={d().settings.hour} onChange={(e) => act("settings", { hour: Number(e.currentTarget.value) })}>
                  <For each={Array.from({ length: 24 }, (_, i) => i)}>{(h) => <option value={h}>{String(h).padStart(2, "0")}:00 UTC</option>}</For></select>
                <Show when={d().settings.schedule === "weekly"}><select aria-label="Backup weekday" class="field w-full" value={d().settings.weekday} onChange={(e) => act("settings", { weekday: Number(e.currentTarget.value) })}>
                  <For each={["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]}>{(w, i) => <option value={i()}>{w}</option>}</For></select></Show>
                <select aria-label="Backup scope" class="field w-full" value={d().settings.scope} onChange={(e) => act("settings", { scope: e.currentTarget.value })}>
                  <option value="data+app">Data + app</option><option value="app">App only</option></select>
              </div>
              <p class="text-xs text-muted-foreground" data-testid="backup-next">{d().next_run ? `Next scheduled backup: ${new Date(d().next_run * 1000).toISOString().slice(0, 16).replace("T", " ")} UTC` : "No scheduled backups (on demand only)."}
                {d().backups?.[0] ? ` · newest: ${date(d().backups[0].at, 16).replace("T", " ")} UTC` : " · no backups yet"}</p>
              <div class="flex flex-wrap items-center gap-2 text-xs" data-testid="backup-pause">
                <Show when={d().settings.paused_until && d().settings.paused_until * 1000 > Date.now()} fallback={<>
                  <label class="field-label">Pause until (UTC)<input type="datetime-local" aria-label="Pause backups until" class="field"
                    onChange={(e) => e.currentTarget.value && act("settings", { paused_until: new Date(`${e.currentTarget.value}Z`).toISOString() })} /></label></>}>
                  <span class="rounded-full bg-warn/10 px-2 py-0.5 text-warn">Paused until {new Date(d().settings.paused_until * 1000).toISOString().slice(0, 16).replace("T", " ")} UTC (scheduled backups and the daily roll-up)</span>
                  <Button size="sm" variant="ghost" onClick={() => act("settings", { paused_until: null })}>Resume now</Button>
                </Show>
              </div>
              <fieldset class="grid grid-cols-4 gap-3" aria-label="Retention"><legend class="mb-1.5 text-[13px] font-medium">Backups to keep</legend>
                <For each={[["daily", "Daily"], ["weekly", "Weekly"], ["monthly", "Monthly"], ["yearly", "Yearly"]] as const}>{([k, l]) => (
                  <label class="field-label text-xs">{l}<input type="number" min="1" max="400" aria-label={`Keep ${k} backups`} value={d().settings.keep?.[k]}
                    onChange={(e) => act("settings", { keep: { ...d().settings.keep, [k]: Number(e.currentTarget.value) } })} class="field field-sm w-full" /></label>)}</For>
              </fieldset>
              <p class="text-xs text-muted-foreground">Guaranteed copies: the newest data backup is never pruned, one backup a year is kept, on-demand ones stay until you delete them, and the master copy (community roll-up) is saved every day and never pruned.</p>
              <div class="flex flex-wrap gap-2">
                <Button size="sm" disabled={!d().configured || Boolean(running())} onClick={async () => { await act("backup", { scope: "data+app" }); drive(); }} data-testid="backup-now">Back up now</Button>
                <Button size="sm" variant="outline" disabled={!d().configured || Boolean(running())} onClick={async () => { await act("backup", { scope: "app" }); drive(); }}>App only</Button>
                <a href="/api/v1/admin/archive/master.json.gz" class="inline-flex h-8 items-center rounded-full px-3 text-xs ring-1 ring-border hover:bg-muted">Master JSON</a>
                <a href="/api/v1/public/archive/community.json" target="_blank" class="inline-flex h-8 items-center rounded-full px-3 text-xs ring-1 ring-border hover:bg-muted">Community JSON</a>
              </div>
              <Show when={d().job}>{(j) => (
                <div role="status" class="rounded-xl bg-muted p-3 text-xs" data-testid="backup-job">
                  <div class="flex items-center gap-2">
                    <span class={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${({ running: "bg-primary/15 text-primary", paused: "bg-warn/20", done: "bg-good/20", stopped: "bg-muted-foreground/15", failed: "bg-bad/20" } as any)[j().state] ?? ""}`} data-testid="backup-state">{j().state}</span>
                    <b class="truncate">{j().kind === "restore" ? "Restore" : "Backup"} {j().id}</b></div>
                  <div class="mt-2 h-1.5 overflow-hidden rounded-full bg-background"><div class="aurora h-full rounded-full transition-all" style={{ width: `${j().done ? 100 : j().progress}%` }} /></div>
                  <div class="mt-1.5">{j().state === "failed" ? `failed: ${j().error}` : j().state === "stopped" ? j().error : j().done ? `done · ${n2(j().rows)} rows · ${mb(j().bytes)}` : `${j().progress}% · step ${j().step} of ${j().steps} · ${n2(j().rows)} rows · ${mb(j().bytes)}`}</div>
                  <Show when={!j().done && !j().error}>
                    <div class="mt-2 flex flex-wrap gap-2">
                      <Show when={j().state === "running"}><Button size="sm" variant="outline" onClick={drive}>Keep going now</Button></Show>
                      <Show when={j().kind === "backup" && !j().then}>
                        <Show when={j().state === "paused"} fallback={<Button size="sm" variant="outline" onClick={() => jobCtl("pause")}>Pause</Button>}>
                          <Button size="sm" onClick={() => jobCtl("resume")}>Resume</Button></Show>
                        <Show when={stopArmed()} fallback={<Button size="sm" variant="outline" onClick={() => setStopArmed(true)}>Stop…</Button>}>
                          <Button size="sm" variant="destructive" onClick={() => { setStopArmed(false); jobCtl("stop"); }}>Stop and delete its files</Button></Show>
                      </Show>
                    </div>
                  </Show>
                  <Show when={j().then}><div>A restore of {j().then} starts when this safety backup is done.</div></Show>
                </div>)}</Show>
            </div>
            <div class="space-y-2 text-sm lg:col-span-2">
              <div class="font-semibold">Backups ({d().backups.length})</div>
              <div class="max-h-64 overflow-auto">
                <For each={d().backups} fallback={<p class="text-xs text-muted-foreground">No backups yet.</p>}>{(b: any) => (
                  <div class="flex flex-wrap items-center justify-between gap-2 border-b py-1.5 text-xs">
                    <span><b class="font-mono">{b.id}</b> · {when(b.at)} · {b.scope} · {b.tags.join(", ")} · {n2(b.rows)} rows · {mb(b.bytes)}{b.commit ? ` · ${b.commit.slice(0, 7)}` : ""}</span>
                    <span class="flex gap-2">
                      <a class="underline" href={`/api/v1/admin/archive/backups/${b.id}/manifest.json`}>manifest</a>
                      <Show when={b.scope !== "app"}><button class="underline" onClick={() => setConfirm({ id: b.id, text: "" })}>restore…</button></Show>
                      <button class="underline" onClick={() => { if (confirm()?.id !== `del:${b.id}`) setConfirm({ id: `del:${b.id}`, text: "" }); else act("delete", { id: b.id }); }}>{confirm()?.id === `del:${b.id}` ? "really delete?" : "delete"}</button>
                    </span>
                  </div>)}</For>
              </div>
              <Show when={confirm()?.id.startsWith("del:") ? null : confirm()}>{(c) => (
                <form class="rounded-xl border border-bad/40 p-3 text-xs" onSubmit={async (e) => { e.preventDefault(); await act("restore", { id: c().id, confirm: c().text }); setConfirm(null); drive(); }}>
                  <p>Restoring replaces <b>every table</b> with backup <b class="font-mono">{c().id}</b>. A safety backup is taken first; signed-in sessions are kept. Type <code>RESTORE {c().id}</code>:</p>
                  <input aria-label="Restore confirmation" class="field mt-2 w-full font-mono" value={c().text} onInput={(e) => setConfirm({ id: c().id, text: e.currentTarget.value })} />
                  <div class="mt-2 flex gap-2"><Button size="sm" variant="destructive" type="submit" disabled={c().text !== `RESTORE ${c().id}`}>Restore</Button><Button size="sm" variant="outline" type="button" onClick={() => setConfirm(null)}>Cancel</Button></div>
                </form>)}</Show>
              <Show when={d().last_restore}><p class="text-xs text-muted-foreground">Last restore: {d().last_restore.from} at {when(d().last_restore.at)}.</p></Show>
            </div>
          </div>
          <div class="grid gap-5 lg:grid-cols-2">
            <div class="space-y-2 text-sm">
              <div class="font-semibold">Media archive</div>
              <p class="text-xs text-muted-foreground">Your photos (administrators') and every sticker image, copied once and served from storage when Foursquare's CDN can't.
                {" "}{(d().media ?? []).map((m: any) => `${m.kind}s: ${n2(m.n)} (${mb(Number(m.bytes))})`).join(" · ") || "Nothing archived yet."}</p>
              <Button size="sm" variant="outline" disabled={!d().configured} onClick={() => act("media")}>Archive more now</Button>
            </div>
            <div class="space-y-2 text-sm">
              <div class="font-semibold">Email everyone</div>
              <p class="text-xs text-muted-foreground">Foursquare imports are {d().foursquare.down ? <b class="text-bad">failing (since {when(d().foursquare.since)})</b> : "answering"}. Members always sign in with their own email and password or a one-time email link.</p>
              <form class="flex flex-wrap items-center gap-2 text-xs" onSubmit={async (e) => { e.preventDefault(); setErr(""); try { setMailed(await post("/api/v1/admin/archive/email-all", { confirm: mailConfirm() })); } catch (x: any) { setErr(x.message); } }}>
                <span>Email every explorer a sign-in link to their archive. Type <code>EMAIL EVERYONE</code>:</span>
                <input aria-label="Email everyone confirmation" class="field field-sm" value={mailConfirm()} onInput={(e) => setMailConfirm(e.currentTarget.value)} />
                <Button size="sm" type="submit" disabled={mailConfirm() !== "EMAIL EVERYONE" || !d().mail}>Send</Button>
              </form>
              <Show when={mailed()}><p role="status" class="text-xs">Sent {mailed().sent}, skipped {mailed().skipped} (no email or not approved).</p></Show>
            </div>
          </div>
          <Show when={err()}><p role="alert" class="text-sm text-bad">{err()}</p></Show>
        </>}</Show>
              <details class="rounded-2xl border border-warn/40 p-3 text-xs" data-testid="backup-purge">
          <summary class="cursor-pointer font-medium text-warn">Start fresh: purge backups older than a day</summary>
          <p class="mt-2 text-muted-foreground">Deletes every backup and community roll-up older than 24 hours, for good, then starts a brand-new full backup (data + app). Today's backups stay.</p>
          <form class="mt-2 flex flex-wrap items-center gap-2" onSubmit={async (e) => { e.preventDefault(); const f = new FormData(e.currentTarget);
            const r = await act("purge-old", { confirm: String(f.get("confirm") ?? "") }); if (r) { setErr(`Purged ${r.purged.length} backups (${mb(r.bytes)}); a fresh full backup is running.`); drive(); } }}>
            <input name="confirm" aria-label="Type PURGE to confirm" placeholder="Type PURGE" class="field field-sm w-40" />
            <Button size="sm" variant="outline" type="submit">Purge and back up now</Button>
          </form>
        </details>
        <details class="rounded-2xl border border-bad/30 p-3 text-xs" data-testid="backup-danger">
          <summary class="cursor-pointer font-medium text-bad">Delete every backup</summary>
          <p class="mt-2 text-muted-foreground">Deletes every database backup, the community roll-ups and latest.json, in both buckets, for good. There is no restore point until the next backup runs.</p>
          <form class="mt-2 flex flex-wrap items-center gap-2" onSubmit={async (e) => { e.preventDefault(); const f = new FormData(e.currentTarget);
            const r = await act("delete-all", { confirm: String(f.get("confirm") ?? "") }); if (r) setErr(`Deleted ${r.deleted} objects (${mb(r.bytes)}).`); }}>
            <input name="confirm" aria-label="Type DELETE ALL BACKUPS to confirm" placeholder="Type DELETE ALL BACKUPS" class="field field-sm w-56" />
            <Button size="sm" variant="outline" type="submit" class="text-bad">Delete all backups</Button>
          </form>
        </details>
      </CardContent></Card>
  );
}
const n2 = (x: number) => new Intl.NumberFormat().format(x ?? 0);

/** Cost modes and the budget guard: normal, light (80% of budget), minimal (100%); manual override. */
function StoragePanel() {
  const qc = useQueryClient();
  const q = useQuery(() => ({ queryKey: ["admin-storage"], queryFn: () => get("/api/v1/admin/storage"), staleTime: 60_000 }));
  const [pick, setPick] = createSignal<Set<string>>(new Set());
  const [armed, setArmed] = createSignal(false), [busy, setBusy] = createSignal(false), [last, setLast] = createSignal<any>(null);
  const size = (b: number) => (b >= 1024 ** 3 ? `${(b / 1024 ** 3).toFixed(2)} GB` : b >= 1024 ** 2 ? `${(b / 1024 ** 2).toFixed(1)} MB` : `${Math.round(b / 1024)} kB`);
  const usd = (x: number) => (x < 0.01 ? `$${x.toFixed(4)}` : `$${x.toFixed(2)}`);
  const toggle = (id: string) => { const n = new Set(pick()); n.has(id) ? n.delete(id) : n.add(id); setPick(n); setArmed(false); };
  const chosen = () => (q.data?.items ?? []).filter((i: any) => pick().has(i.id));
  const run = async () => {
    setBusy(true);
    try { const d = await post("/api/v1/admin/storage/optimize", { ids: [...pick()] }); setLast(d.removed); qc.setQueryData(["admin-storage"], d); setPick(new Set<string>()); }
    finally { setBusy(false); setArmed(false); }
  };
  return (
    <Card class="mb-6" data-testid="admin-storage"><CardHeader title="Storage & budget"
      subtitle="Everything we store, what it costs a month at list prices, and what can safely go. Logs, counters and expired tokens are cleared weekly on their own; the rest waits for you." />
      <CardContent><Show when={q.data}>{(d) => (
        <div class="space-y-6">
          <div class="grid gap-4 lg:grid-cols-2">
            <div>
              <div class="mb-2 flex items-baseline justify-between text-sm"><b>Cloudflare R2</b>
                <span class="text-muted-foreground">{d().r2.configured ? `${size(d().r2.bytes)} · ${n2(d().r2.objects)} objects · ${usd(d().r2.monthly)}/mo (first 10 GB free)` : "not configured"}</span></div>
              <For each={d().r2.shelves}>{(sh: any) => (
                <div class="mb-1.5 text-xs"><div class="flex justify-between"><span>{sh.label}</span><span class="tabular-nums text-muted-foreground">{size(sh.bytes)} · {n2(sh.objects)}</span></div>
                  <div class="mt-0.5 h-1.5 rounded-full bg-muted"><div class="aurora h-full rounded-full" style={{ width: `${Math.max(1, (100 * sh.bytes) / Math.max(1, d().r2.bytes))}%` }} /></div></div>)}</For>
            </div>
            <div>
              <div class="mb-2 flex items-baseline justify-between text-sm"><b>Neon Postgres</b>
                <span class="text-muted-foreground">{size(d().postgres.bytes)} · {usd(d().postgres.monthly)}/mo · geo data {size(d().postgres.geo_bytes)}</span></div>
              <Show when={d().places}>{(pl) => <p class="mb-2 text-xs text-muted-foreground" data-testid="place-facts">Open place facts: {n2(pl().facts)} places · {n2(pl().neighborhoods)} neighborhoods · {n2(pl().landmarks)} landmarks · Overture {n2(pl().overture)} · Foursquare Open {n2(pl().fsq_os)} · Nominatim {n2(pl().nominatim)}</p>}</Show>
              <For each={d().postgres.tables.slice(0, 8)}>{(t: any) => (
                <div class="mb-1.5 text-xs"><div class="flex justify-between"><span>{t.table}{t.geo ? " · geo" : ""}</span><span class="tabular-nums text-muted-foreground">{size(t.bytes)} · {n2(t.rows)} rows</span></div>
                  <div class="mt-0.5 h-1.5 rounded-full bg-muted"><div class={`h-full rounded-full ${t.geo ? "bg-primary" : "bg-muted-foreground/40"}`} style={{ width: `${Math.max(1, (100 * t.bytes) / Math.max(1, d().postgres.tables[0].bytes))}%` }} /></div></div>)}</For>
            </div>
          </div>
          <div>
            <div class="mb-2 flex flex-wrap items-baseline justify-between gap-2 text-sm"><b>Optimize</b>
              <span class="text-muted-foreground" data-testid="savings">Up to {size(d().bytes_saving)} and {usd(d().monthly_saving)}/mo to save</span></div>
            <Show when={d().items.length} fallback={<p class="text-sm text-muted-foreground">Nothing to clear. Everything stored is in use.</p>}>
              <div class="divide-y rounded-xl border">
                <For each={d().items}>{(i: any) => (
                  <label class="flex cursor-pointer items-start gap-3 p-3 text-sm hover:bg-muted/50">
                    <input type="checkbox" class="mt-1" checked={pick().has(i.id)} onChange={() => toggle(i.id)} aria-label={i.label} />
                    <div class="min-w-0 flex-1"><div class="font-medium">{i.label} <span class="text-xs text-muted-foreground">· {i.where === "r2" ? "R2" : "Postgres"}</span></div>
                      <div class="text-xs text-muted-foreground">{i.what}</div></div>
                    <div class="text-right text-xs tabular-nums"><div>{n2(i.count)} · {size(i.bytes)}</div><div class="text-muted-foreground">{usd(i.monthly_saving)}/mo</div></div>
                  </label>)}</For>
              </div>
              <div class="mt-3 flex flex-wrap items-center gap-2">
                <Show when={armed()} fallback={<Button size="sm" disabled={!pick().size || busy()} onClick={() => setArmed(true)}>Clear {pick().size || ""} selected…</Button>}>
                  <Button size="sm" variant="destructive" disabled={busy()} onClick={run}>{busy() ? "Clearing…" : `Delete ${chosen().reduce((a: number, i: any) => a + i.count, 0)} items for good`}</Button>
                  <Button size="sm" variant="outline" onClick={() => setArmed(false)}>Cancel</Button>
                </Show>
                <span class="text-xs text-muted-foreground">Never on this list: the newest data backup, yearly and manual backups, the latest master copy.</span>
              </div>
            </Show>
            <Show when={last()}>{(r) => <p role="status" class="mt-2 text-xs text-good">Cleared: {Object.entries(r()).map(([k, v]) => `${k} ${v}`).join(" · ")}</p>}</Show>
          </div>
        </div>)}</Show></CardContent></Card>);
}

/** Admin › Operations › Open place data: what each free provider last gave us, and a way to force a refresh. */
function OpenDataPanel() {
  const qc = useQueryClient();
  const q = useQuery(() => ({ queryKey: ["admin-places"], queryFn: () => get("/api/v1/admin/places") }));
  const [note, setNote] = createSignal("");
  const ago = (t: number | null | undefined) => {
    if (!t) return "never";
    const d = Math.floor((Date.now() / 1000 - t) / 86400);
    return d < 1 ? "today" : d === 1 ? "yesterday" : d < 60 ? `${d} days ago` : `${Math.round(d / 30)} months ago`;
  };
  const refresh = async (provider: string, source?: string) => {
    try {
      const r = await post("/api/v1/admin/places/open-refresh", { provider, ...(source ? { source } : {}) });
      qc.setQueryData(["admin-places"], r);
      setNote(`Marked ${r.done.marked.toLocaleString()} for refresh: ${r.done.when}.`);
    } catch (e: any) { setNote(`Couldn\'t mark for refresh. ${errText(e)}`); }
  };
  return (
    <Card class="mb-6" data-testid="admin-open-data"><CardHeader title="Open place data (free)"
      subtitle="The free, open sources behind places, neighborhoods and collections: how fresh each is, and a way to fetch everything again from their latest releases." />
      <CardContent><Show when={q.data?.open}>{(o) => (<div class="space-y-4 text-sm">
        <div class="grid gap-3 sm:grid-cols-2">
          <div class="rounded-2xl border p-3">
            <div class="font-medium">OpenStreetMap Nominatim</div>
            <p class="text-xs text-muted-foreground">Neighborhood and locality for every place.</p>
            <p class="mt-1 text-xs tabular-nums">{o().open_places.nominatim.covered.toLocaleString()} places · newest {ago(o().open_places.nominatim.newest)} · oldest {ago(o().open_places.nominatim.oldest)}</p>
            <Button size="sm" variant="outline" type="button" onClick={() => refresh("nominatim")} class="mt-2">Refresh all</Button>
          </div>
          <div class="rounded-2xl border p-3">
            <div class="font-medium">Overture Maps · Foursquare Open Source Places</div>
            <p class="text-xs text-muted-foreground">Categories, aliases and localities, from each project's latest monthly release.</p>
            <p class="mt-1 text-xs tabular-nums">{o().open_places.open.covered.toLocaleString()} places ({o().open_places.open.overture.toLocaleString()} Overture, {o().open_places.open.fsq_os.toLocaleString()} FSQ OS) · newest {ago(o().open_places.open.newest)} · oldest {ago(o().open_places.open.oldest)}</p>
            <Button size="sm" variant="outline" type="button" onClick={() => refresh("open")} class="mt-2">Refresh all</Button>
          </div>
        </div>
        <p class="text-xs text-muted-foreground">Places refresh after {o().open_places.refresh_days} days on their own. Runs: {o().open_places.runner}.</p>
        <Show when={q.data?.fsq_os}>{(w) => (
          <div class="rounded-2xl border p-3" data-testid="fsq-os-world">
            <div class="font-medium">Foursquare Open Source Places · the whole world</div>
            <p class="text-xs text-muted-foreground">Every place and the six-level category tree, as Parquet in the primary bucket, read a few row groups at a time (never copied into the database).</p>
            <Show when={w().imported} fallback={<p class="mt-1 text-xs">Not imported yet. Runs: {w().runner}; start it from Data freshness below (Import now).</p>}>
              <p class="mt-1 text-xs tabular-nums">Release {w().release} · {Number(w().places).toLocaleString()} places in {w().countries} countries · {Number(w().categories).toLocaleString()} categories · imported {ago(w().imported_at)}</p>
              <p class="text-xs tabular-nums text-muted-foreground">Since the last release: {Number(w().deltas.added).toLocaleString()} added · {Number(w().deltas.updated).toLocaleString()} updated · {Number(w().deltas.removed).toLocaleString()} removed · {Number(w().deltas.merged).toLocaleString()} merged ({w().deltas.source})</p>
            </Show>
          </div>)}</Show>
        <div><div class="mb-1.5 flex items-center justify-between"><span class="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Wikidata collections</span>
          <Button size="sm" variant="outline" type="button" onClick={() => refresh("wikidata")}>Refresh all</Button></div>
          <div class="divide-y rounded-2xl border text-xs">
            <For each={o().wikidata.sources}>{(src: any) => (
              <div class="flex items-center justify-between gap-2 px-3 py-1.5">
                <span class="truncate">{src.source}</span>
                <span class="flex items-center gap-2 tabular-nums text-muted-foreground">
                  <span class={src.status === "ok" ? "" : "text-bad"}>{src.status}</span>{src.count != null ? `${Number(src.count).toLocaleString()} sites · ` : ""}{ago(src.at)}
                  <Button size="sm" variant="outline" type="button" onClick={() => refresh("wikidata", src.source)}>Refresh</Button></span>
              </div>)}</For>
          </div>
          <p class="mt-1 text-xs text-muted-foreground">Rebuilt {o().wikidata.refresh_days} days after a good build by whichever member syncs next. Curated lists ship with the app{o().curated ? ` (version ${o().curated.detail})` : ""}.</p>
        </div>
      </div>)}</Show>
        <Show when={note()}><p class="mt-2 text-xs text-muted-foreground" role="status">{note()}</p></Show>
      </CardContent></Card>
  );
}

/**
 * Admin › Data › Paid APIs: every paid call to Foursquare's Places API and Google's Places API, each provider with its
 * own switch (both off by default) and monthly dollar cap. A paid Foursquare answer is fetched once ever and shared;
 * re-sync clears stored answers after an estimate. Google's free ID lookups (exact Maps links) run regardless.
 */
function PaidPlacesPanel() {
  const qc = useQueryClient();
  const q = useQuery(() => ({ queryKey: ["admin-places"], queryFn: () => get("/api/v1/admin/places") }));
  const [err, setErr] = createSignal(""), [cap, setCap] = createSignal(""), [gcap, setGcap] = createSignal(""), [pending, setPending] = createSignal<string | null>(null);
  const usd = (x: number) => `$${x.toFixed(2)}`;
  const save = async (b: Record<string, unknown>) => {
    setErr("");
    try { qc.setQueryData(["admin-places"], await post("/api/v1/admin/places/settings", b)); }
    catch (e: any) { setErr(`Couldn\'t save. ${errText(e)}`); }
  };
  const saveGoogle = async (b: Record<string, unknown>) => {
    setErr("");
    try { qc.setQueryData(["admin-places"], await post("/api/v1/admin/places/google", b)); }
    catch (e: any) { setErr(`Couldn\'t save. ${errText(e)}`); }
  };
  const resync = async (scope: string) => {
    const est = q.data!.estimates[scope];
    setErr("");
    try { qc.setQueryData(["admin-places"], await post("/api/v1/admin/places/resync", { scope, confirm: `RESYNC ${scope} ${usd(est.usd)}` })); setPending(null); }
    catch (e: any) { setErr(`Couldn\'t re-sync. ${errText(e)}`); }
  };
  const FEATURES: [string, string, string][] = [
    ["discovery", "Top-rated city lists", "One search per city, ever, shared by every member (Pro, $15 per 1,000)."],
    ["site_search", "Match collection sites", "One search per UNESCO site, park or wonder, ever (Pro, $15 per 1,000)."],
    ["place_search", "Members' place search", "When a member searches Foursquare while checking in or adding a place: one search per name and area, shared by everyone (Pro, $15 per 1,000)."],
    ["details_fallback", "Details when a member's quota runs out", "Rating and price for a place, once ever (Premium, $18.75 per 1,000). Members' own Foursquare login is tried first and is free."],
  ];
  const SCOPES: [string, string][] = [["discovery", "City lists"], ["sites", "Site matches"], ["details", "Place details"], ["all", "Everything"]];
  return (
    <Card class="mb-6" data-testid="admin-places"><CardHeader title="Paid APIs"
      subtitle="Every API call that costs money, by provider. Both are off by default and each has its own monthly cap. Members' own Foursquare sync and Google's ID lookups for exact Maps links are free and always on." />
      <CardContent><Show when={q.data}>{(d) => (<div class="space-y-4 text-sm">
        <h3 class="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Foursquare Places API</h3>
        <label class="flex items-start gap-3 rounded-2xl border p-4">
          <input type="checkbox" data-testid="paid-master" checked={d().settings.enabled} onChange={(e) => save({ enabled: e.currentTarget.checked })} class="mt-1" />
          <span><b>Allow paid Foursquare calls</b>
            <span class="block text-xs text-muted-foreground">{d().settings.enabled ? "On: the switched-on features below may make paid calls, within the cap." :
              "Off: no paid calls at all. Places, cities and sites already stored keep working for everyone."}{d().key ? "" : " No Places API key (FOURSQUARE_PLACES_API_KEY) is set."}</span></span>
        </label>
        <div class="grid gap-3 sm:grid-cols-3">
          <For each={FEATURES}>{([k, label, what]) => (
            <label class={`rounded-2xl border p-3 ${d().settings.enabled ? "" : "opacity-60"}`}>
              <span class="flex items-center gap-2 font-medium"><input type="checkbox" checked={d().settings[k]} onChange={(e) => save({ [k]: e.currentTarget.checked })} />{label}</span>
              <span class="mt-1 block text-xs text-muted-foreground">{what}</span>
              <span class="mt-1 block text-[11px] uppercase tracking-wide text-muted-foreground">{d().blocked[k] ?? "may call"}</span>
            </label>)}</For>
        </div>
        <div class="flex flex-wrap items-end gap-4">
          <div><div class="text-xs text-muted-foreground">This month ({d().spend.month})</div>
            <div class="font-display text-2xl font-semibold tabular-nums" data-testid="paid-spend">{usd(d().spend.usd)} <span class="text-sm text-muted-foreground">of {usd(d().settings.cap_usd)}</span></div>
            <div class="text-xs text-muted-foreground tabular-nums">{d().spend.calls.pro} Pro · {d().spend.calls.premium} Premium calls</div></div>
          <form class="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); void save({ cap_usd: Number(cap() || d().settings.cap_usd) }); setCap(""); }}>
            <label class="field-label">Monthly cap ($)<input type="number" min="0" step="1" data-testid="paid-cap" value={cap() || d().settings.cap_usd}
              onInput={(e) => setCap(e.currentTarget.value)} class="field w-28" /></label>
            <Button size="sm" variant="outline" type="submit">Save cap</Button>
          </form>
          <div class="text-xs text-muted-foreground">Stored: {d().stored.places.toLocaleString()} places · {d().stored.discovery_cities.toLocaleString()} cities · {d().stored.sites.toLocaleString()} sites</div>
        </div>
        <h3 class="border-t pt-4 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Google Places API</h3>
        <label class="flex items-start gap-3 rounded-2xl border p-4" data-testid="paid-google">
          <input type="checkbox" data-testid="paid-google-master" checked={d().google.settings.enabled} onChange={(e) => saveGoogle({ enabled: e.currentTarget.checked })} class="mt-1" />
          <span><b>Allow paid Google Places calls</b>
            <span class="block text-xs text-muted-foreground">{d().google.settings.enabled
              ? "On: paid Google features may call, within the cap. None use it yet; this is the gate any future one must pass."
              : "Off: only free calls. Nothing paid is made."}{d().google.key ? "" : " No Places API key (GOOGLE_PLACES_API_KEY) is set."}</span>
            <span class="mt-1 block text-[11px] uppercase tracking-wide text-muted-foreground">{d().google.blocked ?? "may call"}</span></span>
        </label>
        <div class="flex flex-wrap items-end gap-4">
          <div><div class="text-xs text-muted-foreground">Paid this month ({d().google.spend.month})</div>
            <div class="font-display text-2xl font-semibold tabular-nums" data-testid="paid-google-spend">{usd(d().google.spend.usd)} <span class="text-sm text-muted-foreground">of {usd(d().google.settings.cap_usd)}</span></div></div>
          <form class="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); void saveGoogle({ cap_usd: Number(gcap() || d().google.settings.cap_usd) }); setGcap(""); }}>
            <label class="field-label">Monthly cap ($)<input type="number" min="0" step="1" data-testid="paid-google-cap" value={gcap() || d().google.settings.cap_usd}
              onInput={(e) => setGcap(e.currentTarget.value)} class="field w-28" /></label>
            <Button size="sm" variant="outline" type="submit">Save cap</Button>
          </form>
          <div class="text-xs text-muted-foreground tabular-nums">Free ID lookups today: {d().google.free.today.toLocaleString()} of {d().google.free.daily_cap.toLocaleString()} ·
            {` ${d().google.free.stored.toLocaleString()}`} places linked exactly</div>
        </div>
        <p class="border-t pt-4 text-xs text-muted-foreground"><b>Mapbox</b> (commercial): tiles {d().mapbox?.tiles ? "in use" : "not in use"} (see Map tiles) · world search {d().mapbox?.search ? "on" : "off"} ·
          {` ${(d().open?.open_places.mapbox ?? 0).toLocaleString()}`} places named by its permanent geocoding (the ia-places job with --only mapbox, capped by --max-usd).</p>
        <div><div class="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Re-sync stored data</div>
          <p class="mb-2 text-xs text-muted-foreground">Nothing is ever re-fetched on its own. Re-syncing clears what's stored so each item is fetched again, once, when a member needs it, with the switches and the cap still applying.</p>
          <div class="flex flex-wrap gap-2">
            <For each={SCOPES}>{([k, label]) => (
              <button type="button" onClick={() => setPending(k)} disabled={!d().estimates[k].calls}
                class="rounded-full px-3 py-1.5 text-xs ring-1 ring-border hover:bg-muted disabled:opacity-50">{label} · {d().estimates[k].calls.toLocaleString()} · ≈{usd(d().estimates[k].usd)}</button>)}</For>
          </div>
          <Show when={pending()}>{(k) => { const e = () => d().estimates[k()];
            return (
              <div class="mt-3 rounded-xl border border-warn/40 bg-warn/5 p-3 text-xs" data-testid="paid-estimate">
                <p><b>Estimate:</b> {e().calls.toLocaleString()} paid calls ≈ <b>{usd(e().usd)}</b> at this month's rates ({usd(d().spend.usd)} already spent).
                  {e().usd > d().settings.cap_usd - d().spend.usd ? ` That's over this month's remaining cap, so it would spread over about ${e().months_at_cap} months.` : " Within this month's cap."}
                  {d().settings.enabled ? "" : " Paid calls are off, so nothing is re-fetched until you allow them."}</p>
                <div class="mt-2 flex gap-2">
                  <Button size="sm" type="button" onClick={() => resync(k())}>Re-sync for ≈{usd(e().usd)}</Button>
                  <Button size="sm" variant="outline" type="button" onClick={() => setPending(null)}>Cancel</Button>
                </div>
              </div>); }}</Show>
        </div>
      </div>)}</Show>
        <Show when={err()}><p class="mt-2 text-xs text-bad" role="alert">{err()}</p></Show>
      </CardContent></Card>
  );
}

function MapPanel() {
  const qc = useQueryClient();
  const q = useQuery(() => ({ queryKey: ["admin-map"], queryFn: () => get("/api/v1/admin/map") }));
  const [err, setErr] = createSignal("");
  const pick = async (provider: string, mapbox_style?: string) => {
    setErr("");
    try { qc.setQueryData(["admin-map"], await post("/api/v1/admin/map", { provider, ...(mapbox_style ? { mapbox_style } : {}) })); qc.invalidateQueries({ queryKey: ["public-config"] }); }
    catch (e: any) { setErr(`Couldn\'t switch. ${errText(e)}`); }
  };
  const INFO: Record<string, [string, string, string]> = {
    openfreemap: ["OpenFreeMap", "Free hosted vector tiles. No key, no bill, but a third party we depend on.", "always available"],
    protomaps: ["Protomaps on R2", "Our own planet file (~120 GB) in R2, served from internetadventurer.com/tiles/ (byte ranges streamed from R2, nothing public). About $1.80 a month to store; steps down to the free hosted map in minimal mode.", "needs Settings › Map › Protomaps tiles: /tiles/planet.pmtiles"],
    mapbox: ["Mapbox", "Mapbox's vector styles, sharp at every zoom. 200,000 tile requests a month free, then about $0.25 per 1,000.", "needs MAPBOX_PUBLIC_TOKEN"],
  };
  return (
    <Card class="mb-6" data-testid="admin-map"><CardHeader title="Map tiles" subtitle="What every map draws on. If the chosen tiles fail to load, maps fall back to OpenFreeMap automatically." />
      <CardContent><Show when={q.data}>{(d) => (
        <div class="grid gap-3 sm:grid-cols-3" role="radiogroup" aria-label="Map provider">
          <For each={d().providers as string[]}>{(p) => {
            const on = () => d().provider === p, ok = () => (d().available as string[]).includes(p);
            return (
              <button type="button" role="radio" aria-checked={on() ? "true" : "false"} disabled={!ok()} onClick={() => pick(p)}
                class={`rounded-2xl border p-4 text-left text-sm transition ${on() ? "border-primary ring-2 ring-primary/30" : "hover:border-primary/50"} disabled:cursor-not-allowed disabled:opacity-50`}>
                <div class="font-semibold">{INFO[p]?.[0] ?? p}</div>
                <p class="mt-1 text-xs text-muted-foreground">{INFO[p]?.[1]}</p>
                <div class="mt-2 text-[11px] uppercase tracking-wide text-muted-foreground">{on() ? "in use" : ok() ? "available" : INFO[p]?.[2]}</div>
              </button>);
          }}</For>
        </div>)}</Show>
        <Show when={q.data?.provider === "mapbox"}>
          <div class="mt-4" data-testid="mapbox-styles"><div class="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Mapbox style</div>
            <div class="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Mapbox style">
              <For each={q.data!.mapbox_styles as { id: string; label: string }[]}>{(st) => (
                <button type="button" role="radio" aria-checked={q.data!.mapbox_style === st.id ? "true" : "false"} onClick={() => pick("mapbox", st.id)}
                  class={`rounded-full px-3 py-1 text-xs ring-1 ring-border ${q.data!.mapbox_style === st.id ? "bg-primary text-primary-foreground ring-primary" : "hover:bg-muted"}`}>{st.label}</button>)}</For>
            </div>
            <p class="mt-2 text-xs text-muted-foreground">Visitors see the new style on their next page load. If Mapbox can't be reached, maps fall back to OpenFreeMap.</p>
          </div>
        </Show>
        <p class="mt-3 text-xs text-muted-foreground" data-testid="mapbox-geocoding">Mapbox search in ⌘K: {q.data?.geocoding ? "on (temporary geocoding, shown live, never stored; a paid extra, off in light and minimal modes)" : "off · add MAPBOX_SECRET_TOKEN to search places anywhere in the world"}</p>
        <Show when={err()}><p class="mt-2 text-xs text-bad" role="alert">{err()}</p></Show>
      </CardContent></Card>);
}

const MODE_LABEL: Record<string, string> = { normal: "normal", low: "low-cost", minimal: "minimal" };
/** Admin › Costs › Hosting designs: what running on Vercel, keeping Hetzner as the cold standby, failing over to it, or GKE
 * would cost a month, today and at ten times today, with each line. */
function HostingPanel() {
  const q = useQuery(() => ({ queryKey: ["admin-hosting"], queryFn: () => get("/api/v1/admin/costs/hosting"), staleTime: 3_600_000 }));
  const [level, setLevel] = createSignal<"today" | "tenx">("today");
  const [open, setOpen] = createSignal<string | null>(null);
  const usd = (x: number) => `$${x.toFixed(2)}`;
  const ROLE: Record<string, string> = { primary: "Primary (running)", standby: "Secondary (cold standby)", failover: "Secondary, after a failover", option: "Third option" };
  return (
    <Card class="mb-6" data-testid="admin-hosting"><CardHeader title="Hosting designs"
      subtitle="Vercel is the primary; Hetzner Cloud the cold standby (code, no servers, about an hour to stand up); GKE the third way. All three keep the same R2 buckets. List prices, a month, excluding tax." />
      <CardContent><Show when={q.data}>{(d) => (<div class="space-y-3 text-sm">
        <p data-testid="hosting-running">What runs today: <b>{usd(d().running)} a month</b> (Vercel, Neon and R2, plus the standby). This month's real spend is above.</p>
        <div class="flex gap-2 text-xs">
          <For each={[["today", "Today"], ["tenx", "At 10× today"]] as const}>{([v, l]) => (
            <button type="button" aria-pressed={level() === v ? "true" : "false"} class={`rounded-full px-3 py-1.5 font-medium ${level() === v ? "aurora" : "ring-1 ring-border text-muted-foreground hover:bg-muted"}`} onClick={() => setLevel(v)}>{l}</button>)}</For>
        </div>
        <div class="overflow-x-auto rounded-2xl border"><table class="w-full text-xs tabular-nums" data-testid="hosting-designs">
          <thead class="text-muted-foreground"><tr class="text-left"><th class="px-3 py-2 font-medium">Design</th><th class="px-3 py-2 font-medium">Role</th>
            <th class="px-3 py-2 font-medium">Ready in</th><th class="px-3 py-2 text-right font-medium">A month</th></tr></thead>
          <tbody class="divide-y"><For each={d()[level()]}>{(x: any) => (<>
            <tr class="cursor-pointer hover:bg-muted/40" onClick={() => setOpen(open() === x.id ? null : x.id)} data-testid={`hosting-${x.id}`}>
              <td class="px-3 py-1.5"><button type="button" class="text-left font-medium" aria-expanded={open() === x.id ? "true" : "false"}>{x.name}</button><div class="text-muted-foreground">{x.note}</div></td>
              <td class="px-3 py-1.5">{ROLE[x.role]}</td><td class="px-3 py-1.5">{x.ready}</td><td class="px-3 py-1.5 text-right font-semibold">{usd(x.total)}</td></tr>
            <Show when={open() === x.id}><For each={x.lines}>{(l: any) => (
              <tr class="bg-muted/30 text-muted-foreground"><td class="px-6 py-1" colspan={3}>{l.label}</td><td class="px-3 py-1 text-right">{usd(l.usd)}</td></tr>)}</For></Show>
          </>)}</For></tbody>
        </table></div>
        <p class="text-xs text-muted-foreground">Prices read {d().priced}; Hetzner converted from euros at {d().eur_usd}. The reasons, the failover steps and the quarterly drill: <External href={d().docs}>hosting in the operations repository</External>.</p>
      </div>)}</Show></CardContent></Card>
  );
}
/**
 * Admin › Costs: the mode in force and why, spend by provider (real bills + our meters), the forecast, and the guard's
 * settings: the budget, the billing threshold that trips low-cost mode, and the traffic-spike multiplier.
 */
function CostsPanel() {
  const qc = useQueryClient();
  const q = useQuery(() => ({ queryKey: ["admin-costs"], queryFn: () => get("/api/v1/admin/costs"), refetchInterval: 60_000 }));
  const [form, setForm] = createSignal<Record<string, string>>({});
  const [note, setNote] = createSignal("");
  const save = async (b: any) => { try { qc.setQueryData(["admin-costs"], await post("/api/v1/admin/costs", b)); setNote("Saved."); } catch (e: any) { setNote(errText(e)); } };
  const usd = (x: number) => `$${(x ?? 0).toFixed(2)}`;
  const MODES = [["auto", "Automatic (threshold, forecast, spikes, budget)"], ["normal", "Normal"], ["low", "Low cost"], ["minimal", "Minimal"]] as const;
  const what = { normal: "Everything on.", low: "Caches held 12× longer, syncs refresh every 3 days, paid extras (Firecrawl, Google Places, Mapbox, paid Foursquare, new photo lookups) paused, slower game polling.",
    minimal: "Caches held 60× longer, weekly refreshes, no new live races, public pages fall back to the deploy-time snapshot. Signing in, your data and exports still work." } as Record<string, string>;
  const field = (k: string, d: any) => form()[k] ?? String(d);
  const set = (k: string, v: string) => setForm({ ...form(), [k]: v });
  return (
    <Card class="mb-6" data-testid="admin-costs"><CardHeader title="Costs, forecast and low-cost mode"
      subtitle="Real bills (Vercel's billing API) plus our own meters, by provider. Automatic mode switches to low cost the moment spend passes the billing threshold, the month-end forecast passes the budget, or traffic spikes; at the budget, minimal. Vercel's spend limit is the hard stop." />
      <CardContent>
        <Show when={q.data}>{(d) => (<div class="space-y-6">
          <div class="grid gap-5 lg:grid-cols-3">
            <div class="space-y-2 text-sm">
              <div class="text-xs uppercase tracking-wide text-muted-foreground">Mode now</div>
              <div class="font-display text-3xl font-semibold capitalize" data-testid="cost-mode">{MODE_LABEL[d().mode] ?? d().mode}</div>
              <p class="text-xs text-muted-foreground">{d().why}. {what[d().mode]}</p>
              <div class="flex flex-wrap items-center gap-2">
                <select aria-label="Cost mode" class="field field-sm" value={d().settings.mode} onChange={(e) => save({ mode: e.currentTarget.value })}>
                  <For each={MODES}>{([v, l]) => <option value={v}>{l}</option>}</For></select>
                <Show when={d().mode === "normal"}><Button size="sm" variant="outline" data-testid="low-cost-now" onClick={() => save({ mode: "low" })}>Switch to low cost now</Button></Show>
                <Show when={d().trigger === "spike"}><Button size="sm" variant="outline" onClick={() => save({ clear_spike: true })}>Clear the spike hold</Button></Show>
              </div>
            </div>
            <div class="space-y-2 text-sm">
              <div class="text-xs uppercase tracking-wide text-muted-foreground">This month ({d().spend.month})</div>
              <div class="font-display text-3xl font-semibold" data-testid="cost-total">{usd(d().spend.total)} <span class="text-sm text-muted-foreground">of {usd(d().settings.budget)}</span></div>
              <div class="relative h-2 overflow-hidden rounded-full bg-muted"><div class={`h-full rounded-full ${d().spend.total >= d().settings.budget ? "bg-bad" : d().spend.total >= d().settings.threshold ? "bg-warn" : "aurora"}`}
                style={{ width: `${Math.min(100, (100 * d().spend.total) / Math.max(0.01, d().settings.budget))}%` }} />
                <div class="absolute inset-y-0 w-0.5 bg-warn" title="billing threshold" style={{ left: `${Math.min(100, (100 * d().settings.threshold) / Math.max(0.01, d().settings.budget))}%` }} /></div>
              <p class="text-xs text-muted-foreground" data-testid="cost-forecast">Month end {usd(d().spend.forecast.month_end)} · next month {usd(d().spend.forecast.next_month)} · next 12 months {usd(d().spend.forecast.next_12_months)} · if traffic doubled {usd(d().spend.forecast.doubled_traffic_month)}/month. Based on the {d().spend.forecast.basis}.</p>
            </div>
            <form class="space-y-3 text-sm" data-testid="cost-guard" onSubmit={(e) => { e.preventDefault(); const f = form(); save({ budget: f.budget, threshold: f.threshold, spike: f.spike }); setForm({}); }}>
              <div class="text-xs uppercase tracking-wide text-muted-foreground">Guard</div>
              <div class="grid gap-3 sm:grid-cols-3">
                <label class="field-label">Monthly budget ($)<input aria-label="Monthly budget" inputmode="decimal" value={field("budget", d().settings.budget)} onInput={(e) => set("budget", e.currentTarget.value)} class="field w-full" /><span class="text-xs font-normal text-muted-foreground">minimal mode at</span></label>
                <label class="field-label">Billing threshold ($)<input aria-label="Billing threshold" inputmode="decimal" value={field("threshold", d().settings.threshold)} onInput={(e) => set("threshold", e.currentTarget.value)} class="field w-full" /><span class="text-xs font-normal text-muted-foreground">low-cost mode at</span></label>
                <label class="field-label">Traffic spike (×)<input aria-label="Spike multiplier" inputmode="decimal" value={field("spike", d().settings.spike)} onInput={(e) => set("spike", e.currentTarget.value)} class="field w-full" /><span class="text-xs font-normal text-muted-foreground">of the weekly hourly average</span></label>
              </div>
              <p class="text-xs text-muted-foreground">A burst of {n2(d().burst_per_minute)} requests a minute on one server trips low cost at once, before the hourly numbers catch up. Spike holds last 6 hours.</p>
              <Button size="sm" type="submit">Save</Button>
            </form>
          </div>
          <div>
            <div class="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">By provider</div>
            <div class="overflow-x-auto rounded-2xl border"><table class="w-full text-xs tabular-nums" data-testid="cost-providers">
              <thead class="text-muted-foreground"><tr class="text-left"><th class="px-3 py-2 font-medium">Provider</th><th class="px-3 py-2 text-right font-medium">Plan / month</th>
                <th class="px-3 py-2 text-right font-medium">Usage so far</th><th class="px-3 py-2 text-right font-medium">Total so far</th><th class="px-3 py-2 text-right font-medium">Month end</th><th class="px-3 py-2 text-right font-medium">Run rate / month</th></tr></thead>
              <tbody class="divide-y"><For each={d().spend.providers}>{(p: any) => (
                <tr><td class="px-3 py-1.5">{p.name}{p.billed != null ? <span class="ml-1 text-muted-foreground">(billed {usd(p.billed)})</span> : null}
                  <Show when={billingOf(p.id)}>{(u) => <External href={u()} class="ml-2">billing</External>}</Show></td>
                  <td class="px-3 py-1.5 text-right">$<input aria-label={`${p.name} plan per month`} inputmode="decimal" value={field(`fixed.${p.id}`, p.fixed)} onInput={(e) => set(`fixed.${p.id}`, e.currentTarget.value)}
                    onBlur={(e) => { if (e.currentTarget.value !== String(p.fixed)) save({ fixed: { [p.id]: e.currentTarget.value } }); }} class="field field-sm w-16 text-right" /></td>
                  <td class="px-3 py-1.5 text-right">{usd(p.metered)}</td><td class="px-3 py-1.5 text-right">{usd(p.mtd)}</td><td class="px-3 py-1.5 text-right">{usd(p.month_end)}</td><td class="px-3 py-1.5 text-right">{usd(p.monthly_run_rate)}</td></tr>)}</For></tbody>
            </table></div>
            <p class="mt-1.5 text-xs text-muted-foreground">Meter this month: {n2(d().spend.usage.requests)} requests · {d().spend.usage.cpu_hours} CPU hours · {n2(d().spend.usage.emails)} emails · {n2(d().spend.usage.firecrawl_credits)} Firecrawl credits · {n2(d().spend.usage.snapshot_hits)} snapshot and {n2(d().spend.usage.offline_hits)} offline-cache answers.
              {" "}<a class="underline" href="https://vercel.com/docs/spend-management" target="_blank" rel="noopener">Set Vercel's hard spend limit →</a></p>
          </div>
          <Show when={note()}><p class="text-xs text-muted-foreground" role="status">{note()}</p></Show>
        </div>)}</Show>
      </CardContent></Card>
  );
}

/** Where each dataset shows up on the site, and who provides it (Admin › Data links both ways). */
const USED_ON: Record<string, [string, string]> = { admin1: ["/atlas", "Atlas"], countries: ["/atlas", "Atlas"], regions: ["/atlas", "Atlas"],
  collections: ["/wonders", "Wonders"], globe: ["/", "the home globe"], wikidata: ["/wonders", "Wonders"], nominatim: ["/explore", "Explore map"],
  open: ["/explore", "Explore map"], foursquare_paid: ["/explore", "Explore map"], tiles: ["/explore", "every map"], backups: ["/administration/backups", "Backups"],
  offline: ["/", "every page, when the database is down"], foursquare: ["/checkins", "Checkins"] };
const SOURCE_OF: Record<string, string> = { wikidata: "wikidata", nominatim: "openstreetmap", open: "overture", foursquare_paid: "foursquare", tiles: "protomaps",
  backups: "cloudflare", offline: "cloudflare", foursquare: "foursquare", fsq_os: "foursquare", admin1: "geoboundaries", regions: "geoboundaries", collections: "wikidata" };

/** Admin › Data: everything Internet Adventurer depends on, how fresh it is, and a refresh for each. */
function DataPanel() {
  const qc = useQueryClient();
  const q = useQuery(() => ({ queryKey: ["admin-data"], queryFn: () => get("/api/v1/admin/data") }));
  const [note, setNote] = createSignal("");
  const ago = (t: number | null | undefined) => {
    if (!t) return "never";
    const d = Math.floor((Date.now() / 1000 - t) / 86400);
    return d < 1 ? "today" : d === 1 ? "yesterday" : d < 60 ? `${d} days ago` : `${Math.round(d / 30)} months ago`;
  };
  const refresh = async (id: string) => {
    try { const r = await post("/api/v1/admin/data/refresh", { id }); qc.setQueryData(["admin-data"], r); setNote(r.message); }
    catch (e: any) { setNote(errText(e)); }
  };
  const TONE: Record<string, string> = { fresh: "text-ok", live: "text-ok", due: "text-warn", stale: "text-bad", unknown: "text-muted-foreground", off: "text-muted-foreground" };
  const GROUPS = [["bundled", "Shipped with the app"], ["database", "Refreshed by the app"], ["hosted", "Hosted copies"], ["live", "Live sources"]] as const;
  return (
    <Card class="mb-6" data-testid="admin-data"><CardHeader title="Data we depend on"
      subtitle="Every dataset and source behind Internet Adventurer: when it was last refreshed, how long it should keep, and a way to bring it up to date. The same list is `ia data` on the command line." />
      <CardContent><Show when={q.data}>{(d) => (<div class="space-y-4 text-sm">
        <Show when={d().offline.offline}><p class="rounded-xl bg-warn/10 px-3 py-2 text-warn">Offline mode is on: the database isn't answering, so pages are served from the offline cache and changes are paused.</p></Show>
        <For each={GROUPS}>{([g, label]) => (
          <div><div class="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</div>
            <div class="divide-y rounded-2xl border text-xs">
              <For each={d().items.filter((i: any) => i.group === g)}>{(i: any) => (
                <div class="flex flex-wrap items-center justify-between gap-2 px-3 py-2" data-testid={`data-${i.id}`}>
                  <div class="min-w-0">
                    <div class="font-medium text-foreground">{i.name}</div>
                    <div class="text-muted-foreground">{i.source}{i.detail ? ` · ${i.detail}` : ""}{i.upstream_version ? ` · latest upstream ${i.upstream_version}` : ""}</div>
                    <div class="text-muted-foreground"><code>{i.how}</code>
                      <Show when={i.content}><Link to={"/administration/content" as any} hash={i.content} class="ml-2 text-primary hover:underline" data-testid={`data-edit-${i.id}`}>Edit in Content</Link></Show></div>
                    <div class="mt-0.5 flex flex-wrap gap-x-3 text-muted-foreground">
                      <Show when={USED_ON[i.id]}>{(u) => <span>Used on <Link to={u()[0] as any} class="text-primary hover:underline">{u()[1]}</Link></span>}</Show>
                      <Show when={PARTIES[SOURCE_OF[i.id]]}>{(pt) => <External href={pt().console ?? pt().site}>{pt().name}</External>}</Show></div>
                  </div>
                  <div class="flex items-center gap-2 tabular-nums">
                    <span class={`font-medium capitalize ${TONE[i.status]}`}>{i.status}</span>
                    <span class="text-muted-foreground">{i.group === "live" ? "live" : ago(i.updated)}{i.cadence_days ? ` · keeps ${i.cadence_days}d` : ""}</span>
                    <Show when={i.action}><Button size="sm" variant="outline" type="button" onClick={() => refresh(i.id)}>{i.action.label}</Button></Show>
                  </div>
                </div>)}</For>
            </div></div>)}</For>
        <Show when={note()}><p class="text-xs text-muted-foreground" role="status" data-testid="data-note">{note()}</p></Show>
      </div>)}</Show></CardContent></Card>
  );
}

/** Admin › Operations › Ops tokens: personal tokens for the `ia` command line (shown once, then only a hash is kept). */
function OpsTokensPanel() {
  const qc = useQueryClient();
  const q = useQuery(() => ({ queryKey: ["admin-tokens"], queryFn: () => get("/api/v1/admin/tokens") }));
  const [name, setName] = createSignal("");
  const [fresh, setFresh] = createSignal<string | null>(null);
  const create = async () => { const t = await post("/api/v1/admin/tokens", { name: name() || "ia CLI" }); setFresh(t.token); setName(""); qc.invalidateQueries({ queryKey: ["admin-tokens"] }); };
  const revoke = async (id: string) => { qc.setQueryData(["admin-tokens"], await post(`/api/v1/admin/tokens/${id}/revoke`, {})); };
  return (
    <Card class="mb-6" data-testid="admin-tokens"><CardHeader title="Ops tokens for the ia command line"
      subtitle="`ia` runs the operational tasks from a terminal (status, costs, data refresh, members, backups, deploy). A token acts as you on the admin API only. Install: npm install in the repo, then npx ia login (or mise run ia -- login)." />
      <CardContent class="space-y-3 text-sm">
        <form class="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); void create(); }}>
          <input aria-label="Token name" placeholder="Name, e.g. MacBook" value={name()} onInput={(e) => setName(e.currentTarget.value)} class="field field-sm" />
          <Button size="sm" type="submit">Create token</Button>
        </form>
        <Show when={fresh()}>{(t) => <p class="break-all rounded-xl bg-ok/10 px-3 py-2 text-xs" data-testid="token-once">Copy it now, it won't be shown again: <code>{t()}</code> · then run <code>ia login</code></p>}</Show>
        <div class="divide-y rounded-2xl border text-xs">
          <For each={q.data?.tokens ?? []} fallback={<p class="px-3 py-2 text-muted-foreground">No tokens yet.</p>}>{(t: any) => (
            <div class="flex items-center justify-between px-3 py-1.5"><span>{t.name}</span>
              <span class="flex items-center gap-2 text-muted-foreground">created {date(t.created)} · {t.last_used ? `used ${date(t.last_used)}` : "never used"}
                <Button size="sm" variant="outline" type="button" onClick={() => revoke(t.id)}>Revoke</Button></span></div>)}</For>
        </div>
      </CardContent></Card>
  );
}

// ---------------------------------------------------------------------------------------------- overview ---
const ADMIN_TABS = ADMIN_SECTIONS.map((s) => [s.id, s.label] as const);

/** The landing: who's waiting (approve in one tap), the vital signs, spend and mode, and what needs attention. */
function Overview(props: { users: any[]; decide: (id: string, status: "approved" | "rejected") => void; busy: boolean; mail?: any }) {
  const qc = useQueryClient();
  const an = useQuery(() => ({ queryKey: ["admin-analytics", 7], queryFn: () => get("/api/v1/admin/analytics", { days: 7 }), staleTime: 60_000 }));
  const costs = useQuery(() => ({ queryKey: ["admin-costs"], queryFn: () => get("/api/v1/admin/costs"), staleTime: 60_000 }));
  const vc = useQuery(() => ({ queryKey: ["admin-vercel"], queryFn: () => get("/api/v1/admin/vercel"), staleTime: 60_000 }));
  const arch = useQuery(() => ({ queryKey: ["admin-archive"], queryFn: () => get("/api/v1/admin/archive"), staleTime: 60_000 }));
  const pending = () => props.users.filter((u: any) => u.status === "pending");
  const [allArmed, setAllArmed] = createSignal(false);
  const approveAll = () => { for (const u of pending()) props.decide(u.id, "approved"); setAllArmed(false); };
  const setMode = async (mode: string) => qc.setQueryData(["admin-costs"], await post("/api/v1/admin/costs", { mode }));
  const usd = (x: number) => `$${(x ?? 0).toFixed(2)}`;
  const setup = useQuery(() => ({ queryKey: ["admin-setup"], queryFn: () => get("/api/v1/admin/setup"), staleTime: 300_000 }));
  const alerts = () => {
    const out: { text: string; to: string }[] = [];
    if (setup.data?.remaining) out.push({ text: `${setup.data.remaining} setup step${setup.data.remaining === 1 ? "" : "s"} still open: ${setup.data.steps.filter((s: any) => s.status === "todo").map((s: any) => s.title).join(", ")}`, to: "/administration/setup" });
    if (props.mail && !props.mail.configured) out.push({ text: "Email isn't configured: approvals aren't emailed", to: "/administration/members" });
    const failing = props.users.filter((u: any) => ["error", "auth_error"].includes(u.sync_state)).length;
    if (failing) out.push({ text: `${failing} member sync${failing === 1 ? "" : "s"} failing`, to: "/administration/operations" });
    if (arch.data && !arch.data.configured) out.push({ text: "Object storage isn't connected: no backups", to: "/administration/backups" });
    if (arch.data?.job?.error && !String(arch.data.job.error).startsWith("Stopped")) out.push({ text: `Last backup failed: ${arch.data.job.error}`.slice(0, 120), to: "/administration/backups" });
    const dep = Array.isArray(vc.data?.deployments) ? vc.data.deployments.find((d: any) => d.target === "production") : null;
    if (dep && dep.state === "ERROR") out.push({ text: `Latest production build failed (${dep.sha})`, to: "/administration/operations" });
    const missing = vc.data?.env?.missing ?? [];
    if (missing.length) out.push({ text: `Missing in Vercel: ${missing.map((m: any) => m.name).join(", ")}`, to: "/administration/operations" });
    if ((an.data?.errors?.last_24h ?? []).length) out.push({ text: `${an.data.errors.last_24h.reduce((a: number, e: any) => a + e.n, 0)} server errors in the last 24 hours`, to: "/administration/analytics" });
    if (costs.data && costs.data.mode !== "normal") out.push({ text: `Site is in ${MODE_LABEL[costs.data.mode] ?? costs.data.mode} mode: ${costs.data.why}`, to: "/administration/costs" });
    return out;
  };
  const Tile = (p: { label: string; value: any; sub?: string; to: string }) => (
    <Link to={p.to as any} class="rounded-3xl border bg-card p-4 transition hover:border-primary/40">
      <div class="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{p.label}</div>
      <div class="mt-1 font-display text-3xl font-semibold tabular-nums">{p.value ?? "–"}</div>
      <Show when={p.sub}><div class="text-xs text-muted-foreground">{p.sub}</div></Show>
    </Link>);
  return (
    <div class="space-y-6" data-testid="admin-overview">
      <nav class="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground" aria-label="Jump to" data-testid="admin-jump">
        <span>On the site: <Link to="/" class="text-primary hover:underline">Home</Link> · <Link to="/community" class="text-primary hover:underline">Community</Link> · <Link to="/explore" class="text-primary hover:underline">Explore</Link> · <Link to="/built-with" class="text-primary hover:underline">Built with</Link></span>
        <span>Consoles: <For each={["vercel", "neon", "cloudflare", "resend", "foursquare", "github"]}>{(k, i) => <>{i() ? " · " : ""}<External href={PARTIES[k].console!}>{PARTIES[k].name}</External></>}</For></span>
      </nav>
      <div class="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Tile label="Waiting" value={pending().length} sub="sign-up requests" to="/administration/members" />
        <Tile label="Members" value={an.data?.members.approved} sub={an.data ? `${an.data.members.new_7d} new this week` : undefined} to="/administration/members" />
        <Tile label="Active, 7 days" value={an.data?.members.active_7d} sub={an.data ? `${an.data.members.active_30d} in 30 days` : undefined} to="/administration/analytics" />
        <Tile label="Page views, 7 days" value={an.data ? n2(an.data.totals.views) : undefined} sub="anonymous counts" to="/administration/analytics" />
        <Tile label="Spend this month" value={costs.data ? usd(costs.data.spend.total) : undefined} sub={costs.data ? `of ${usd(costs.data.settings.budget)} · ${costs.data.mode} mode` : undefined} to="/administration/costs" />
      </div>
      <div class="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <Card data-testid="quick-approve"><CardHeader title={<><Users class="mr-1.5 inline h-4 w-4" />Sign-up requests</>}
          subtitle="Approve or deny in one tap; each decision is emailed." />
          <CardContent>
            <Show when={pending().length} fallback={<p class="py-4 text-sm text-muted-foreground"><Check class="mr-1 inline h-4 w-4 text-ok" />No one is waiting.</p>}>
              <div class="divide-y text-sm">
                <For each={pending().slice(0, 8)}>{(u: any) => (
                  <div class="flex items-center gap-3 py-2.5" data-testid={`quick-${u.handle}`}>
                    <Show when={u.photo} fallback={<div class="h-8 w-8 rounded-full bg-muted" />}><img src={u.photo} alt="" class="h-8 w-8 rounded-full" referrerpolicy="no-referrer" /></Show>
                    <div class="min-w-0 flex-1"><div class="truncate font-medium">{u.name} <span class="text-muted-foreground">@{u.handle}</span></div>
                      <div class="truncate text-xs text-muted-foreground">{[u.home_city, `asked ${date(u.created_at)}`].filter(Boolean).join(" · ")}</div></div>
                    <Button size="sm" disabled={props.busy} onClick={() => props.decide(u.id, "approved")}><Check class="h-4 w-4" />Approve</Button>
                    <Button size="sm" variant="outline" disabled={props.busy} onClick={() => props.decide(u.id, "rejected")} aria-label={`Deny ${u.name}`}><X class="h-4 w-4" /></Button>
                  </div>)}</For>
              </div>
              <div class="mt-3 flex flex-wrap items-center gap-2">
                <Show when={pending().length > 1}>
                  <Show when={allArmed()} fallback={<Button size="sm" variant="outline" onClick={() => setAllArmed(true)}><CheckCheck class="h-4 w-4" />Approve all {pending().length}…</Button>}>
                    <Button size="sm" onClick={approveAll}>Yes, approve and email all {pending().length}</Button>
                    <Button size="sm" variant="ghost" onClick={() => setAllArmed(false)}>Cancel</Button></Show>
                </Show>
                <Link to={"/administration/members" as any} class="ml-auto text-xs text-primary underline">All members →</Link>
              </div>
            </Show>
          </CardContent></Card>
        <div class="space-y-6">
          <Card data-testid="quick-cost"><CardHeader title="Cost mode" subtitle={costs.data ? `${usd(costs.data.spend.total)} of ${usd(costs.data.settings.budget)} · projected ${usd(costs.data.spend.projected)}` : "Spend vs budget"} />
            <CardContent>
              <Show when={costs.data}>{(c) => <>
                <div class="h-2 overflow-hidden rounded-full bg-muted"><div class={`h-full rounded-full ${c().spend.total >= c().settings.budget ? "bg-bad" : c().spend.total >= 0.8 * c().settings.budget ? "bg-warn" : "aurora"}`}
                  style={{ width: `${Math.min(100, (100 * c().spend.total) / Math.max(0.01, c().settings.budget))}%` }} /></div>
                <div class="mt-3 flex flex-wrap gap-1.5" role="radiogroup" aria-label="Cost mode">
                  <For each={["auto", "normal", "low", "minimal"]}>{(m) => (
                    <button type="button" role="radio" aria-checked={c().settings.mode === m ? "true" : "false"} onClick={() => setMode(m)}
                      class={`rounded-full px-3 py-1 text-xs capitalize ring-1 ring-border ${c().settings.mode === m ? "bg-primary text-primary-foreground ring-primary" : "hover:bg-muted"}`}>{m === "auto" ? "Automatic" : m === "low" ? "Low cost" : m}</button>)}</For>
                </div>
                <p class="mt-2 text-xs text-muted-foreground">Now <b>{MODE_LABEL[c().mode] ?? c().mode}</b>: {c().why}.</p>
              </>}</Show>
            </CardContent></Card>
          <Card data-testid="admin-alerts"><CardHeader title={<><AlertTriangle class="mr-1.5 inline h-4 w-4" />Needs attention</>} />
            <CardContent>
              <Show when={alerts().length} fallback={<p class="text-sm text-muted-foreground"><Check class="mr-1 inline h-4 w-4 text-ok" />All clear.</p>}>
                <ul class="space-y-1.5 text-sm"><For each={alerts()}>{(a) => (
                  <li><Link to={a.to as any} class="flex items-start gap-2 hover:text-primary"><ArrowRight class="mt-0.5 h-3.5 w-3.5 shrink-0" />{a.text}</Link></li>)}</For></ul>
              </Show>
            </CardContent></Card>
        </div>
      </div>
      <div class="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <For each={ADMIN_TABS.slice(1)}>{([id, label]) => (
          <Link to={`/administration/${id}` as any} class="flex items-center justify-between rounded-xl border bg-card px-3 py-2.5 text-sm hover:border-primary/40">{label}<ArrowRight class="h-3.5 w-3.5 text-muted-foreground" /></Link>)}</For>
      </div>
    </div>);
}

// --------------------------------------------------------------------------------------------- analytics ---
function AnalyticsPanel() {
  const [days, setDays] = createSignal(30);
  const q = useQuery(() => ({ queryKey: ["admin-analytics", days()], queryFn: () => get("/api/v1/admin/analytics", { days: days() }), staleTime: 60_000 }));
  const bar = (v: number, max: number) => `${Math.max(2, (100 * v) / Math.max(1, max))}%`;
  return (
    <div class="space-y-6" data-testid="admin-analytics">
      <div class="flex items-center gap-2 text-sm"><span class="text-muted-foreground">Period</span>
        <For each={[7, 30, 90]}>{(d) => <button type="button" onClick={() => setDays(d)} aria-pressed={days() === d ? "true" : "false"}
          class={`rounded-full px-3 py-1 ring-1 ring-border ${days() === d ? "bg-primary text-primary-foreground ring-primary" : "hover:bg-muted"}`}>{d} days</button>}</For>
        <span class="ml-auto text-xs text-muted-foreground">Anonymous counts: no IPs, no user ids, no cookies; Do Not Track and GPC aren't counted.</span>
      </div>
      <Show when={q.data}>{(d) => <>
        <div class="grid grid-cols-2 gap-3 lg:grid-cols-6">
          <For each={[["Members", d().members.approved], ["Waiting", d().members.pending], ["Public pages", d().members.public], ["Active 7 d", d().members.active_7d],
            ["Active 30 d", d().members.active_30d], ["Checkins synced", n2(d().synced.checkins)]] as const}>{([l, v]) => (
            <div class="rounded-3xl border bg-card p-4"><div class="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{l}</div>
              <div class="mt-1 font-display text-2xl font-semibold tabular-nums">{v}</div></div>)}</For>
        </div>
        <div class="grid gap-6 lg:grid-cols-2">
          <Card><CardHeader title={<><Activity class="mr-1.5 inline h-4 w-4" />Page views a day</>} subtitle="Members (dark) and visitors (light)" />
            <CardContent>
              <Show when={d().daily.length} fallback={<p class="text-sm text-muted-foreground">No page views counted yet.</p>}>
                <div class="flex h-36 items-end gap-0.5" data-testid="daily-views">
                  <For each={d().daily}>{(x: any) => {
                    const max = Math.max(...d().daily.map((y: any) => y.members + y.visitors), 1);
                    return (<div class="flex flex-1 flex-col justify-end" title={`${x.day}: ${x.members} members, ${x.visitors} visitors`}>
                      <div class="rounded-t bg-primary/30" style={{ height: `${(100 * x.visitors) / max}%` }} />
                      <div class="bg-primary" style={{ height: `${(100 * x.members) / max}%` }} /></div>);
                  }}</For>
                </div>
              </Show>
            </CardContent></Card>
          <Card><CardHeader title="Sign-ups a week" subtitle="Last 26 weeks" />
            <CardContent>
              <div class="flex h-36 items-end gap-1">
                <For each={d().signups}>{(w: any) => {
                  const max = Math.max(...d().signups.map((y: any) => y.n), 1);
                  return <div class="flex-1 rounded-t bg-mint" style={{ height: bar(w.n, max) }} title={`Week of ${w.week}: ${w.n}`} />;
                }}</For>
              </div>
              <p class="mt-2 text-xs text-muted-foreground">{d().members.new_30d} in the last 30 days, {d().members.new_7d} this week.</p>
            </CardContent></Card>
        </div>
        <div class="grid gap-6 lg:grid-cols-2">
          <Card data-testid="top-pages"><CardHeader title="Most viewed pages" />
            <CardContent>
              <Show when={d().pages.length} fallback={<p class="text-sm text-muted-foreground">No page views counted yet.</p>}>
                <div class="space-y-1.5 text-sm">
                  <For each={d().pages.slice(0, 12)}>{(p: any) => (
                    <div><div class="flex justify-between"><span class="font-mono text-xs">{p.page}</span><span class="tabular-nums text-muted-foreground">{n2(p.views)}</span></div>
                      <div class="mt-0.5 h-1.5 rounded-full bg-muted"><div class="h-full rounded-full aurora" style={{ width: bar(p.views, d().pages[0].views) }} /></div></div>)}</For>
                </div>
              </Show>
            </CardContent></Card>
          <Card data-testid="top-flows"><CardHeader title="Most common flows" subtitle="Page → next page, in the same tab" />
            <CardContent>
              <Show when={d().flows.length} fallback={<p class="text-sm text-muted-foreground">No flows yet: they appear as people move between pages.</p>}>
                <ol class="space-y-1.5 text-sm">
                  <For each={d().flows.slice(0, 12)}>{(f: any) => (
                    <li class="flex items-center gap-2"><span class="font-mono text-xs">{f.from}</span><ArrowRight class="h-3 w-3 text-muted-foreground" />
                      <span class="font-mono text-xs">{f.to}</span><span class="ml-auto tabular-nums text-muted-foreground">{n2(f.n)}</span></li>)}</For>
                </ol>
              </Show>
            </CardContent></Card>
        </div>
        <Card data-testid="runtime-errors"><CardHeader title={<><AlertTriangle class="mr-1.5 inline h-4 w-4" />Server errors and slow routes</>}
          subtitle="Recorded by the app itself: 5xx answers and requests slower than 2 seconds, by API route" />
          <CardContent class="grid gap-6 lg:grid-cols-2">
            <div><div class="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Errors, last 24 hours</div>
              <Show when={d().errors.last_24h.length} fallback={<p class="text-sm text-muted-foreground"><Check class="mr-1 inline h-4 w-4 text-ok" />None.</p>}>
                <For each={d().errors.last_24h}>{(e: any) => <div class="flex justify-between text-sm"><span class="font-mono text-xs">{e.route}</span><span class="text-bad">{e.status} × {e.n}</span></div>}</For>
              </Show></div>
            <div><div class="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Slow routes, this period</div>
              <Show when={d().slow.length} fallback={<p class="text-sm text-muted-foreground"><Check class="mr-1 inline h-4 w-4 text-ok" />None over 2 s.</p>}>
                <For each={d().slow.slice(0, 10)}>{(e: any) => <div class="flex justify-between text-sm"><span class="font-mono text-xs">{e.route}</span><span class="text-warn">× {e.n}</span></div>}</For>
              </Show></div>
          </CardContent></Card>
      </>}</Show>
    </div>);
}

// ------------------------------------------------------------------------------------- operations: Vercel ---
function VercelPanel() {
  const qc = useQueryClient();
  const q = useQuery(() => ({ queryKey: ["admin-vercel"], queryFn: () => get("/api/v1/admin/vercel"), staleTime: 60_000 }));
  const refresh = async () => qc.setQueryData(["admin-vercel"], await get("/api/v1/admin/vercel", { force: 1 }));
  const ago = (t: number) => { const m = Math.round((Date.now() - t) / 60000); return m < 60 ? `${m} min ago` : m < 2880 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`; };
  const tone = (s: string) => (s === "READY" ? "ok" : s === "ERROR" || s === "CANCELED" ? "bad" : "warn") as any;
  return (
    <Card class="mb-6" data-testid="admin-vercel"><CardHeader title={<><Rocket class="mr-1.5 inline h-4 w-4" />Builds, domains & environments</>}
      subtitle={<>From Vercel{q.data?.commit ? <> · running <span class="font-mono">{q.data.commit}</span> in {q.data.environment}</> : null}
        <Show when={q.data?.configured}> · <button type="button" class="underline" onClick={refresh}>refresh</button></Show></>} />
      <CardContent><Show when={q.data}>{(d) => (
        <Show when={d().configured} fallback={
          <p class="rounded-xl bg-muted p-3 text-sm">Add a read-only <code>VERCEL_API_TOKEN</code> in Vercel to see builds, domains and environments here (the team is found from the token)
            (missing: {d().missing.join(", ")}). Variable values are never read, only their names.</p>}>
          <div class="grid gap-6 lg:grid-cols-[1.5fr_1fr]">
            <div><div class="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Recent builds</div>
              <Show when={Array.isArray(d().deployments)} fallback={<p class="text-sm text-bad">Couldn't read deployments: {d().deployments?.error}</p>}>
                <div class="divide-y text-sm">
                  <For each={d().deployments}>{(x: any) => (
                    <div class="flex items-center gap-2 py-2">
                      <Badge variant={tone(x.state)}>{String(x.state).toLowerCase()}</Badge>
                      <div class="min-w-0 flex-1"><div class="truncate">{x.commit ?? x.url}</div>
                        <div class="text-xs text-muted-foreground">{[x.target, x.branch, x.sha, ago(x.created), x.build_s != null ? `${x.build_s}s build` : null].filter(Boolean).join(" · ")}</div></div>
                      <Show when={x.inspector}><a href={x.inspector} target="_blank" rel="noopener" class="text-muted-foreground hover:text-primary" aria-label="Open in Vercel"><ExternalLink class="h-4 w-4" /></a></Show>
                    </div>)}</For>
                </div>
              </Show></div>
            <div class="space-y-5">
              <div><div class="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Domains</div>
                <Show when={Array.isArray(d().domains)} fallback={<p class="text-sm text-bad">Couldn't read domains: {d().domains?.error}</p>}>
                  <For each={d().domains}>{(x: any) => (
                    <div class="flex items-center gap-2 py-1 text-sm"><Globe class="h-3.5 w-3.5 text-muted-foreground" /><span class="flex-1 truncate">{x.name}{x.redirect ? ` → ${x.redirect}` : ""}</span>
                      <Badge variant={x.verified && x.configured !== false ? "ok" : "warn"}>{!x.verified ? "unverified" : x.configured === false ? "DNS needs fixing" : "ok"}</Badge></div>)}</For>
                </Show></div>
              <div><div class="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Environments</div>
                <Show when={d().env && !d().env.error} fallback={<p class="text-sm text-bad">Couldn't read environments: {d().env?.error}</p>}>
                  <For each={["production", "preview", "development"]}>{(t) => (
                    <details class="py-1 text-sm"><summary class="cursor-pointer capitalize">{t} <span class="text-muted-foreground">· {d().env.names[t]?.length ?? 0} variables</span></summary>
                      <p class="mt-1 break-words font-mono text-[11px] text-muted-foreground">{(d().env.names[t] ?? []).join(" · ") || "none"}</p></details>)}</For>
                  <Show when={d().env.missing.length} fallback={<p class="mt-1 text-xs text-ok"><Check class="mr-1 inline h-3.5 w-3.5" />Every required variable is set in Production.</p>}>
                    <ul class="mt-2 space-y-0.5 text-xs text-warn"><For each={d().env.missing}>{(m: any) => <li>Missing <code>{m.name}</code>: needed for {m.why}</li>}</For></ul></Show>
                </Show></div>
            </div>
          </div>
        </Show>)}</Show></CardContent></Card>);
}

/** "On this page": a jump list of a section's panels (from each card's title), shown when a section has three or more,
 * so long sections like Operations or Data read as a page with parts instead of a column of cards. */
function OnThisPage(props: { root: () => HTMLElement | undefined; tab: string }) {
  const [items, setItems] = createSignal<{ id: string; title: string }[]>([]);
  createEffect(() => props.tab, () => {
    let ob: MutationObserver | undefined;
    const scan = () => {
      const root = props.root(); if (!root) return;
      const found: { id: string; title: string }[] = [];
      [...root.querySelectorAll<HTMLElement>(":scope > *")].forEach((el, i) => {
        const h = el.querySelector("h3"); const title = h?.textContent?.trim();
        if (!h || !title) return;
        el.id ||= `panel-${props.tab}-${i}`;
        el.classList.add("scroll-mt-6");
        found.push({ id: el.id, title });
      });
      setItems(found);
    };
    queueMicrotask(() => { scan(); const root = props.root(); if (root) { ob = new MutationObserver(scan); ob.observe(root, { childList: true }); } });
    return () => ob?.disconnect();
  });
  return (
    <Show when={items().length >= 3}>
      <nav aria-label="On this page" class="mb-6 flex flex-wrap gap-2 text-sm" data-testid="admin-on-this-page">
        <For each={items()}>{(i) => <a href={`#${i.id}`} class="rounded-full px-3 py-1 ring-1 ring-border hover:bg-muted">{i.title}</a>}</For>
      </nav>
    </Show>
  );
}
