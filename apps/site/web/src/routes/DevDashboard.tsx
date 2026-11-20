/**
 * The developer dashboard, in the platform section.
 * - /platform/dashboard: your apps, as a list, each with its state and what to do next.
 * - /platform/dashboard/new: the new-app wizard (name, then the listing, then OAuth), ending on the app's credentials.
 * - /platform/dashboard/apps/$id: one app, with breadcrumbs back to the dashboard and tabs: Overview (state and review),
 *   Credentials (client id, client secret, personal keys), Webhooks (signing secret, test, deliveries), Usage, Settings.
 * Every new secret opens in a dialog with a one-click copy and a plain "only time you'll see it" warning.
 * Server: features/extapi.ts (apps, keys, usage, review) and webhooks.ts.
 */
import { useQuery, useQueryClient } from "@tanstack/solid-query";
import { createMemo, createSignal, For, Match, Show, Switch } from "solid-js";
import { Link, useNavigate, useParams, useSearch } from "@tanstack/solid-router";
import { ArrowRight, BadgeCheck, Check, ChevronRight, Eye, Plus } from "@lucide/solid";
import { del, errText, get, post, put } from "~/lib/api";
import { useSession } from "~/lib/session";
import { cn, date } from "~/lib/utils";
import { Card, CardContent, CardHeader } from "~/components/ui/card";
import { Button } from "~/components/ui/button";
import { Field, Input, Textarea } from "~/components/ui/input";
import { Badge } from "~/components/ui/badge";
import { Stat } from "~/components/Stat";
import { Outcome, Sure } from "~/features/social/people";
import { Code, CopyButton } from "~/features/platform/code";
import { AppLogo, UsageView } from "~/features/platform/parts";
import { SecretDialog, type Secret } from "~/features/platform/secret";
import { GUIDELINES_VERSION, P, PlatformPage } from "~/features/platform/shell";

const STATE: Record<string, { label: string; tone: "outline" | "warn" | "ok" | "bad"; what: string }> = {
  development: { label: "In development", tone: "outline", what: "Only you can connect it. Personal keys work. Request review when it's ready for other members." },
  review: { label: "Waiting for review", tone: "warn", what: "We're checking the listing, privacy policy and terms. You can keep using it yourself, or withdraw the request to change things." },
  approved: { label: "Approved", tone: "ok", what: "Any member can connect it. You can list it in the gallery." },
  rejected: { label: "Changes needed", tone: "bad", what: "Fix what the reviewer's note says, then request review again." },
  suspended: { label: "Suspended", tone: "bad", what: "It can't be used until we restore it. Write to us if you think this is a mistake." },
};
const useApps = () => useQuery(() => ({ queryKey: ["developer-apps"], queryFn: () => get<any>("/api/v1/developer/apps") }));
const SignIn = () => (
  <Card><CardContent class="pt-5 text-sm">Sign in to create and manage apps. Reading open data needs no account. <Link to="/authentication/login" class="text-primary hover:underline">Sign in</Link></CardContent></Card>
);

// ---------------------------------------------------------------------------------------------------- the app list
export function Dashboard() {
  const ses = useSession();
  const q = useApps();
  return (
    <PlatformPage testid="dev-dashboard" title="Your apps" crumbs={[{ to: P.dashboard, label: "Dashboard" }]} nav={false}
      subtitle="Every app you've made: its state, who's connected and what to do next."
      actions={<Link to={P.newApp as any} data-testid="app-new" class="inline-flex h-10 items-center gap-2 rounded-full border border-white/25 bg-white/10 px-5 text-sm font-semibold text-white hover:bg-white/15"><Plus class="h-4 w-4" />New app</Link>}>
      <Show when={ses.data?.user} fallback={<SignIn />}>
        <div class="space-y-4" data-testid="developer-apps">
          <Show when={q.error}><p role="alert" class="text-sm text-bad">{errText(q.error)}</p></Show>
          <Show when={q.isSuccess && !q.data.apps.length}>
            <Card class="p-8 text-center"><h2 class="font-display text-2xl font-semibold">Create your first app</h2>
              <p class="mx-auto mt-2 max-w-xl text-sm text-muted-foreground">A short wizard: a name, then what members will see, then where to send them back. You can use it with your own account straight away.</p>
              <Link to={P.newApp as any} class="mt-5 inline-flex h-10 items-center gap-2 rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground">New app <ArrowRight class="h-4 w-4" /></Link></Card>
          </Show>
          <ul class="space-y-3">
            <For each={q.data?.apps ?? []}>{(a: any) => (
              <li><Link to="/platform/dashboard/apps/$id" params={{ id: a.id }} data-testid="dashboard-app"
                class="flex flex-wrap items-center gap-4 rounded-3xl border bg-card p-4 transition hover:border-primary/50">
                <AppLogo app={a} />
                <div class="min-w-0 flex-1">
                  <div class="flex flex-wrap items-center gap-2 font-semibold">{a.name}<Show when={a.verified}><BadgeCheck class="h-4 w-4 text-primary" aria-label="Verified" /></Show>
                    <Badge variant={STATE[a.state]?.tone ?? "outline"}>{STATE[a.state]?.label ?? a.state}</Badge>
                    <Show when={a.gallery}><Badge variant="blue">In the gallery</Badge></Show></div>
                  <p class="truncate text-sm text-muted-foreground">{a.tagline ?? a.description ?? a.category ?? "No description yet"}</p>
                </div>
                <div class="flex gap-6 text-sm"><span><b class="tabular-nums">{a.members}</b> <span class="text-muted-foreground">connected</span></span>
                  <span><b class="tabular-nums">{a.keys.length}</b> <span class="text-muted-foreground">{a.keys.length === 1 ? "key" : "keys"}</span></span></div>
                <ChevronRight class="h-5 w-5 text-muted-foreground" aria-hidden="true" />
              </Link></li>)}</For>
          </ul>
          <Show when={q.isLoading}><p class="text-sm text-muted-foreground">Loading your apps…</p></Show>
        </div>
      </Show>
    </PlatformPage>
  );
}

// ------------------------------------------------------------------------------------------------- the new-app wizard
type Draft = { name: string; tagline: string; description: string; website: string; category: string; logo_url: string; privacy_url: string; terms_url: string; redirect_uris: string };
const STEPS = ["Name", "Listing", "Policies", "Sign-in"] as const;

export function NewApp() {
  const ses = useSession();
  const q = useApps();
  const qc = useQueryClient();
  const go = useNavigate();
  const [step, setStep] = createSignal(0), [err, setErr] = createSignal(""), [busy, setBusy] = createSignal(false);
  const [f, setF] = createSignal<Draft>({ name: "", tagline: "", description: "", website: "", category: "", logo_url: "", privacy_url: "", terms_url: "", redirect_uris: "" });
  const set = (k: keyof Draft) => (e: { currentTarget: { value: string } }) => setF((x) => ({ ...x, [k]: e.currentTarget.value }));
  const https = (v: string) => !v || /^https:\/\/[^\s]+$/.test(v.trim());
  const problem = () => {
    const d = f();
    if (step() === 0 && !d.name.trim()) return "Name your app.";
    if (step() === 1 && !https(d.website)) return "The website must start with https://.";
    if (step() === 1 && !https(d.logo_url)) return "The logo must be an https address.";
    if (step() === 2 && (!https(d.privacy_url) || !https(d.terms_url))) return "Both links must start with https://.";
    return "";
  };
  const next = () => { const p = problem(); setErr(p); if (!p) setStep((s) => s + 1); };
  const create = async () => {
    const p = problem(); setErr(p); if (p) return;
    setBusy(true);
    try {
      const r = await post<any>("/api/v1/developer/apps", { ...f(), redirect_uris: f().redirect_uris.split(/\s+/).filter(Boolean) });
      qc.setQueryData(["developer-apps"], (x: any) => ({ ...x, apps: r.apps }));
      go({ to: "/platform/dashboard/apps/$id", params: { id: r.id }, search: { tab: "credentials", made: "1" } as any });
    } catch (e) { setErr(errText(e, { ref: false })); } finally { setBusy(false); }
  };
  return (
    <PlatformPage testid="new-app" title="New app" nav={false} crumbs={[{ to: P.dashboard, label: "Dashboard" }, { to: P.newApp, label: "New app" }]}
      subtitle="Four short steps. Only the name is needed to start; the rest is needed before other members can use it.">
      <Show when={ses.data?.user} fallback={<SignIn />}>
        <ol class="mb-6 grid grid-cols-4 gap-2" aria-label="Steps">
          <For each={STEPS}>{(s, i) => (
            <li class={cn("flex items-center gap-2 rounded-full px-3 py-2 text-sm ring-1", i() === step() ? "bg-ice font-semibold text-primary ring-primary/40" : i() < step() ? "ring-border" : "text-muted-foreground ring-border")}
              aria-current={i() === step() ? "step" : undefined}>
              <span class={cn("grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs", i() < step() ? "bg-ok text-primary-foreground" : "bg-card ring-1 ring-border")}>
                <Show when={i() < step()} fallback={i() + 1}><Check class="h-3.5 w-3.5" aria-hidden="true" /></Show></span>
              <span class="truncate">{s}</span></li>)}</For>
        </ol>
        <Card>
          <form class="space-y-5 p-6" data-testid="app-wizard" onSubmit={(e) => { e.preventDefault(); step() === STEPS.length - 1 ? create() : next(); }}>
            <Switch>
              <Match when={step() === 0}>
                <Field id="w-name" label="App name" required help="What members see on the consent screen and in the gallery. Up to 60 characters.">
                  <Input id="w-name" value={f().name} maxlength={60} autocomplete="off" placeholder="My travel site" onInput={set("name")} autofocus /></Field>
                <Field id="w-tag" label="Tagline" help="One line about what it does (up to 140 characters).">
                  <Input id="w-tag" value={f().tagline} maxlength={140} placeholder="A live map of everywhere I've been" onInput={set("tagline")} /></Field>
              </Match>
              <Match when={step() === 1}>
                <Field id="w-cat" label="Category" help="The kind of app it is. The gallery filters by it.">
                  <select id="w-cat" class="h-10 w-full rounded-xl border border-muted-foreground/40 bg-card px-3.5 text-sm" value={f().category} onChange={set("category")} data-testid="app-category">
                    <option value="">Choose a category</option><For each={(q.data?.categories ?? []) as string[]}>{(c) => <option value={c}>{c}</option>}</For></select></Field>
                <Field id="w-desc" label="What it does with members' data" help="Plain words: what you read, why, and what you keep. Shown on the consent screen.">
                  <Textarea id="w-desc" rows={4} maxlength={600} value={f().description} onInput={set("description")} /></Field>
                <div class="grid gap-5 md:grid-cols-2">
                  <Field id="w-web" label="Website"><Input id="w-web" type="url" value={f().website} placeholder="https://example.com" onInput={set("website")} /></Field>
                  <Field id="w-logo" label="Logo" help="An https address of a square image, at least 256 × 256.">
                    <div class="flex items-center gap-3"><AppLogo app={{ name: f().name || "A", logo_url: https(f().logo_url) ? f().logo_url : null }} />
                      <Input id="w-logo" type="url" value={f().logo_url} placeholder="https://example.com/logo.png" onInput={set("logo_url")} /></div></Field>
                </div>
              </Match>
              <Match when={step() === 2}>
                <p class="text-sm text-muted-foreground">Members read these on the consent screen before they connect your app, and we check them in review. They must be public pages on your own site. See the <Link to={P.guidelines as any} class="text-primary hover:underline" target="_blank">app guidelines</Link>.</p>
                <Field id="w-privacy" label="Privacy policy"><Input id="w-privacy" type="url" value={f().privacy_url} placeholder="https://example.com/privacy" onInput={set("privacy_url")} /></Field>
                <Field id="w-terms" label="Terms of service"><Input id="w-terms" type="url" value={f().terms_url} placeholder="https://example.com/terms" onInput={set("terms_url")} /></Field>
              </Match>
              <Match when={step() === 3}>
                <Field id="w-redir" label="Redirect URIs" help="Where the consent screen sends members back, one a line: https, or http://localhost while you build. Skip it if you'll only use personal keys.">
                  <Textarea id="w-redir" class="font-mono text-xs" rows={3} value={f().redirect_uris} placeholder="https://example.com/oauth/callback" onInput={set("redirect_uris")} /></Field>
                <p class="rounded-xl bg-muted/60 p-3 text-sm">Next you'll get your client id, and can make a client secret or a personal key. Each secret is shown <b>once</b>.</p>
              </Match>
            </Switch>
            <Outcome note="" err={err()} />
            <div class="flex flex-wrap items-center gap-2 border-t pt-5">
              <Show when={step() > 0}><Button type="button" variant="ghost" onClick={() => { setErr(""); setStep((s) => s - 1); }}>Back</Button></Show>
              <Show when={step() > 0 && step() < STEPS.length - 1}><Button type="button" variant="ghost" onClick={() => setStep((s) => s + 1)}>Skip for now</Button></Show>
              <Button type="submit" class="ml-auto h-10 px-5" disabled={busy() || (step() === 0 && !f().name.trim())} data-testid={step() === STEPS.length - 1 ? "app-create" : "wizard-next"}>
                {step() === STEPS.length - 1 ? (busy() ? "Creating…" : "Create app") : "Continue"}</Button>
            </div>
          </form>
        </Card>
      </Show>
    </PlatformPage>
  );
}

// ------------------------------------------------------------------------------------------------------- one app
const TABS = [["overview", "Overview"], ["credentials", "Credentials"], ["webhooks", "Webhooks"], ["usage", "Usage"], ["settings", "Settings"]] as const;
type Run = (f: () => Promise<any>, ok: string) => Promise<any>;

export function AppDetail() {
  const ses = useSession();
  const params = useParams({ strict: false }) as () => { id?: string };
  const search = useSearch({ strict: false }) as () => { tab?: string; made?: string };
  const go = useNavigate();
  const qc = useQueryClient();
  const q = useApps();
  const app = createMemo(() => (q.data?.apps ?? []).find((a: any) => a.id === params().id));
  const tab = () => (TABS.some(([t]) => t === search().tab) ? search().tab! : "overview");
  const [secret, setSecret] = createSignal<Secret | null>(null);
  const [note, setNote] = createSignal(""), [err, setErr] = createSignal("");
  const run: Run = async (f, ok) => {
    setErr(""); setNote("");
    try {
      const r = await f();
      if (r?.apps) qc.setQueryData(["developer-apps"], (x: any) => ({ ...x, apps: r.apps }));
      if (r?.key) setSecret({ title: "Your new personal key", value: r.key, note: "Send it as Authorization: Bearer … from your server or script." });
      if (r?.client_secret) setSecret({ title: "Your client secret", value: r.client_secret, note: "Your server sends it to the token endpoint with the client id (HTTP Basic, or client_secret in the form)." });
      setNote(ok); return r ?? true;
    } catch (e) { setErr(errText(e, { ref: false })); return null; }
  };
  return (
    <Show when={ses.data?.user} fallback={<PlatformPage title="Your app" nav={false} crumbs={[{ to: P.dashboard, label: "Dashboard" }]}><SignIn /></PlatformPage>}>
      <Show when={app()} fallback={<PlatformPage title={q.isLoading ? "Loading…" : "No such app"} nav={false} crumbs={[{ to: P.dashboard, label: "Dashboard" }]}>
        <Show when={!q.isLoading}><Link to={P.dashboard as any} class="text-primary hover:underline">Back to your apps</Link></Show></PlatformPage>}>
        {(a) => (
          <PlatformPage testid="developer-app" nav={false} title={<span class="inline-flex items-center gap-3">{a().name}<Show when={a().verified}><BadgeCheck class="h-7 w-7" aria-label="Verified" /></Show></span>}
            crumbs={[{ to: P.dashboard, label: "Dashboard" }, { to: P.app(a().id), label: a().name }]}
            subtitle={a().tagline ?? a().description ?? `Created ${date(a().created_at, 10)}`}
            actions={<Link to={P.docs as any} class="inline-flex h-10 items-center rounded-full border border-white/25 bg-white/10 px-5 text-sm font-semibold text-white hover:bg-white/15">Docs</Link>}>
            <SecretDialog secret={secret()} onClose={() => setSecret(null)} />
            <div class="mb-6 flex flex-wrap items-center gap-3">
              <AppLogo app={a()} size="lg" />
              <Badge variant={STATE[a().state]?.tone ?? "outline"} data-testid="app-state">{STATE[a().state]?.label ?? a().state}</Badge>
              <Show when={a().category}><Badge variant="outline">{a().category}</Badge></Show>
              <nav aria-label="App" class="ml-auto flex flex-wrap gap-1.5" data-testid="app-tabs">
                <For each={TABS}>{([id, label]) => (
                  <Link to="/platform/dashboard/apps/$id" params={{ id: a().id }} search={{ tab: id } as any} aria-current={tab() === id ? "page" : undefined}
                    class={cn("rounded-full px-3.5 py-1.5 text-sm ring-1", tab() === id ? "bg-ice font-semibold text-primary ring-primary/40" : "ring-border hover:bg-muted")}>{label}</Link>)}</For>
              </nav>
            </div>
            <div class="mb-4"><Outcome note={note()} err={err()} /></div>
            <Show when={search().made && tab() === "credentials"}>
              <p class="mb-4 rounded-xl bg-ok-soft p-3 text-sm text-ok-fg" role="status">{a().name} is ready. Make a personal key for your own data, or a client secret if a server will connect members.</p></Show>
            <Switch>
              <Match when={tab() === "overview"}><Overview app={a()} run={run} /></Match>
              <Match when={tab() === "credentials"}><Credentials app={a()} data={q.data} run={run} /></Match>
              <Match when={tab() === "webhooks"}><Webhooks app={a()} onSecret={setSecret} /></Match>
              <Match when={tab() === "usage"}><Usage app={a()} /></Match>
              <Match when={tab() === "settings"}><Settings app={a()} data={q.data} run={run} onDeleted={() => go({ to: P.dashboard as any })} /></Match>
            </Switch>
          </PlatformPage>)}
      </Show>
    </Show>
  );
}

/** State, numbers and the way to the public: what's missing for review, the guidelines to accept, the gallery switch. */
function Overview(props: { app: any; run: Run }) {
  const a = () => props.app;
  const [accept, setAccept] = createSignal(false);
  const missing = () => [[!a().description, "a description"], [!a().website, "a website"], [!a().category, "a category"], [!a().logo_url, "a logo"],
    [!a().privacy_url, "a privacy policy"], [!a().terms_url, "terms of service"], [!(a().redirect_uris ?? []).length, "a redirect URI"]].filter(([m]) => m).map(([, l]) => l as string);
  return (
    <div class="space-y-6">
      <div class="grid gap-3 sm:grid-cols-4">
        <Stat label="Members connected" value={a().members} />
        <Stat label="Hourly limit" value={a().limit.toLocaleString()} hint="per key or token" />
        <Stat label="Personal keys" value={a().keys.length} />
        <Stat label="Gallery" value={a().gallery ? "Listed" : "Not listed"} />
      </div>
      <Card><CardHeader title="Going public" subtitle={STATE[a().state]?.what} />
        <CardContent class="space-y-4 text-sm">
          <Show when={a().review_note}><p class="rounded-xl border-l-4 border-warn bg-warn/10 p-3" data-testid="review-note"><b>From the reviewer:</b> {a().review_note}</p></Show>
          <Show when={["development", "rejected"].includes(a().state)}>
            <Show when={missing().length} fallback={
              <div class="space-y-3">
                <label class="flex items-start gap-2"><input type="checkbox" class="mt-1" checked={accept()} onChange={(e) => setAccept(e.currentTarget.checked)} data-testid="accept-guidelines" />
                  <span>I've read and accept the <Link to={P.guidelines as any} target="_blank" class="text-primary hover:underline">app guidelines and developer terms</Link>, and my privacy policy and terms describe what this app does.</span></label>
                <Button data-testid="request-review" disabled={!accept()} onClick={() => props.run(() => post(`/api/v1/developer/apps/${a().id}/review`, { accept_guidelines: GUIDELINES_VERSION }), "Review requested. We'll look at it soon.")}>Request review</Button>
              </div>}>
              <p>Before review, add {missing().join(", ")} in <Link to="/platform/dashboard/apps/$id" params={{ id: a().id }} search={{ tab: "settings" } as any} class="text-primary hover:underline">Settings</Link>.</p>
            </Show>
          </Show>
          <Show when={a().state === "review"}>
            <Button variant="outline" onClick={() => props.run(() => del(`/api/v1/developer/apps/${a().id}/review`), "Request withdrawn.")}>Withdraw request</Button></Show>
          <Show when={a().state === "approved"}>
            <div class="flex flex-wrap items-center gap-3">
              <Button variant={a().gallery ? "outline" : "default"} data-testid="gallery-toggle" onClick={() => props.run(() => put(`/api/v1/developer/apps/${a().id}`, { gallery: !a().gallery }), a().gallery ? "Taken out of the gallery." : "Listed in the gallery.")}>
                {a().gallery ? "Remove from the gallery" : "List in the gallery"}</Button>
              <Show when={a().guidelines_version}><span class="text-xs text-muted-foreground">Guidelines accepted: version {a().guidelines_version}</span></Show>
            </div></Show>
        </CardContent></Card>
      <Card><CardHeader title="Next steps" />
        <CardContent class="grid gap-3 text-sm md:grid-cols-3">
          <For each={[["Make a credential", "credentials", "A personal key, or a client secret for a server."], ["Add a webhook", "webhooks", "Hear about check-ins and disconnects."], ["Read the quick start", "", "Your first requests, step by step."]]}>{([t, to, d]) => (
            <Show when={to} fallback={<Link to={P.quickstart as any} class="rounded-2xl border p-4 hover:border-primary/50"><div class="font-semibold">{t}</div><p class="text-muted-foreground">{d}</p></Link>}>
              <Link to="/platform/dashboard/apps/$id" params={{ id: a().id }} search={{ tab: to } as any} class="rounded-2xl border p-4 hover:border-primary/50"><div class="font-semibold">{t}</div><p class="text-muted-foreground">{d}</p></Link></Show>)}</For>
        </CardContent></Card>
    </div>
  );
}

function Credentials(props: { app: any; data: any; run: Run }) {
  const a = () => props.app;
  const [open, setOpen] = createSignal(false);
  const [name, setName] = createSignal(""), [scopes, setScopes] = createSignal<string[]>(["places"]), [precision, setPrecision] = createSignal("exact");
  return (
    <div class="space-y-6">
      <Card><CardHeader title="OAuth client" subtitle="For connecting members (and yourself) on the consent screen." />
        <CardContent class="space-y-4 text-sm">
          <div class="space-y-1.5"><div class="text-sm font-medium">Client id</div>
            <div class="flex flex-wrap items-center gap-2 rounded-xl border bg-muted/60 p-2.5"><code class="min-w-0 flex-1 break-all font-mono text-xs" data-testid="client-id">{a().client_id}</code><CopyButton text={a().client_id} /></div>
            <p class="text-xs text-muted-foreground">Public: put it in your app's configuration. It's 128 random bits, so nobody can guess it.</p></div>
          <div class="space-y-1.5"><div class="text-sm font-medium">Client secret</div>
            <div class="flex flex-wrap items-center gap-2"><span class="text-muted-foreground">{a().has_secret ? "Set. Only its hash is kept; rotate to get a new one." : "None: a public client using PKCE alone (browser and mobile apps)."}</span>
              <span class="ml-auto"><Sure label={a().has_secret ? "Rotate secret" : "Create a secret"} sure={a().has_secret ? "The old one stops working now. Rotate?" : "Create a secret?"}
                onDo={() => props.run(() => post(`/api/v1/developer/apps/${a().id}/secret`), a().has_secret ? "Secret rotated." : "Secret created.")} /></span></div></div>
          <Code lang="http" title="Endpoints" code={`Authorize  ${location.origin}/oauth/authorize\nToken      ${location.origin}/api/oauth/token\nRevoke     ${location.origin}/api/oauth/revoke`} />
        </CardContent></Card>
      <Card><CardHeader title="Personal keys" subtitle="For your own data: scripts, your site's build, an assistant. A key reads only your account." />
        <CardContent class="space-y-4 text-sm">
          <Show when={a().keys.length} fallback={<p class="text-muted-foreground">No keys yet.</p>}>
            <ul class="divide-y rounded-2xl border">
              <For each={a().keys}>{(k: any) => (
                <li class="flex flex-wrap items-center gap-2 px-4 py-3" data-testid="key">
                  <span class="min-w-0 flex-1"><b>{k.name}</b> <code class="text-xs text-muted-foreground">ia_key_…{k.hint}</code>
                    <span class="block text-xs text-muted-foreground">{k.scopes.join(", ")} · {k.precision === "city" ? "cities only" : "exact places"}
                      {k.last_used_at ? ` · last used ${date(k.last_used_at, 10)}` : " · never used"} · {k.used_this_hour} of {a().limit} this hour</span></span>
                  <Sure label="Revoke" sure="Revoke it?" onDo={() => props.run(() => del(`/api/v1/developer/keys/${k.id}`), `${k.name} no longer works.`)} />
                </li>)}</For>
            </ul>
          </Show>
          <Show when={open()} fallback={<Button variant="outline" onClick={() => setOpen(true)} data-testid="key-new"><Plus class="h-4 w-4" />New key</Button>}>
            <form class="space-y-4 rounded-2xl border p-4" onSubmit={async (e) => { e.preventDefault();
              if (await props.run(() => post(`/api/v1/developer/apps/${a().id}/keys`, { name: name(), scopes: scopes(), precision: precision() }), "Key created.")) { setOpen(false); setName(""); } }}>
              <Field id="k-name" label="Name" help="So you can tell keys apart: where it's used."><Input id="k-name" value={name()} maxlength={60} autocomplete="off" placeholder="Production" onInput={(e) => setName(e.currentTarget.value)} /></Field>
              <fieldset class="space-y-1"><legend class="mb-1 text-sm font-medium">It may</legend>
                <For each={props.data.scopes as string[]}>{(s) => (
                  <label class="flex items-start gap-2 py-0.5"><input type="checkbox" class="mt-1" checked={scopes().includes(s)}
                    onChange={(e) => setScopes((x) => (e.currentTarget.checked ? [...x, s] : x.filter((y) => y !== s)))} />
                    <span><code class="text-xs">{s}</code> <span class="text-muted-foreground">{props.data.scope_help[s]}</span></span></label>)}</For>
              </fieldset>
              <Field id="k-prec" label="Precision">
                <select id="k-prec" class="h-10 w-full rounded-xl border border-muted-foreground/40 bg-card px-3.5 text-sm" value={precision()} onChange={(e) => setPrecision(e.currentTarget.value)}>
                  <option value="exact">Exact places (with coordinates)</option><option value="city">Cities only (no coordinates or addresses)</option></select></Field>
              <div class="flex gap-2"><Button type="submit" disabled={!scopes().length} data-testid="key-create">Create key</Button>
                <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button></div>
            </form>
          </Show>
        </CardContent></Card>
    </div>
  );
}

function Settings(props: { app: any; data: any; run: Run; onDeleted: () => void }) {
  const a = props.app;
  const [f, setF] = createSignal({ name: a.name ?? "", description: a.description ?? "", website: a.website ?? "", tagline: a.tagline ?? "", category: a.category ?? "",
    logo_url: a.logo_url ?? "", privacy_url: a.privacy_url ?? "", terms_url: a.terms_url ?? "", redirect_uris: (a.redirect_uris ?? []).join("\n") });
  const set = (k: string) => (e: { currentTarget: { value: string } }) => setF((x) => ({ ...x, [k]: e.currentTarget.value }));
  return (
    <div class="space-y-6">
      <Card><CardHeader title="Listing and sign-in" subtitle="What members see on the consent screen and in the gallery, and where they're sent back." />
        <CardContent>
          <form class="space-y-5" data-testid="app-settings" onSubmit={(e) => { e.preventDefault();
            props.run(() => put(`/api/v1/developer/apps/${a.id}`, { ...f(), redirect_uris: f().redirect_uris.split(/\s+/).filter(Boolean) }), "Saved."); }}>
            <div class="grid gap-5 md:grid-cols-2">
              <Field id="s-name" label="Name" required><Input id="s-name" value={f().name} maxlength={60} onInput={set("name")} /></Field>
              <Field id="s-cat" label="Category">
                <select id="s-cat" class="h-10 w-full rounded-xl border border-muted-foreground/40 bg-card px-3.5 text-sm" value={f().category} onChange={set("category")}>
                  <option value="">Choose a category</option><For each={(props.data.categories ?? []) as string[]}>{(c) => <option value={c}>{c}</option>}</For></select></Field>
              <Field id="s-tag" label="Tagline"><Input id="s-tag" value={f().tagline} maxlength={140} onInput={set("tagline")} /></Field>
              <Field id="s-web" label="Website"><Input id="s-web" type="url" value={f().website} placeholder="https://" onInput={set("website")} /></Field>
            </div>
            <Field id="s-desc" label="What it does with members' data"><Textarea id="s-desc" rows={3} maxlength={600} value={f().description} onInput={set("description")} /></Field>
            <Field id="s-logo" label="Logo" help="An https address of a square image, at least 256 × 256.">
              <div class="flex items-center gap-3"><AppLogo app={{ name: f().name || "A", logo_url: f().logo_url || null }} /><Input id="s-logo" type="url" value={f().logo_url} onInput={set("logo_url")} /></div></Field>
            <div class="grid gap-5 md:grid-cols-2">
              <Field id="s-privacy" label="Privacy policy"><Input id="s-privacy" type="url" value={f().privacy_url} placeholder="https://" onInput={set("privacy_url")} /></Field>
              <Field id="s-terms" label="Terms of service"><Input id="s-terms" type="url" value={f().terms_url} placeholder="https://" onInput={set("terms_url")} /></Field>
            </div>
            <Field id="s-redir" label="Redirect URIs" help="One a line: https, or http://localhost while you build.">
              <Textarea id="s-redir" class="font-mono text-xs" rows={3} value={f().redirect_uris} onInput={set("redirect_uris")} /></Field>
            <Button type="submit" data-testid="app-save">Save changes</Button>
          </form>
        </CardContent></Card>
      <Card class="border-bad/40"><CardHeader title="Delete this app" subtitle="Its keys, tokens and webhooks stop working, and members are disconnected. This can't be undone." />
        <CardContent><Sure label="Delete app" sure={`Delete ${a.name} for good?`} onDo={async () => { if (await props.run(() => del(`/api/v1/developer/apps/${a.id}`), `${a.name} is deleted.`)) props.onDeleted(); }} /></CardContent></Card>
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
          class={cn("rounded-full px-2.5 py-1 text-xs ring-1", days() === d ? "bg-ice font-semibold text-primary ring-primary/40" : "ring-border hover:bg-muted")}>{d} days</button>)}</For></div>} />
      <CardContent>
        <Show when={q.data} fallback={<p class="text-sm text-muted-foreground">{q.error ? errText(q.error) : "Loading…"}</p>}>{(u) => <UsageView u={u()} />}</Show>
      </CardContent></Card>
  );
}

function Webhooks(props: { app: any; onSecret: (s: Secret) => void }) {
  const qc = useQueryClient();
  const key = () => ["webhooks", props.app.id];
  const q = useQuery(() => ({ queryKey: key(), queryFn: () => get<any>(`/api/v1/developer/apps/${props.app.id}/webhooks`) }));
  const [url, setUrl] = createSignal(""), [events, setEvents] = createSignal<string[]>(["checkin.created", "app.disconnected"]);
  const [err, setErr] = createSignal(""), [open, setOpen] = createSignal<string | null>(null), [adding, setAdding] = createSignal(false);
  const run = async (f: () => Promise<any>, made?: string) => {
    setErr("");
    try {
      const r = await f(); if (r?.webhooks) qc.setQueryData(key(), r);
      if (r?.secret && made) props.onSecret({ title: made, value: r.secret, note: "Each delivery is signed with it (Standard Webhooks). You can show it again from this tab whenever you need it." });
      return r ?? true;
    } catch (e) { setErr(errText(e, { ref: false })); return null; }
  };
  const reveal = async (id: string) => {
    const r = await run(() => get<any>(`/api/v1/developer/webhooks/${id}/secret`));
    if (r?.secret) props.onSecret({ title: "Signing secret", value: r.secret, again: true, note: "Use it to verify the webhook-signature header on each delivery." });
  };
  return (
    <div class="space-y-6" data-testid="app-webhooks">
      <Show when={err()}><p role="alert" class="text-sm text-bad">{err()}</p></Show>
      <For each={q.data?.webhooks ?? []}>{(h: any) => (
        <Card class="p-5" data-testid="webhook">
          <div class="flex flex-wrap items-center gap-2">
            <code class="min-w-0 flex-1 break-all text-sm">{h.url}</code>
            <Badge variant={h.active ? "ok" : "outline"}>{h.active ? "Active" : "Paused"}</Badge>
            <Show when={h.last_status}><Badge variant={h.last_status < 300 ? "outline" : "bad"}>last {h.last_status}</Badge></Show>
          </div>
          <p class="mt-1 text-xs text-muted-foreground">{h.events.join(", ")}{h.failures ? ` · ${h.failures} failures in a row` : ""}</p>
          <div class="mt-4 flex flex-wrap gap-2">
            <Button size="sm" data-testid="webhook-test" onClick={async () => { await run(() => post(`/api/v1/developer/webhooks/${h.id}/test`)); setOpen(h.id); qc.invalidateQueries({ queryKey: ["deliveries", h.id] }); qc.invalidateQueries({ queryKey: key() }); }}>Send test</Button>
            <Button size="sm" variant="outline" data-testid="webhook-secret" onClick={() => reveal(h.id)}><Eye class="h-4 w-4" />Show signing secret</Button>
            <Button size="sm" variant="outline" onClick={() => setOpen(open() === h.id ? null : h.id)}>{open() === h.id ? "Hide deliveries" : "Deliveries"}</Button>
            <Button size="sm" variant="outline" onClick={() => run(() => put(`/api/v1/developer/webhooks/${h.id}`, { url: h.url, events: h.events, active: !h.active }))}>{h.active ? "Pause" : "Resume"}</Button>
            <Sure label="Rotate secret" sure="The old secret stops working. Rotate?" onDo={() => run(() => post(`/api/v1/developer/webhooks/${h.id}/secret`), "New signing secret")} />
            <Sure label="Delete" sure="Delete this endpoint?" onDo={() => run(() => del(`/api/v1/developer/webhooks/${h.id}`))} />
          </div>
          <Show when={open() === h.id}><Deliveries id={h.id} onError={setErr} /></Show>
        </Card>)}</For>
      <Show when={q.isSuccess && !q.data.webhooks.length && !adding()}>
        <Card class="p-6 text-center text-sm"><p class="text-muted-foreground">No endpoints yet. Add one to hear about check-ins, syncs, location and disconnects within seconds.</p></Card></Show>
      <Show when={adding()} fallback={<Button variant="outline" onClick={() => setAdding(true)} data-testid="webhook-new"><Plus class="h-4 w-4" />Add an endpoint</Button>}>
        <Card><CardHeader title="New endpoint" subtitle={<>Signed requests to your server. <Link to={P.webhooks as any} class="text-primary hover:underline">How webhooks work</Link></>} />
          <CardContent>
            <form class="space-y-4" onSubmit={async (e) => { e.preventDefault();
              if (await run(() => post(`/api/v1/developer/apps/${props.app.id}/webhooks`, { url: url(), events: events() }), "Your endpoint's signing secret")) { setUrl(""); setAdding(false); } }}>
              <Field id="wh-url" label="Endpoint URL" help="https only. Answer 2xx within 10 seconds.">
                <Input id="wh-url" type="url" value={url()} placeholder="https://you.example/webhooks/internetadventurer" onInput={(e) => setUrl(e.currentTarget.value)} /></Field>
              <fieldset class="space-y-1"><legend class="mb-1 text-sm font-medium">Events</legend>
                <For each={Object.entries<any>(q.data?.events ?? {})}>{([ev, d]) => (
                  <label class="flex items-start gap-2 py-0.5"><input type="checkbox" class="mt-1" checked={events().includes(ev)}
                    onChange={(e) => setEvents((x) => (e.currentTarget.checked ? [...x, ev] : x.filter((y) => y !== ev)))} />
                    <span><code class="text-xs">{ev}</code> <span class="text-muted-foreground">{d.about}{d.scope ? ` Needs ${d.scope}.` : ""}</span></span></label>)}</For>
              </fieldset>
              <div class="flex gap-2"><Button type="submit" disabled={!url() || !events().length} data-testid="webhook-create">Add endpoint</Button>
                <Button type="button" variant="ghost" onClick={() => setAdding(false)}>Cancel</Button></div>
            </form>
          </CardContent></Card>
      </Show>
    </div>
  );
}

function Deliveries(props: { id: string; onError: (m: string) => void }) {
  const qc = useQueryClient();
  const q = useQuery(() => ({ queryKey: ["deliveries", props.id], queryFn: () => get<any>(`/api/v1/developer/webhooks/${props.id}/deliveries`) }));
  return (
    <div class="mt-4 space-y-2" data-testid="deliveries">
      <Show when={(q.data?.deliveries ?? []).length} fallback={<p class="text-xs text-muted-foreground">{q.isLoading ? "Loading…" : "Nothing sent yet."}</p>}>
        <For each={q.data.deliveries}>{(d: any) => (
          <details class="rounded-xl border p-3 text-xs" data-testid="delivery">
            <summary class="flex cursor-pointer flex-wrap items-center gap-2">
              <code>{d.event}</code>
              <Badge variant={d.state === "delivered" ? "ok" : d.state === "failed" ? "bad" : "warn"}>{d.state}</Badge>
              <span class="text-muted-foreground">{d.response_code ?? "no answer"} · {d.attempts} {d.attempts === 1 ? "try" : "tries"} · {new Date(d.created_at * 1000).toLocaleString()}</span>
              <span class="ml-auto"><Button size="sm" variant="outline" onClick={async (e) => { e.preventDefault();
                try { await post(`/api/v1/developer/deliveries/${d.id}/redeliver`); qc.invalidateQueries({ queryKey: ["deliveries", props.id] }); } catch (x) { props.onError(errText(x, { ref: false })); } }}>Redeliver</Button></span>
            </summary>
            <div class="mt-3 grid gap-3 md:grid-cols-2">
              <Code lang="json" title="Sent" code={JSON.stringify(d.payload, null, 2)} />
              <div class="space-y-1"><Code lang="json" title={`Your server answered${d.ms ? ` in ${d.ms} ms` : ""}`} code={d.response_body || "(empty)"} />
                <Show when={d.state === "pending" && d.next_at}><p class="text-muted-foreground">Next try {new Date(d.next_at * 1000).toLocaleString()}</p></Show></div>
            </div>
          </details>)}</For>
      </Show>
    </div>
  );
}
