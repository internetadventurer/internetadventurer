import { Link, Outlet, useLocation, useRouter } from "@tanstack/solid-router";
import { authApi } from "~/lib/auth";
import { cancelJob, dismissJob, job } from "~/lib/jobs";
import { useQuery, useQueryClient } from "@tanstack/solid-query";
import { createEffect, createSignal, For, Show } from "solid-js";
import { FoursquareCredit, showsFoursquareData } from "~/components/Legal";
import { BookOpen, LogIn, LogOut, MapPin, Settings, ShieldCheck } from "@lucide/solid";
import { setThemeChoice, THEME_LABEL, themeChoice, type ThemeChoice } from "../lib/theme";
import { approved, LOGIN, useSession } from "~/lib/session";
import { DEFAULT_DESCRIPTION, fullTitle, jsonLd, ldScript, PAGES, SITE_NAME, SITE_ORIGIN } from "~/lib/seo";
import { sectionOf } from "~/lib/sections";
import { get, serverOffline, setPreferSnapshot } from "~/lib/api";
import { setBasemap } from "~/lib/basemap";
import { setLogo } from "~/lib/branding";
import { SearchButton, SearchOverlay } from "./SearchOverlay";
import { HUBS, hubOf, pagesOf } from "~/lib/hubs";
import { useConfig } from "~/lib/config";
import { AUTHOR, Logo, Wordmark } from "~/components/Logo";
import { LOCALES, locale, setLocale, t, type Locale } from "~/lib/i18n";
import { cn } from "~/lib/utils";
import { activePause, resumes } from "~/lib/sync-pause";
import { ADMIN_GROUPS, adminPath, adminSectionOf, useAdminQueue } from "~/lib/admin-nav";
import { AdminLink } from "~/components/Links";
import { offMap } from "~/components/ErrorScene";
import { isKnownPath } from "~/lib/lost";
import { arrival } from "~/lib/track";

/** For administrators: where each part of the site is managed (section id, label). */
const ADMIN_FOR: [RegExp, [string, string]][] = [
  [/^\/(community|u\/)/, ["members", "Members"]], [/^\/(wonders|atlas|passport)/, ["data", "Data"]], [/^\/(explore|places)/, ["operations", "Map and sync"]],
  [/^\/(games|play)/, ["analytics", "Analytics"]], [/^\/(checkins|lists|trips|journal)/, ["operations", "Sync fleet"]], [/^\/account/, ["backups", "Backups"]],
  [/^\/(built-with|privacy-policy|terms-of-use|open|legal|data)/, ["settings", "Settings"]]];
const adminFor = (path: string) => ADMIN_FOR.find(([re]) => re.test(path))?.[1] ?? null;

/** Member navigation, grouped: your story, places to go, and your data. Section is the label shown above a group. */
const ACCOUNT = { to: "/account", label: "Account", icon: Settings };
/** The brand header's quick links: a member's own atlas, trips and lists; a visitor's public lists. Sources last, always. */
const MEMBER_LINKS = [{ to: "/map", label: "Map" }, { to: "/atlas", label: "Atlas" }, { to: "/trips", label: "Trips" }, { to: "/lists", label: "Lists" }, { to: "/open/data", label: "Sources" }];
const VISITOR_LINKS = [{ to: "/map", label: "Map" }, { to: "/worlds-best", label: "The world's best" }, { to: "/popular", label: "Popular" }, { to: "/places/lists", label: "Best-of lists" }, { to: "/open/data", label: "Sources" }];
const ADMIN = { to: "/administration", label: "Admin", icon: ShieldCheck };
const EDITORIAL = { to: "/editorial", label: "Editorial", icon: BookOpen };

/** The member's sync status. Only read .data behind approved(): a disabled query suspends whatever reads it. */
function useStatus() {
  const ses = useSession();
  return useQuery(() => ({ queryKey: ["status"], queryFn: () => get("/api/v1/status"), enabled: approved(ses.data),
    refetchInterval: (q: any) => (q.state.data?.engine?.state === "running" ? 10_000 : 60_000) }));
}

const PUBLIC_PATHS = new Set(["/", "/map", "/popular", "/places", "/you", "/play", "/features", "/use-cases", "/community", "/games", "/games/guess", "/games/higher-lower", "/privacy-policy", "/terms-of-use", "/built-with", "/authentication/login", "/authentication/signup", "/authentication/reset",
  "/open", "/open/philosophy", "/open/community", "/open/data", "/open/platform", "/open/source", "/open/governance", "/open/contribute", "/open/solutions", "/open/federated", "/open/impact", "/open/vision", "/open/research", "/places/world", "/places/lists", "/places/streets", "/places/compare", "/legal", "/data"]);  // plus /u/<handle>; the rest needs an approved account
const isPublic = (path: string) => PUBLIC_PATHS.has(path) || path.startsWith("/users/") || path.startsWith("/u/") || path.startsWith("/journey/") || path === "/newsletter" || path === "/contact" || path === "/platform" || path.startsWith("/platform/documentation") || path === "/platform/gallery" || path === "/platform/guidelines" || path.startsWith("/platform/case-studies/") || path === "/oauth/authorize" || path.startsWith("/place/") || path.startsWith("/places/world/") || /^\/places\/(heritage|parks|trails|best|move|licences|street)(\/|$)/.test(path) || path === "/open/data/places" || path === "/tours" || path.startsWith("/tours/") || path.startsWith("/j/") || path.startsWith("/games/") || path.startsWith("/invite/") || path.startsWith("/seen/") || path.startsWith("/t/") || path === "/seasons";

function SignInCard(props: { pending: boolean }) {
  return (
    <div class="band-navy mx-auto mt-10 max-w-xl rounded-[24px] p-8 text-center text-white ring-1 ring-white/10">
      <h1 class="font-display text-3xl font-semibold">{props.pending ? "Almost there" : "Sign in to explore"}</h1>
      <p class="mt-3 text-sm text-white/70">{props.pending
        ? "Your beta access is waiting for approval. You'll see your own travels here as soon as it's approved."
        : "This page shows your own travel history. Create a free account, then connect your history to fill it in."}</p>
      <Show when={!props.pending}>
        <a href="/authentication/signup" class="bg-action text-on-action shadow-lift-hover mt-6 inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-semibold">Create a free account</a>
        <a href={LOGIN} class="ml-3 mt-6 inline-flex items-center gap-2 text-sm font-semibold underline"><LogIn class="h-4 w-4" />Sign in</a>
      </Show>
      <div class="mt-4"><Link to="/" class="text-sm text-sea hover:underline">Back to home</Link></div>
    </div>
  );
}

let watching = false;

/** The sync runs on its own in the background (Vercel Queues): while the site is open, keep the sidebar, progress
 * and dashboards fresh. A kick (Account / list publishing queued new work) refreshes right away. */
/** Queries that poll on their own (or describe the session); everything else is synced data. */
const LIVE_KEYS = new Set(["session", "status", "progress", "sync-health", "auth-sessions", "admin-users", "admin-ops", "admin-drill"]);

/** Each page's title, description, canonical address, social cards and structured data, kept right as the visitor moves
 * around (the first page arrives with them prerendered; lib/seo.ts is the one list both use). */
function useHeadMeta() {
  const loc = useLocation();
  createEffect(() => [loc().pathname, offMap()] as const, ([path, lost]) => {
    if (lost) { document.title = fullTitle("Off the map"); return; }
    const handle = path.match(/^\/(?:users|u)\/([^/]+)/)?.[1];
    const meta = PAGES[path] ?? (handle ? { title: decodeURIComponent(handle), description: `${decodeURIComponent(handle)}'s travels on ${SITE_NAME}: countries, cities and checkins.` }
      : { title: SITE_NAME, description: DEFAULT_DESCRIPTION });
    const title = fullTitle(meta.title), url = `${SITE_ORIGIN}${path}`;
    document.title = title;
    const set = (sel: string, attr: "content" | "href", v: string) => { const el = document.head.querySelector(sel); if (el) el.setAttribute(attr, v); };
    set('meta[name="description"]', "content", meta.description);
    set('link[rel="canonical"]', "href", url);
    set('meta[property="og:title"]', "content", title); set('meta[property="og:description"]', "content", meta.description); set('meta[property="og:url"]', "content", url);
    set('meta[name="twitter:title"]', "content", title); set('meta[name="twitter:description"]', "content", meta.description);
    let ld = document.getElementById("ld-json");
    if (!ld) { ld = document.createElement("script"); ld.id = "ld-json"; ld.setAttribute("type", "application/ld+json"); document.head.append(ld); }
    ld.textContent = ldScript(jsonLd(path, meta));
  });
}

/** Search engines: the page ships noindex; it is lifted only where the administrator allows indexing. */
function useRobotsMeta() {
  const loc = useLocation();
  const ix = useQuery(() => ({ queryKey: ["indexing"], queryFn: () => get("/api/v1/public/indexing"), staleTime: 600_000 }));
  createEffect(() => [loc().pathname, ix.data, offMap()] as const, ([path, x, lost]) => {
    const under = (xs?: string[]) => (xs ?? []).some((p) => path.startsWith(p));
    const ok = !lost && !!x?.site && !under(x.private_paths) && (x.people || !under(x.people_paths));
    let m = document.querySelector('meta[name="robots"]') as HTMLMetaElement | null;
    if (!m) { m = document.createElement("meta"); m.name = "robots"; document.head.append(m); }
    m.content = ok ? "index, follow" : "noindex, nofollow";
  });
}

function useSyncRefresh() {
  const ses = useSession();
  const qc = useQueryClient();
  createEffect(() => approved(ses.data), (on) => {
    if (!on || watching) return;
    watching = true;
    const sleep = (ms: number) => new Promise<void>((r) => {
      const done = () => { clearTimeout(t); window.removeEventListener("ia:sync-kick", done); r(); };
      const t = setTimeout(done, ms);
      window.addEventListener("ia:sync-kick", done);
    });
    (async () => {
      // Views refetch exactly when the member's data changes (a sync pass or a real-time push bumps data_version);
      // in between they stay cached, and a refetch of an unchanged view is a cheap 304 anyway.
      let version: number | undefined;
      for (;;) {
        await sleep(document.hidden ? 120_000 : 20_000);
        if (document.hidden) continue;
        qc.invalidateQueries({ queryKey: ["progress", "self"] });
        const s = await qc.fetchQuery({ queryKey: ["status"], queryFn: () => get("/api/v1/status"), staleTime: 0 }).catch(() => null);
        const v = s?.data_version;
        if (v != null && version != null && v !== version)
          qc.invalidateQueries({ predicate: (q) => !LIVE_KEYS.has(String(q.queryKey[0])) });
        if (v != null) version = v;
      }
    })();
  });
}

export const clearOffline = () => (typeof caches !== "undefined" ? caches.delete("ia-api").catch(() => false) : Promise.resolve(false));

export function Layout() {
  const status = useStatus();
  const ses = useSession();
  useSyncRefresh();
  useRobotsMeta();
  useHeadMeta();
  const queue = useAdminQueue(() => !!ses.data?.user?.is_owner);
  const extras = () => [...(ses.data?.user ? [ACCOUNT] : []), ...((ses.data?.user as any)?.is_editor ? [EDITORIAL] : []), ...(ses.data?.user?.is_owner ? [ADMIN] : [])];
  const hub = () => hubOf(loc().pathname);
  const logout = async () => { await authApi.signOut().catch(() => {}); await clearOffline(); location.href = "/"; };
  // your saved offline copy belongs to you: a different account on this device starts clean
  createEffect(() => ses.data?.user?.id, (id) => {
    if (!ses.data) return;
    try { const was = localStorage.getItem("ia-uid"); if (was !== (id ?? "")) { void clearOffline(); localStorage.setItem("ia-uid", id ?? ""); } } catch { /* private mode */ }
  });
  // minimal cost mode: public pages read the deploy-time snapshot first
  const cfg = useConfig();
  createEffect(() => cfg.data?.snapshots, (on) => setPreferSnapshot(Boolean(on)));
  createEffect(() => cfg.data?.map, (m) => { if (m || cfg.isError) setBasemap(m); });
  createEffect(() => cfg.data?.logo, (l) => { setLogo(l ?? null); });   // a logo uploaded in Admin › Content
  const [online, setOnline] = createSignal(typeof navigator === "undefined" ? true : navigator.onLine);
  addEventListener("online", () => setOnline(true)); addEventListener("offline", () => setOnline(false));
  const loc = useLocation();
  const router = useRouter();
  // a visitor's arrival (referring site, returning or not): once the session is known, members aren't counted
  createEffect(() => (ses.status === "pending" ? null : Boolean(ses.data?.user)), (member) => { if (member !== null) arrival(member); });
  // anonymous page-view counts for the administrator (route + previous route, nothing else); off under Do Not Track / GPC
  let lastPath = "";
  createEffect(() => loc().pathname, (path) => {
    // the first view of a page load: the step is from the same-site page that linked here, if any
    let from = lastPath;
    if (!from) try { const r = new URL(document.referrer); if (r.origin === location.origin) from = r.pathname; } catch { /* no referrer */ }
    lastPath = path;
    const nav: any = navigator;
    if (nav.doNotTrack === "1" || nav.globalPrivacyControl || typeof nav.sendBeacon !== "function") return;
    try { nav.sendBeacon("/api/v1/public/beacon", JSON.stringify({ path, from })); } catch { /* never in the way */ }
  });
  const active = (to: string) => (to === "/" ? loc().pathname === "/" : loc().pathname.startsWith(to));
  // the public site switched off (Admin › Settings › Public site): anyone who isn't an approved member sees only the logo,
  // and in-app links land back on it. The routing middleware does the same for page loads; this covers navigation inside
  // the app and signed-in accounts that aren't approved yet. Sign-in and shared journals stay open.
  const site = useQuery(() => ({ queryKey: ["site"], queryFn: () => get<{ disabled: boolean }>("/api/v1/public/site"), staleTime: 60_000 }));
  const off = () => site.status === "success" && site.data.disabled && !approved(ses.data) && !/^\/(authentication|j)\//.test(loc().pathname);
  createEffect(() => off() && loc().pathname !== "/", (go) => { if (go) void router.navigate({ to: "/", replace: true }); });
  // after moving to another page, keyboard and screen-reader focus starts at the new page's content (not the old link)
  // (only after someone followed a link or a button, so the first load leaves focus alone and Tab reaches the skip link)
  createEffect(() => loc().pathname, () => {
    const from = document.activeElement;
    if (!from || from === document.body || from.id === "main") return;
    queueMicrotask(() => document.getElementById("main")?.focus({ preventScroll: true }));
  });
  return (
    <Show when={!off()} fallback={<SiteOff />}>
    <a href="#main" class="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-xl focus:bg-paper focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:shadow-(--shadow-lift)">Skip to content</a>
    <div class="flex min-h-screen">
      <aside class="sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r bg-paper/60 px-3 py-5 backdrop-blur md:flex">
        <Link to="/" class="mb-6 px-2"><Wordmark /></Link>
        <SearchButton label class="mb-3" />
        <Show when={ses.data?.user}>
          <Link to="/check-in" data-testid="checkin-button" class="mb-3 inline-flex h-10 items-center justify-center gap-2 rounded-full border border-field-border text-sm font-bold hover:bg-surface"><MapPin class="h-4 w-4" />Check in</Link>
        </Show>
        {/* the nav scrolls on its own when a hub's pages run past the window; the account panel stays at the bottom */}
        <nav class="-mx-1 flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto px-1 scrollbar-thin" aria-label="Main">
          <For each={HUBS}>{(h) => {
            const on = () => !offMap() && hub().id === h.id;   // a 404 belongs to no hub
            return (<>
              <Link to={h.to as any} data-active={on() ? "true" : undefined} class={cn("flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm transition",
                on() ? "bg-action/10 font-semibold text-sky-ink shadow-[inset_3px_0_0_var(--sea)]" : "text-muted hover:bg-surface hover:text-ink")}>
                <h.icon class="h-4 w-4" />{h.label}</Link>
              <Show when={on() && h.pages.length}>
                <div class="mb-1 ml-5 flex flex-col border-l pl-2" data-testid={`subnav-${h.id}`}>
                  <For each={pagesOf(h, cfg.data?.features)}>{(p) => (
                    <Link to={p.to as any} class={cn("rounded-lg px-2.5 py-1.5 text-[13px] transition", active(p.to) ? "font-semibold text-ink" : "text-muted hover:text-ink")}>{p.label}</Link>)}</For>
                </div>
              </Show>
            </>);
          }}</For>
          <div class="my-2 border-t" />
          <For each={extras()}>{(item) => (<>
            <Link to={item.to} aria-current={active(item.to) ? "page" : undefined} class={cn("flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm transition",
              active(item.to) ? "bg-action/10 font-semibold text-sky-ink" : "text-muted hover:bg-surface hover:text-ink")}>
              <item.icon class="h-4 w-4" />{item.label}
              <Show when={item.to === "/account" && approved(ses.data) && ["auth_error", "error"].includes(status.data?.engine?.state)}><span class="ml-auto h-2 w-2 rounded-full bg-danger" /></Show>
            </Link>
            {/* inside the admin, its sections open under it, grouped by the job at hand */}
            <Show when={item.to === "/administration" && adminSectionOf(loc().pathname)}>{(cur) => (
              <div class="mb-1 ml-5 flex flex-col border-l pl-2" data-testid="subnav-admin" aria-label="Admin sections">
                <For each={ADMIN_GROUPS}>{(g) => (<>
                  <div class="px-2.5 pb-0.5 pt-2 text-[10px] font-semibold text-muted/70">{g.label}</div>
                  <For each={g.sections}>{(s) => (
                    <Link to={adminPath(s.id) as any} aria-current={cur().id === s.id ? "page" : undefined} title={s.what}
                      class={cn("flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-[13px] transition", cur().id === s.id ? "bg-surface font-semibold text-ink" : "text-muted hover:text-ink")}>
                      <s.icon class="h-3.5 w-3.5" />{s.label}
                      <Show when={queue.data?.[s.id]}><span class="ml-auto rounded-full bg-warning px-1.5 text-[10px] font-semibold text-on-action" aria-label={`${queue.data![s.id]} waiting`} data-testid={`admin-badge-${s.id}`}>{queue.data![s.id]}</span></Show></Link>)}</For>
                </>)}</For>
              </div>)}</Show>
          </>)}</For>
        </nav>
        <div class="mt-auto space-y-3 px-1">
          <Show when={approved(ses.data) && status.data}>
            {(s) => {
              const paused = () => { const p = activePause(s().sync?.pause); return p?.blocked ? p : null; };
              return (
              <Link to="/account" class="block rounded-xl border bg-paper p-3 text-xs">
                <div class="flex items-center gap-2 font-medium">
                  <span class={cn("h-2 w-2 rounded-full", paused() ? "bg-warning" : s().engine.state === "running" ? "animate-pulse bg-sea-ink" : s().engine.state === "auth_error" || s().engine.state === "error" ? "bg-danger" : "bg-muted/40")} />
                  {paused() ? "Paused" : s().engine.state === "error" ? "Sync error" : s().engine.state === "running" || s().engine.state === "paused" ? "Syncing" : s().engine.state === "auth_error" ? "Reconnect needed" : s().engine.state === "finished" ? "Up to date" : "Idle"}
                  <span class="ml-auto tabular-nums text-muted">{s().sync?.eta_text}</span>
                </div>
                <Show when={paused()}>{(p) => (
                  <div class="mt-1 text-muted" data-testid="sidebar-paused">
                    {p().groups.length ? "Rate limited" : "Foursquare credits"} · resumes {resumes(p().until)}</div>
                )}</Show>
                <div class="mt-1 text-muted tabular-nums">{(s().totals?.checkins ?? 0).toLocaleString()} checkins · {(s().totals?.saved ?? 0).toLocaleString()} saved</div>
              </Link>
              );
            }}
          </Show>
          <Show when={ses.data}>
            <Show when={ses.data?.user} fallback={
              <a href={LOGIN} class="flex items-center justify-center gap-2 rounded-xl border border-field-border px-3 py-2.5 text-sm font-bold hover:bg-surface">
                <LogIn class="h-4 w-4" />Sign in</a>}>
              {(u) => (
                <div class="flex items-center gap-2.5 rounded-xl border bg-paper p-2.5">
                  <Show when={u().photo} fallback={<div class="h-8 w-8 rounded-full bg-surface" />}>
                    <img src={u().photo} alt="" class="h-8 w-8 rounded-full object-cover" referrerpolicy="no-referrer" />
                  </Show>
                  <div class="min-w-0 flex-1 leading-tight">
                    <div class="truncate text-sm font-semibold">{u().name}</div>
                    <div class="text-[11px] text-muted">{u().status === "approved" ? (u().is_owner ? "Administrator" : "Explorer") : "Beta · pending"}</div>
                  </div>
                  <button onClick={logout} title="Sign out" class="rounded-lg p-1.5 text-muted hover:bg-surface hover:text-ink"><LogOut class="h-4 w-4" /></button>
                </div>
              )}
            </Show>
          </Show>
        </div>
      </aside>
      <SearchOverlay />
      <main id="main" tabindex="-1" class="flex min-h-screen min-w-0 flex-1 flex-col outline-none" data-section={sectionOf(loc().pathname)}>
        <Show when={!online()}><div role="status" class="sticky top-0 z-30 bg-warning px-4 py-1.5 text-center text-xs font-semibold text-on-action">You're offline: showing the copy saved on this device.</div></Show>
        <Show when={online() && serverOffline()}>{(at) => (
          <div role="status" data-testid="server-offline" class="sticky top-0 z-30 bg-warning px-4 py-1.5 text-center text-xs font-semibold text-on-action">
            Internet Adventurer is in offline mode while a service recovers: showing data saved {new Date(at()).toLocaleString()}; changes are paused.</div>)}</Show>
        <div class="sticky top-0 z-20 flex items-center gap-2 border-b bg-paper/85 px-3 py-2 backdrop-blur md:hidden">
          <Link to="/" aria-label="Home"><Logo class="h-8 w-8 shrink-0 rounded-lg" /></Link>
          <span class="min-w-0 flex-1 truncate font-display text-base font-semibold">{hub().label}</span>
          <SearchButton class="h-10 w-10 shrink-0" />
          <Show when={ses.data?.user}><Link to="/check-in" aria-label="Check in" class="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-field-border hover:bg-surface"><MapPin class="h-[18px] w-[18px]" /></Link></Show>
          <Show when={ses.data && !ses.data.user} fallback={
            <Show when={ses.data?.user}><Link to="/account" aria-label="Account" class="grid h-10 w-10 place-items-center rounded-full text-muted hover:bg-surface"><Settings class="h-[18px] w-[18px]" /></Link></Show>}>
            <a href={LOGIN} class="whitespace-nowrap rounded-full border border-field-border px-3.5 py-2 text-sm font-bold hover:bg-surface">Sign in</a></Show>
        </div>
        {/* the brand header (wider screens): the four places a member reaches for most, and where the data comes from */}
        <header class="sticky top-0 z-20 hidden items-center gap-1 border-b bg-paper/85 px-6 py-2 shadow-[var(--shadow-hairline)] backdrop-blur md:flex md:px-10" data-testid="brand-header">
          <nav aria-label="Quick links" class="flex items-center gap-1 text-sm">
            <For each={approved(ses.data) ? MEMBER_LINKS : VISITOR_LINKS}>{(l) => (
              <Link to={l.to as any} class={cn("rounded-full px-3 py-1.5 font-medium hover:bg-surface", active(l.to) ? "bg-surface text-ink" : "text-muted")}
                aria-current={active(l.to) ? "page" : undefined}>{l.label}</Link>)}</For>
          </nav>
          <div class="ml-auto"><SearchButton class="h-9 w-9" /></div>
        </header>
        <Show when={hub().pages.length > 1}>
          <div class="sticky top-[57px] z-10 flex gap-1.5 overflow-x-auto border-b bg-paper/85 px-3 py-2 backdrop-blur md:hidden" aria-label={`${hub().label} pages`}>
            <For each={hub().pages}>{(p) => <Link to={p.to as any} class={cn("whitespace-nowrap rounded-full px-3.5 py-2 text-xs", active(p.to) ? "bg-action text-on-action" : "bg-surface text-muted")}>{p.label}</Link>}</For>
          </div>
        </Show>
        <div class="page-frame mx-auto w-full max-w-[1600px] flex-1 px-6 py-6 md:px-10">
          <Show when={approved(ses.data) || isPublic(loc().pathname) || !isKnownPath(loc().pathname, Object.keys(router.routesByPath))
            || (!!ses.data?.user && loc().pathname === "/account")}
            fallback={<SignInCard pending={!!ses.data?.user} />}>
            <Show when={!loc().pathname.startsWith("/administration") && adminFor(loc().pathname)}>{(m) => (
              <div class="-mt-4 mb-4 flex justify-end"><AdminLink to={adminPath(m()[0])} label={`Manage in admin: ${m()[1]}`} /></div>)}</Show>
            <Outlet />
            <Show when={ses.data?.user?.fsq_id && showsFoursquareData(loc().pathname)}><FoursquareCredit /></Show>
            <Show when={!loc().pathname.startsWith("/administration") && hub().pages.filter((p) => !active(p.to)).length}>
              <nav class="mt-12 border-t pt-5 text-sm" aria-label={`More in ${hub().label}`} data-testid="related">
                <div class="mb-2 text-xs font-semibold text-muted">More in {hub().label}</div>
                <div class="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  <For each={hub().pages.filter((p) => !active(p.to)).slice(0, 6)}>{(p) => (
                    <Link to={p.to as any} class="rounded-2xl border p-3 transition hover:border-action/40">
                      <div class="font-medium">{p.label}</div><div class="mt-0.5 text-xs text-muted">{p.blurb}</div></Link>)}</For>
                </div>
              </nav>
            </Show>
            <JobPanel />
          </Show>
        </div>
        <nav aria-label="Hubs" data-testid="tabbar" class="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t bg-paper/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl md:hidden">
          <For each={HUBS}>{(h) => (
            <Link to={h.to as any} data-active={hub().id === h.id ? "true" : undefined}
              class={cn("flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] transition", hub().id === h.id ? "font-semibold text-sky-ink" : "text-muted")}>
              <h.icon class={cn("h-5 w-5 transition", hub().id === h.id && "scale-110")} />{h.short}</Link>)}</For>
        </nav>
        <footer class="mx-auto mt-auto mb-16 md:mb-0 flex w-full max-w-[1600px] flex-wrap items-center gap-x-4 gap-y-1 border-t px-6 py-6 md:px-10 text-xs text-muted md:px-8">
          <Logo class="h-5 w-5 rounded-md" /><span class="font-display font-semibold text-ink">Internet Adventurer</span>
          <span class="inline-flex items-center gap-1.5">
            <span data-testid="footer-operator">© {new Date().getFullYear()} <a href="https://dustinwhittle.com" target="_blank" rel="noopener" class="font-medium text-ink hover:text-sky-ink">{AUTHOR}</a></span>
            <span>· a personal project, with no guarantees</span>
          </span>
          <Link to="/privacy-policy" class="hover:text-ink">Privacy Policy</Link>
          <Link to="/terms-of-use" class="hover:text-ink">Terms of Use</Link>
          <Link to="/contact" class="hover:text-ink">Contact</Link>
          <Link to="/platform" class="hover:text-ink">Developers</Link>
          <Link to="/built-with" class="hover:text-ink">Built with</Link>
          <Link to="/open" class="hover:text-ink">About</Link>
          <Link to="/legal" class="hover:text-ink">Legal &amp; data</Link>
          <Link to="/open/contribute" class="hover:text-ink">{t("footer.contribute")}</Link>
          <label class="inline-flex items-center gap-1"><span class="sr-only">{t("lang.label")}</span>
            <select value={locale()} onChange={(e) => setLocale(e.currentTarget.value as Locale)} class="rounded-md border bg-paper px-1.5 py-0.5 text-xs" data-testid="locale" aria-label={t("lang.label")}>
              <For each={LOCALES}>{(l) => <option value={l.id} lang={l.id}>{l.name}</option>}</For></select></label>
          <span>Non-commercial</span>
          <label class="inline-flex items-center gap-1"><span>Theme</span>
            <select value={themeChoice()} onChange={(e) => setThemeChoice(e.currentTarget.value as ThemeChoice)} class="rounded-md border border-field-border bg-paper px-1.5 py-0.5 text-xs" data-testid="theme">
              <For each={["device", "light", "dark"] as ThemeChoice[]}>{(c) => <option value={c}>{THEME_LABEL[c]}</option>}</For></select></label>
        </footer>
      </main>
    </div>
    </Show>
  );
}

/** All a visitor sees while the public site is disabled: the logo (the same as off.html, which page loads get). */
function SiteOff() {
  return (
    <main class="grid min-h-screen place-items-center bg-paper" data-testid="site-off">
      <Logo class="h-24 w-24" title={SITE_NAME} />
    </main>
  );
}

/** Progress of a background download (backup or photo ZIP), on every page while it runs. */
function JobPanel() {
  const pct = () => { const j = job(); return j && j.total ? Math.round((100 * j.done) / j.total) : 0; };
  return (
    <Show when={job()}>
      {(j) => (
        <div role="status" data-testid="job-panel" class="fixed bottom-4 right-4 z-50 w-80 rounded-3xl border bg-paper p-4 text-sm shadow-(--shadow-lift)">
          <div class="flex items-center justify-between gap-2">
            <span class="font-semibold">{j().label}</span>
            <Show when={j().status === "running"} fallback={<button class="text-xs text-muted hover:text-ink" onClick={dismissJob}>Close</button>}>
              <button class="text-xs text-muted hover:text-danger" onClick={cancelJob}>Cancel</button></Show>
          </div>
          <Show when={j().status === "running"} fallback={<p class={`mt-1 text-xs ${j().status === "error" ? "text-danger" : "text-sea-ink"}`}>{j().message}</p>}>
            <div class="mt-1 text-xs text-muted">{j().phase}{j().total ? ` · ${j().done.toLocaleString()} of ${j().total.toLocaleString()}` : ""}</div>
            <div class="mt-2 h-1.5 overflow-hidden rounded-full bg-surface"><div class="h-full rounded-full bg-action transition-[width]" style={{ width: `${pct()}%` }} /></div>
            <p class="mt-2 text-[11px] text-muted">Keep this tab open; you can keep browsing.</p>
          </Show>
        </div>
      )}
    </Show>
  );
}
