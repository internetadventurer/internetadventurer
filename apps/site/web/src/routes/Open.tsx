/**
 * /open: the foundations and philosophy section. Why we're open, how the community works, the data we use and give
 * back, how the platform is built, the source, and federation. Each page says plainly what is live today and what is
 * coming, so nothing here promises more than the site does.
 */
import { createSignal, For, Show } from "solid-js";
import type { JSX } from "@solidjs/web";
import { Link, useLocation } from "@tanstack/solid-router";
import { Award, BookOpenCheck, Building2, Code2, HandHeart, Compass, Database, FlaskConical, Heart, Layers, Network, Scale, Terminal, Users } from "@lucide/solid";
import { useQuery } from "@tanstack/solid-query";
import { errText, get, put } from "~/lib/api";
import { num, t, tOr } from "~/lib/i18n";
import { approved, LOGIN, useSession } from "~/lib/session";
import { n } from "~/lib/utils";
import { PUBLIC_FLOWS as FLOWS } from "~/lib/dataflows";
import { Overridable } from "~/components/Overridable";
import { PoweredByFoursquare } from "~/components/Legal";
import { External } from "~/components/Links";

const SECTIONS = [
  { group: "Product", to: "/open/vision", label: "Vision", icon: Compass, blurb: "What we're building, the use cases only an open archive can solve, and the roadmap." },
  { group: "Product", to: "/open/philosophy", label: "Philosophy", icon: Heart, blurb: "Why we're building this, and the principles we hold to." },
  { group: "Product", to: "/open/community", label: "Community", icon: Users, blurb: "How the community works: private first, opt-in, trusted data." },
  { group: "Product", to: "/open/governance", label: "Governance", icon: Building2, blurb: "Who owns and runs it today, and the plan for an open places foundation." },
  { group: "Product", to: "/open/impact", label: "Impact", icon: Award, blurb: "What our community gives back to OpenStreetMap, Wikidata and open data." },
  { group: "Product", to: "/open/research", label: "Research", icon: FlaskConical, blurb: "All our research, in the open and sourced: the market, data sources, parks, trips, and AI versus an archive." },
  { group: "Engineering", to: "/open/platform", label: "Platform", icon: Layers, blurb: "How it's built and run, in full." },
  { group: "Engineering", to: "/open/source", label: "Source", icon: Code2, blurb: "The code, its license, and running your own copy." },
  { group: "Engineering", to: "/open/federated", label: "Federated", icon: Network, blurb: "Check-ins and friends across servers, over ActivityPub." },
  { group: "Engineering", to: "/platform", label: "Developers", icon: Terminal, blurb: "The open API, OAuth, webhooks, MCP server and SDKs, and the app gallery." },
  { group: "Data", to: "/open/data", label: "Open data", icon: Database, blurb: "The open data we stand on, and what we'll give back." },
  { group: "Data", to: "/open/contribute", label: "Contribute", icon: HandHeart, blurb: "Lawyers, accountants, utility workers and locals: add who does what, with its source." },
  { group: "Data", to: "/open/solutions", label: "Solutions guide", icon: BookOpenCheck, blurb: "What makes a good contribution, how it's checked and how you're credited." },
  { group: "Data", to: "/legal", label: "Legal & data flows", icon: Scale, blurb: "Every API and dataset, what we keep, and the terms behind each." },
] as const;
const GROUPS = ["Product", "Engineering", "Data"] as const;

const Badge = (p: { live?: boolean }) => (
  <span class={`ml-2 rounded-full px-2 py-0.5 align-middle text-[10px] font-semibold ${p.live ? "bg-good/15 text-good" : "bg-surface text-muted"}`}>
    {p.live ? "Live" : "Coming"}</span>
);

/** Each Open page: its header and the section links, then its content, which Admin › Content can replace (`page`). */
function Shell(p: { page: string; eyebrow: string; title: string; lead: string; children: JSX.Element }) {
  const loc = useLocation();
  return (
    <div class="space-y-8" data-testid="open-page">
      <section class="band-navy rounded-[28px] p-7 text-white ring-1 ring-white/10 md:p-10">
        <div class="t-label text-sea">{p.eyebrow}</div>
        <h1 class="font-display mt-2 text-4xl font-semibold leading-tight md:text-5xl">{p.title}</h1>
        <p class="mt-3 text-white/75">{p.lead}</p>
      </section>
      <nav aria-label="Open" class="space-y-2" data-testid="open-nav">
        <For each={GROUPS}>{(g, i) => (
          <div class="flex flex-wrap items-center gap-2">
            <span class="w-24 text-[11px] font-semibold text-muted">{g}</span>
            <Show when={i() === 0}><Link to="/open" class={`rounded-full px-3.5 py-1.5 text-sm ring-1 ring-line ${loc().pathname === "/open" ? "bg-action text-on-action ring-action" : "hover:bg-surface"}`}>Overview</Link></Show>
            <For each={SECTIONS.filter((s) => s.group === g)}>{(s) => (
              <Link to={s.to} aria-current={loc().pathname === s.to ? "page" : undefined}
                class={`rounded-full px-3.5 py-1.5 text-sm ring-1 ring-line ${loc().pathname === s.to ? "bg-action text-on-action ring-action" : "hover:bg-surface"}`}>{s.label}</Link>)}</For>
          </div>)}</For>
      </nav>
      <Overridable page={p.page} class="space-y-6">{p.children}</Overridable>
    </div>
  );
}

const Card = (p: { title?: string; children: JSX.Element; id?: string }) => (
  <section id={p.id} class="rounded-[24px] border bg-paper p-5 md:p-7">
    <Show when={p.title}><h2 class="font-display text-2xl font-semibold">{p.title}</h2></Show>
    <div class="mt-3 space-y-3 text-sm leading-relaxed text-muted">{p.children}</div>
  </section>
);

const List = (p: { items: [string, string, boolean?][] }) => (
  <ul class="grid gap-2 sm:grid-cols-2">
    <For each={p.items}>{([t, d, live]) => (
      <li class="rounded-2xl border p-4"><div class="font-semibold text-ink">{t}<Show when={live !== undefined}><Badge live={live} /></Show></div>
        <p class="mt-1">{d}</p></li>)}</For>
  </ul>
);

export default function OpenIndex() {
  return (
    <Shell page="open" eyebrow="About" title="Your life in places, and the open guide to every place" lead="Internet Adventurer keeps one archive of everywhere you've been, from every app and device you've used, that outlives any of them, says where every fact came from, and is shared only at the precision you choose. Alongside it is an open guide to every place: who runs what in every US state, city and street, from official sources. It's built in the open: open data in and out, an open API and federation, and open source.">
      <section class="grid gap-3 md:grid-cols-3" data-testid="about">
        <For each={ABOUT}>{([t, d]) => (
          <div class="rounded-3xl border bg-paper p-5"><div class="font-semibold">{t}</div><p class="mt-1 text-sm text-muted">{d}</p></div>)}</For>
      </section>
      <For each={GROUPS}>{(g) => (
        <section aria-labelledby={`open-${g}`} data-testid="open-group">
          <h2 id={`open-${g}`} class="font-display mb-3 text-2xl font-semibold">{g}</h2>
          <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <For each={SECTIONS.filter((s) => s.group === g)}>{(s) => (
              <Link to={s.to} class="rounded-3xl border bg-paper p-5 transition hover:border-action/40">
                <s.icon class="h-5 w-5 text-sky-ink" /><div class="mt-2 font-semibold">{s.label}</div>
                <p class="mt-1 text-sm text-muted">{s.blurb}</p></Link>)}</For>
          </div>
        </section>)}</For>
      <section class="rounded-[24px] border bg-paper p-5 md:p-7" aria-labelledby="credits" data-testid="about-credits">
        <h2 id="credits" class="font-display text-2xl font-semibold">Credits</h2>
        <div class="mt-3 space-y-3 text-sm leading-relaxed text-muted">
          <p data-testid="about-operator">A personal project of Dustin Whittle, run and paid for by him, with no company behind it and no
            guarantees. The long-term plan is for donations to make it self-funded and for an independent non-profit foundation to own it,
            so it outlasts any one person. <Link to="/open/governance" class="text-sky-ink hover:underline">How that would work</Link>.</p>
          <p>Made by <a href="https://dustinwhittle.com" target="_blank" rel="noopener" class="text-sky-ink hover:underline">Dustin Whittle</a>, built
            together with Claude. Place knowledge comes from open data, every source credited on <Link to="/built-with" class="text-sky-ink hover:underline">Built with</Link> and
            in <Link to="/legal" class="text-sky-ink hover:underline">Legal &amp; data flows</Link>.</p>
          <p class="flex flex-wrap items-center gap-2"><PoweredByFoursquare class="font-semibold text-ink hover:text-sky-ink" />
            <span>Imports from Foursquare and Swarm, with each member's permission. Foursquare® and its logos are trademarks of Foursquare Labs, Inc.;
              their use doesn't mean Foursquare endorses Internet Adventurer.</span></p>
        </div>
      </section>
    </Shell>
  );
}

/** What it is, in three lines: the vision's two layers and who AI answers to. */
const ABOUT: [string, string][] = [
  ["A private layer", "Your own relationship to places: check-ins, visits, trails, photos and trips from every source, private by default, exportable in full, yours to delete."],
  ["A public layer", "Open knowledge about places, from countries to streets: who supplies power and water, who collects each tax, where to register and vote, each with its official source. Built on open data and improved by people who know."],
  ["Like a library", "Free to use, kept for the long term, and better the more people care for it. AI is a client of both layers, never the product."],
];

/** @public loaded by name from the router */
export function Philosophy() {
  return (
    <Shell page="open-philosophy" eyebrow="Open · Philosophy" title="Everywhere you've been, everything worth seeing" lead="Why this exists, in the founder's words, and the principles every part of it follows.">
      <Card title="Why I'm building this" id="founder">
        <p>My family sparked my curiosity on road trips. That curiosity never switched off: what's around the next bend, what's
          worth seeing, who's there. Some of the best times of my life since have been with friends, chasing that same sense of
          adventure.</p>
        <p>I loved Foursquare. Then, like so much else, it went the way of enshittification: big companies killing the products
          people loved, and everyone just trying to make a buck or make the business work. I got tired of never getting the
          thing I actually wanted.</p>
        <p>Now I have the chance to make it happen, for everyone.</p>
        <p class="font-medium text-ink">Dustin Whittle, founder</p>
      </Card>
      <Card title="Principles">
        <List items={[
          ["Yours", "Your history is yours: import it, export all of it, delete it. Nothing is sold, ever."],
          ["Import, not lock-in", "Bring your past from anywhere and take it anywhere. Connections only make re-imports easier."],
          ["Open data, every fact credited", "We build on open data and say where each fact comes from, with its license."],
          ["Defensible from the start", "We use open data with credit, your own data with your permission, and links out for everything else."],
          ["Private first", "Nothing about you is public until you choose; the community sees only what you opt into."],
          ["Free, and built to last", "No paid tiers, no ads, no paywall, and a design that keeps running if any one company changes course."],
        ]} />
      </Card>
      <Card title="Where it's headed">
        <p>Read the full <Link to="/use-cases" class="text-sky-ink underline">roadmap</Link> and how we'll get there on the{" "}
          <Link to="/open/platform" class="text-sky-ink underline">platform</Link> page.</p>
      </Card>
    </Shell>
  );
}

/** @public loaded by name from the router */
export function Community() {
  return (
    <Shell page="open-community" eyebrow="Open · Community" title="A community you choose to join" lead="Explorers who chose to share, compared with each other and with the world's best places. Private first, trusted data, no gatekeepers.">
      <Card title="How it works">
        <List items={[
          ["Totals, not tracks", "Community pages are built from totals and favourites. Your checkins, times and homes are never public.", true],
          ["One switch to go private", "Your explorer page can be turned off at any time, and your totals leave the boards.", true],
          ["Leaderboards and best places", "Countries, cities, parks and wonders, and the community's favourite places.", true],
          ["Opt in, feature by feature", "Each community feature asks first: boards, best places, guides, taste matching.", false],
          ["Circles", "Friends, close friends and family each see exactly as much as you choose.", false],
          ["Members' guides", "Share lists and guides once you've ranked enough places to make them worth reading.", false],
        ]} />
      </Card>
      <Card title="Trust without gatekeeping">
        <p>Imports and visits are trusted, so the data has authority. Every visit records where it came from: the source, the
          import or device, when it happened and when we received it. There is no manual verification.</p>
        <p>Only blatant abuse is held back from community counts, never deleted: impossible travel (two places farther apart than
          any flight could cover in the time between them) and mass check-ins at one moment. Checking in late, after a day
          offline, is fine: a batch keeps its own times and passes if the travel between them is possible. Anyone flagged sees
          why and can ask for a review.</p>
      </Card>
      <Card title="Safety">
        <p>Coming with circles: an emergency circle that sees your last-seen page (last check-in, live point, photo, import or a
          friend's report, each with its time and source), a Check In timer that alerts them if you don't mark yourself safe, and
          an SOS link. Free, off until you set it up, and it never calls emergency services for you.</p>
      </Card>
    </Shell>
  );
}

/** @public loaded by name from the router */
export function OpenData() {
  const open = FLOWS.filter((f) => f.kind === "open");
  return (
    <Shell page="open-data" eyebrow="Open · Data" title="Standing on open data, giving it back" lead="Every place, park and boundary starts from open data, credited under its license. What we resolve from it goes back to the commons.">
      <Card title="What we use">
        <ul class="grid gap-2 sm:grid-cols-2">
          <For each={open}>{(f) => (
            <li class="rounded-2xl border p-4"><div class="font-semibold text-ink">
              <a href={f.url} target="_blank" rel="noopener" class="hover:underline">{f.name}</a><Badge live={f.status === "live"} /></div>
              <p class="mt-1">{f.what}</p>
              <p class="mt-1 text-xs">{f.terms.map((t, i) => <>{i ? " · " : ""}<a class="text-sky-ink underline" href={t.url} target="_blank" rel="noopener">{t.label}</a></>)}</p></li>)}</For>
        </ul>
        <p>The full list, including the services we call and the sites we only link to, is on <Link to="/data" class="text-sky-ink underline">/data</Link>.</p>
      </Card>
      <Card title="Our own dataset: place research and the atlas">
        <p>Criteria, researched values (each with its source, read or found, and when it's next due), ranking profiles, the visa
          relation and the authorities archive, CC0, with its coverage criterion by criterion; and the atlas, every country's
          canonical record with each fact in context.</p>
        <p><Link to="/open/data/places" class="text-sky-ink underline" data-testid="open-data-places-link">Our place research, its coverage and how to add to it</Link> ·
          {" "}<a class="text-sky-ink underline" href="/api/v1/public/opendata/download">download the release</a> ·
          {" "}<a class="text-sky-ink underline" href="/api/v1/public/canonical/countries">download the atlas of countries</a></p>
      </Card>
      <Card title="Giving it back">
        <List items={[
          ["Public API", "Our resolved place index by id, nearby, search and designation, free.", false],
          ["Monthly archive", "Parquet and GeoJSON, with a manifest of every source and license.", false],
          ["One layer per license", "Share-alike sources (OpenStreetMap) ship as their own ODbL layer; restricted sources are never included.", false],
          ["Fixes upstream", "Corrections to Wikidata and OpenStreetMap found through resolved history, sent by people.", false],
          ["Community roll-up", "Every aggregate the site publishes, as one JSON file anyone can download today.", true],
        ]} />
        <p>Member data never goes into the open archive; community aggregates only when opted in and above a minimum group size.</p>
      </Card>
    </Shell>
  );
}

/** @public loaded by name from the router */
export function Platform() {
  return (
    <Shell page="open-platform" eyebrow="Open · Platform" title="How it's built, in full" lead="A small, lean platform that watches its own bill, survives its dependencies and keeps your data apart from everyone else's.">
      <Card title="Today">
        <List items={[
          ["Web app and API", "SolidJS on the front, Hono on the server, Postgres with row-level security so each member reads only their own rows.", true],
          ["Runs lean", "Cost modes that switch to low-cost on their own, a database that sleeps between jobs, and a monthly clean-up of stale resources.", true],
          ["Stays up", "Offline mode serves saved copies if the database stops answering; daily backups to a separate bucket.", true],
          ["Open data index", "Our own copy of Foursquare Open Source Places, read in ranges straight from storage.", true],
        ]} />
        <p>Every library, service and dataset is on <Link to="/built-with" class="text-sky-ink underline">Built with</Link>.</p>
      </Card>
      <Card title="Next">
        <List items={[
          ["Location layer", "Every member's raw points, stays and trips from every import, with resolved places on top.", false],
          ["Cloud independence", "The same app on any cloud: free tiers by default, Kubernetes with a standby elsewhere when it grows.", false],
          ["Apps", "iPhone and Android on one shared core, watch apps, and a Mac app that runs AI and heavy processing locally.", false],
          ["Federation", "Our own check-ins over ActivityPub.", false],
        ]} />
      </Card>
    </Shell>
  );
}

/** @public loaded by name from the router */
export function Source() {
  const q = useQuery(() => ({ queryKey: ["contribute"], queryFn: () => get("/api/v1/public/contribute") }));
  return (
    <Shell page="open-source" eyebrow="Open · Source" title="Open source, and how to help" lead="Two repositories make Internet Adventurer: everything that runs it, and the open place research. Here is what each holds, the work waiting to be picked up, and who has helped so far.">
      <Card title="The repositories">
        <ul class="grid gap-3 md:grid-cols-2" data-testid="repositories">
          <For each={q.data?.repositories ?? []}>{(r: any) => (
            <li class="rounded-2xl border p-4"><div class="font-semibold text-ink"><Code2 class="mr-1 inline h-4 w-4 text-sky-ink" />{r.name}</div>
              <p class="mt-1">{r.what}</p><p class="mt-1 text-xs">Start with {r.start} · {r.licence}</p></li>)}</For>
        </ul>
        <p>The repositories are public on GitHub, with their full history: <a class="text-sky-ink underline" href="https://github.com/internetadventurer/internetadventurer" target="_blank" rel="noopener">the code</a> and <a class="text-sky-ink underline" href="https://github.com/internetadventurer/data" target="_blank" rel="noopener">the research data</a>.
          Open an issue or a pull request, or help through the site, as below. The code is licensed under the <a class="text-sky-ink underline" href="https://www.gnu.org/licenses/agpl-3.0.html" target="_blank" rel="noopener">GNU AGPL v3.0</a>,
          so anyone can run, study and improve it, and every hosted copy stays as open as this one; the research data is CC0.</p>
      </Card>
      <Card title="Ways to contribute">
        <List items={[
          ["Suggest a fact", "On any place page: a researched fact needs the page that shows it. An editor checks it, then it joins the open data (CC0).", true],
          ["Research a batch", "Take a list of gaps below and follow the research prompt, by hand or with an agent; submit the run file as a pull request.", false],
          ["Add an authority", "Who issues driving, boating and pilot licences, who runs taxes and company registration: one file per jurisdiction, from official pages.", false],
          ["Improve the code", "Issues and pull requests, every change through the same tests we use (server tests, browser tests and an unused-code check).", false],
          ["Fix upstream", "Link your OpenStreetMap and Wikimedia accounts in Account › Connections; your edits count here.", true],
        ]} />
        <p>Every source we stand on is credited on <Link to="/built-with" class="text-sky-ink underline">Built with</Link>; the research and its coverage are on <Link to="/open/data/places" class="text-sky-ink underline">our place research</Link>.</p>
      </Card>
      <Card title="Work to pick up">
        <Show when={q.data} fallback={<p>Loading…</p>}>{(d) => (
          <div class="space-y-3" data-testid="work">
            <div class="grid gap-3 sm:grid-cols-3">
              <div class="rounded-2xl border p-4"><div class="text-xs">Facts still missing</div><div class="font-display text-2xl font-semibold text-ink">{n(d().work.missing)}</div></div>
              <div class="rounded-2xl border p-4"><div class="text-xs">Found, waiting to be read on the source</div><div class="font-display text-2xl font-semibold text-ink">{n(d().work.found)}</div></div>
              <div class="rounded-2xl border p-4"><div class="text-xs">Countries with no authorities yet</div><div class="font-display text-2xl font-semibold text-ink">{n(d().work.countries_without_authorities)} <span class="text-sm font-normal">of {d().work.countries}</span></div></div>
            </div>
            <div><div class="mb-1 text-sm font-semibold text-ink">The biggest gaps</div>
              <ul class="space-y-1 text-sm"><For each={d().work.gaps}>{(g: any) => <li class="flex justify-between gap-2 border-b py-1"><span>{g.label} <span class="text-xs">· {g.level}</span></span><span class="tabular-nums">{n(g.missing)} of {n(g.places)} missing</span></li>}</For></ul></div>
            <p class="text-xs">Countries without authorities include {d().work.sample_without_authorities.join(", ")}. {d().work.pending_suggestions} suggestions are waiting for an editor.</p>
          </div>)}</Show>
      </Card>
      <Card title="Contributors and impact">
        <Show when={q.data} fallback={<p>Loading…</p>}>{(d) => (
          <div class="space-y-3" data-testid="impact">
            <div class="grid gap-3 sm:grid-cols-4">
              <div class="rounded-2xl border p-4"><div class="text-xs">Members' facts accepted</div><div class="font-display text-2xl font-semibold text-ink">{n(d().impact.community_facts?.approved ?? 0)}</div></div>
              <div class="rounded-2xl border p-4"><div class="text-xs">OpenStreetMap edits since linking</div><div class="font-display text-2xl font-semibold text-ink">{n(d().impact.totals?.osm_since ?? 0)}</div></div>
              <div class="rounded-2xl border p-4"><div class="text-xs">Wikidata edits since linking</div><div class="font-display text-2xl font-semibold text-ink">{n(d().impact.totals?.wikidata_since ?? 0)}</div></div>
              <div class="rounded-2xl border p-4"><div class="text-xs">Research runs</div><div class="font-display text-2xl font-semibold text-ink">{d().impact.research.reduce((s: number, r: any) => s + r.runs, 0)}</div></div>
            </div>
            <div><div class="mb-1 text-sm font-semibold text-ink">Research by author</div>
              <ul class="space-y-1 text-sm"><For each={d().impact.research}>{(r: any) => <li class="flex justify-between gap-2 border-b py-1"><span>{r.by}</span><span class="tabular-nums">{r.runs} run{r.runs === 1 ? "" : "s"} · {n(r.values)} values</span></li>}</For></ul></div>
            <Show when={d().impact.leaderboard?.length}><p class="text-sm">Top contributors: {d().impact.leaderboard.slice(0, 10).map((x: any) => `@${x.handle}`).join(", ")}. The full board is on <Link to="/open/impact" class="text-sky-ink underline">Impact</Link>.</p></Show>
          </div>)}</Show>
      </Card>
    </Shell>
  );
}

/** @public loaded by name from the router */
export function Federated() {
  return (
    <Shell page="open-federated" eyebrow="Open · Federated" title="Check-ins without a gatekeeper" lead="Your map should never again depend on one company. Our own check-ins will travel over ActivityPub, the open W3C standard behind Mastodon.">
      <Card title="How it will work">
        <List items={[
          ["You are an actor", "Every member gets an address like @you@internetadventurer.com that other servers can follow.", false],
          ["Check-ins are activities", "Each check-in is an Arrive activity on a Place, addressed to exactly the circles you choose.", false],
          ["Friends are approved follows", "Nobody follows you without your say-so.", false],
          ["Public posts travel anywhere", "Public check-ins show up on Mastodon and other ActivityPub apps as posts.", false],
          ["Private stays private", "Non-public check-ins go only to servers whose members you've allowed; live location never leaves its circle's servers.", false],
          ["Run your own server", "Any copy of Internet Adventurer can federate with any other.", false],
        ]} />
        <p><a class="text-sky-ink underline" href="https://www.w3.org/TR/activitypub/" target="_blank" rel="noopener">The ActivityPub standard</a> ·{" "}
          <a class="text-sky-ink underline" href="https://www.w3.org/TR/activitystreams-vocabulary/" target="_blank" rel="noopener">Activity Vocabulary (Arrive, Place)</a></p>
      </Card>
    </Shell>
  );
}

/** @public loaded by name from the router */
export function Impact() {
  const q = useQuery(() => ({ queryKey: ["impact"], queryFn: () => get("/api/v1/public/impact") }));
  return (
    <Shell page="open-impact" eyebrow="Open · Impact" title="What we give back" lead="Our members improve the open maps and data everyone relies on. These are real edits, counted from OpenStreetMap and Wikidata themselves since each member linked their account.">
      <Show when={q.data} fallback={<Card><p>Loading…</p></Card>}>{(d) => (<>
        <div class="grid gap-3 sm:grid-cols-4" data-testid="impact-totals">
          <For each={[[d().totals.contributors, "contributors"], [d().totals.osm_since, "OpenStreetMap changesets"], [d().totals.wikidata_since, "Wikidata edits"],
            [d().community_facts.approved, "community facts shared (CC0)"]] as [number, string][]}>{([v, l]) => (
            <div class="rounded-3xl border bg-paper p-5"><div class="text-3xl font-semibold tabular-nums">{n(v)}</div><div class="mt-1 text-sm text-muted">{l}</div></div>)}</For>
        </div>
        <Card title="Contributors">
          <Show when={d().leaderboard.length} fallback={<p>No public contributors yet. Link your OpenStreetMap or Wikidata account from your Account page to be the first.</p>}>
            <ol class="divide-y" data-testid="impact-board">
              <For each={d().leaderboard}>{(r: any, i) => (
                <li class="flex flex-wrap items-center gap-3 py-2.5">
                  <span class="w-6 text-right font-semibold tabular-nums text-muted">{i() + 1}</span>
                  <Link to="/users/$handle" params={{ handle: r.handle }} class="font-medium text-ink hover:text-sky-ink">{r.name}</Link>
                  <span class="text-xs">{r.badges.join(" · ")}</span>
                  <span class="ml-auto text-sm tabular-nums">{n(r.since)} since linking{r.osm != null ? ` · ${n(r.osm)} OSM` : ""}{r.wikidata != null ? ` · ${n(r.wikidata)} Wikidata` : ""}</span>
                </li>)}</For>
            </ol>
          </Show>
          <p class="text-xs">Only members with a public profile appear here; totals count everyone. Counts come from each project's public API and refresh daily.</p>
        </Card>
        <Card title="How to contribute">
          <List items={[
            ["Link your accounts", "From Account › Connections, sign in to OpenStreetMap or Wikimedia (we never see your password). You become a Contributor.", true],
            ["Fix what's missing", "Every place page lists missing or stale facts with a link to edit them at the source. Fixes made there show up here at the next refresh.", true],
            ["Share what you know", "Add a local tip, the best time to visit or what a place is known for. After review it's shared as open data (CC0).", true],
            ["Earn badges", "Contributor, Mapper, Data editor, then Regular, Cartographer and Atlas maker as your edits since linking grow.", true],
          ]} />
        </Card>
      </>)}</Show>
    </Shell>
  );
}


const Src = (p: { href: string; children: JSX.Element }) => <a href={p.href} rel="noopener" class="text-sky-ink hover:underline">{p.children}</a>;
const USE_CASES: [string, string, boolean][] = [
  ["Rescue a check-in history", "Bring your whole history in before its app changes, and keep it readable whatever happens upstream.", true],
  ["Rebuild lost timeline years", "Check-ins, photos and GPS files act as independent witnesses of where you were, each labelled by its source.", false],
  ["One event, many witnesses", "A check-in, a GPS stop, a workout and photos from the same hour become one visit.", false],
  ["Lifetime statistics that are lifetime", "First and last visits, countries, cities and streaks across every source, not one app's slice.", true],
  ["Personal place memory", "When were you last here, and with whom: across sources and devices, in a browser.", true],
  ["Assistant access you control", "Your merged archive behind scoped credentials you can revoke, for your own apps and AI assistants.", true],
  ["Retroactive journeys", "Publish a trip from years ago from whatever traces exist, showing only what you choose.", true],
  ["Circles with graded visibility", "The same history at different precision for a partner, family, friends and the public.", true],
  ["Recommendations from people you trust", "Places your circles have actually been near here, from real visits, with no ads.", false],
  ["Federated check-ins", "Share from your own archive over an open protocol, so the social surface is replaceable.", true],
  ["A portable legacy", "A complete, documented export of a life's places that someone else can open.", false],
  ["Giving back to open place data", "Confirmations from people who were there, shared only as totals over many members.", false],
];
const ROADMAP: [string, string, string, string][] = [
  ["Product", "Rescue-grade check-in import; Google Timeline import; days per country; the developer portal and first apps", "A delay per circle; cited answers over your own archive; a quiet digest; trips as shared projects with tasks and goals; recommendations from your circles", "An assistant in the chat apps you already use; rules for your archive; a developer showcase; handing an archive on"],
  ["Engineering", "A published export schema with round-trip tests; sign-in for third-party apps; webhooks for new check-ins", "Merging witnesses with a confidence; search ranked by distance, recency and company; richer check-in federation; privacy zones with published tests", "Ingest from open trackers; an action log for every assistant step; a documented path to run your own copy"],
  ["Data", "A place snapshot and every known id on each check-in; a source and license on every field", "A concordance of ids across OpenStreetMap, Overture, Foursquare and Wikidata for visited places", "\"Last seen open\" totals published openly; member-approved notes to OpenStreetMap; best-of lists that show their evidence"],
];

/** @public loaded by name from the router */
export function Vision() {
  return (
    <Shell page="open-vision" eyebrow="Open · Product" title="The record of a life's places, owned by the person who lived it" lead="One archive of your check-ins, visits, trails, photos and trips that outlives any app, says where every fact came from, and is shared only as precisely as you choose.">
      <Card title="What we're building">
        <p>Internet Adventurer is like a library rather than a bookshop: free to use, kept for the long term, and better the more people care for it. It has two layers.</p>
        <List items={[["Yours", "Your own relationship to places. Private by default, exportable in full, and yours to delete."], ["Everyone's", "Open knowledge about places, built on open data and improved by people who have actually been there."]]} />
        <p>The products people trusted with their location history are silos, and a silo's owner can change the rules: apps change hands, timelines move onto a single device, exports lose detail. An open project can make a different promise, and be held to it.</p>
      </Card>
      <Card title="Use cases only an open archive can solve" id="use-cases">
        <p>Each of these needs more than one source, many years of history, open place identity, or your control over who sees what. Usually several at once.</p>
        <List items={USE_CASES} />
      </Card>
      <Card title="Where AI fits">
        <p>AI is a client of the archive, not the product. Three ideas guide it.</p>
        <List items={[["Answers that cite your records", "A question about your travels is answered with links to the check-ins it came from. No record, no answer."],
          ["Trips as shared projects", "Tasks, dates and goals for a trip, with your approval before anything is shared, exported or deleted."],
          ["A quiet assistant with narrow tools", "It stays silent unless something matters, and text it reads can never make it share or export for you."]]} />
        <p>The open seam is already here: the <Link to="/platform" class="text-sky-ink hover:underline">developer platform</Link> lets any app or assistant you authorize read your archive through scoped, revocable credentials. More in <Link to="/open/research" class="text-sky-ink hover:underline">our research note</Link>.</p>
      </Card>
      <Card title="Roadmap" id="roadmap">
        <div class="overflow-x-auto"><table class="w-full min-w-[640px] text-left align-top" data-testid="open-roadmap"><caption class="sr-only">Roadmap by area</caption>
          <thead><tr class="text-xs"><th scope="col" class="py-2 pr-3"> </th><th scope="col" class="py-2 pr-3">Now</th><th scope="col" class="py-2 pr-3">Next</th><th scope="col" class="py-2">Later</th></tr></thead>
          <tbody><For each={ROADMAP}>{([area, now, next, later]) => (
            <tr class="border-t align-top"><th scope="row" class="py-3 pr-3 font-semibold text-ink">{area}</th><td class="py-3 pr-3">{now}</td><td class="py-3 pr-3">{next}</td><td class="py-3">{later}</td></tr>)}</For></tbody>
        </table></div>
        <p>Now needs no AI at all. Next adds intelligence only on top of a merged archive with permissions. Later either writes to the world or depends on many members. This is a direction, not a set of dates.</p>
      </Card>
    </Shell>
  );
}

/** @public loaded by name from the router */
/** The research reports in docs/research, newest first; each is public in the repository. */
const RESEARCH_BASE = "https://github.com/internetadventurer/internetadventurer/blob/main/docs/research";
const RESEARCH = [
  { file: "trip-planning.md", title: "Trip planning and discovery", when: "December 2026", what: "Trip planners, group planning and discovery sites compared, and the features worth adopting." },
  { file: "park-systems.md", title: "The world's park systems and their open data", when: "December 2026", what: "National park systems country by country, and the open data behind them." },
  { file: "journeys.md", title: "Two journeys, one record", when: "December 2026", what: "The check-in tracker and the place explorer, their rivals, and what to build first." },
  { file: "competitors.md", title: "Competitors and completeness", when: "December 2026", what: "Location history apps and \"living here\" sites, and what we still miss." },
  { file: "us-address-data.md", title: "Free US data by address", when: "December 2026", what: "Who serves a US address and what it's like there, from free public data." },
  { file: "place-page-data-sources.md", title: "Data sources for place pages", when: "November 2026", what: "What a canonical place page may store, store in aggregate, or only link to, at every level." },
  { file: "open-location-vision.md", title: "Build the archive that outlives apps", when: "November 2026", what: "Privacy research, rivals, rescue imports and owned assistants: the case for an open archive." },
];

export function Research() {
  return (
    <Shell page="open-research" eyebrow="Open · Research" title="An open location project, or just ask an AI?" lead="You can hand your location export to ChatGPT, Claude or Gemini today and get a map in minutes. So why build this? Our honest comparison, written in November 2026.">
      <Card title="Our research library" id="library">
        <p>Everything we research is public, with a link for every outside claim. Each report is a plain file in our open repository, so you can read it, check it and suggest fixes.</p>
        <ul class="space-y-2" data-testid="research-library">
          <For each={RESEARCH}>{(r) => (
            <li><External href={`${RESEARCH_BASE}/${r.file}`} class="font-medium text-sky-ink hover:underline">{r.title}</External>
              <span class="text-muted"> · {r.when}</span><br /><span class="text-sm">{r.what}</span></li>
          )}</For>
        </ul>
        <p class="text-sm text-muted">What we decide to build from it is in the open too: <External href="https://github.com/internetadventurer/internetadventurer/tree/main/docs/prd" class="text-sky-ink hover:underline">our product plans</External>.</p>
      </Card>
      <Card title="The short answer">
        <p>If you have one question about one export, use an assistant. If you want a record that is still correct, private and useful in ten years, you need an archive. The two work best together: the archive holds the facts, and the model is a client that asks it narrow questions.</p>
        <p>Think of a calculator and a ledger. The calculator answers today's sum brilliantly. The ledger is what you still have next year.</p>
      </Card>
      <Card title="Where doing it directly with AI is better">
        <List items={[["Speed", "Upload a file, ask in plain words, get a map and statistics in minutes, with no sign-up."],
          ["Questions nobody designed for", "An assistant will try any analysis you can describe. A product only answers what its makers built."],
          ["No new keeper of your data", "You add no operator to trust, and with a model on your own computer the data never leaves it."],
          ["Capacity", "A lifetime of check-ins is small data. Assistants accept files of around 500 MB and can run code over them."]]} />
        <p>Sources: <Src href="https://help.openai.com/en/articles/8555545-file-uploads-faq">OpenAI file uploads</Src>, <Src href="https://support.claude.com/en/articles/8241126-what-kinds-of-documents-can-i-upload-to-claude">Claude uploads</Src>.</p>
      </Card>
      <Card title="Where it runs out">
        <List items={[["A chat is not a system", "No stable identity for a place or a visit, no re-import without duplicates, no correction that survives the next upload, no audiences, no API."],
          ["Place facts from memory are unreliable", "In one 2026 benchmark, models named the exact city for a coordinate between 1% and 23% of the time. Newer, grounded models will do better; a record of where you actually were does not need to guess."],
          ["Raw exports outgrow the upload", "A decade of raw location pings can exceed the file limits, so you end up pre-processing it yourself anyway."],
          ["Retention is the provider's choice", "Consumer assistants keep chats under their own terms, in some cases for years. Read them before pasting in where you live and sleep."]]} />
        <p>Sources: <Src href="https://arxiv.org/html/2602.16105v1">GPSBench</Src>, <Src href="https://dawarich.app/blog/whats-inside-your-google-timeline-export/">what is inside a Google Timeline export</Src>, <Src href="https://support.google.com/gemini/answer/13594961?hl=en">Gemini privacy hub</Src>, <Src href="https://www.anthropic.com/news/updates-to-our-consumer-terms">Anthropic consumer terms</Src>.</p>
      </Card>
      <Card title="What we have to earn">
        <p>An open project is not automatically safer or longer-lived. It is another copy of sensitive data, kept by a small operator, and it depends on maintainers' attention. Our case rests on commitments you can check:</p>
        <List items={[["Private by default", "Nothing is shared until you choose an audience.", true], ["No advertising", "Your movements are not a product.", true],
          ["Leave whenever you like", "Export everything; delete your account.", true], ["AI is optional", "The archive works with no model at all.", true],
          ["Run it elsewhere", "A documented way to run your own copy.", false], ["A published format", "An export schema others can read and import.", false]]} />
        <p>Cost does not separate the two approaches: an assistant subscription is paid per person, and a small shared database costs about the same per month for a whole community.</p>
      </Card>
      <Card title="Better together">
        <p>Research on long prompts and on planning benchmarks points the same way: models do better with a small, focused slice of facts and a reliable tool than with everything pasted in. So the archive should be the system of record, supplying facts, ids, totals and permissions, and the model should supply language, planning and one-off analysis.</p>
        <p>That is how the <Link to="/platform" class="text-sky-ink hover:underline">developer platform</Link> is built. An assistant you authorize connects over MCP with a credential that names exactly what it may read, at the precision you set, and that you can revoke. Only the slice a question needs ever leaves the archive.</p>
        <p>Sources: <Src href="https://trychroma.com/research/context-rot">context rot</Src>, <Src href="https://arxiv.org/html/2512.22673v3">TravelBench</Src>.</p>
      </Card>
      <Card title="What we don't know">
        <p>We have not measured demand. The signals behind this note are incidents, other products' launches and individual accounts, not surveys. We will learn which of these uses people actually reach for, and say so here.</p>
      </Card>
    </Shell>
  );
}

/** @public loaded by name from the router: who owns and runs the project today, and where it's going. */
export function Governance() {
  return (
    <Shell page="open-governance" eyebrow="Open · Governance" title="Built to outlast its founder" lead="Who runs Internet Adventurer today, what it promises (nothing), and the long-term plan: self-funded by donations, owned by an independent foundation.">
      <Card title="Today">
        <List items={[
          ["A personal project", "Dustin Whittle runs it and pays for it, in his own time. No company is behind it."],
          ["No guarantees", "It runs as long as he wants to manage and pay for it, or until donations make it self-funded. It can change or stop, so every member can export everything, or back it up to their own storage on a schedule."],
          ["The open data belongs to everyone", "Our place research is CC0: no rights reserved, every value with its source. Facts from others keep their licences."],
          ["Your history is yours", "We hold it for you. Export all of it or delete it at any time."],
        ]} />
      </Card>
      <Card title="The long-term vision: an independent foundation" id="foundation">
        <List items={[
          ["1. Personal project", "Today. Everything is public: the code, the data, the costs and this plan."],
          ["2. Donations through a non-profit fiscal host", "When costs justify it: money held and spent in the open, never by one person, with costs and donations published every month."],
          ["3. Self-funded", "When donations cover running costs for a year, with at least a year of costs kept in reserve."],
          ["4. An independent foundation", "A non-profit owns the name, the domains, the code and the data tooling. A small elected board, volunteer working groups for data, operations, engineering and community, open books, and no company or person with more than one seat."],
          ["5. An endowment", "A permanent fund whose earnings pay the running costs, so the project never depends on one campaign."],
        ]} />
        <p>Whatever the stage: free, no ads, nothing sold; the code stays AGPL-3.0 and the data CC0; and you can take all of your
          history with you at any time. Members' private data never moves to a successor without notice.</p>
        <p>We build on, and give back to, the open map communities: Overture Maps Foundation, the OpenStreetMap Foundation,
          Wikidata and OpenTopography.</p>
      </Card>
      <Card title="Plan and roadmap">
        <p>The dated plan for the product, the world's places, the data and this stewardship is <a class="text-sky-ink hover:underline" href="https://github.com/internetadventurer/internetadventurer/blob/main/docs/roadmap.md" target="_blank" rel="noopener">in the repository</a>.</p>
      </Card>
      <Card title="Taking part">
        <p>Anyone can contribute: code under the project's licence, and facts to the open data with their source. <Link to="/open/contribute" class="text-sky-ink hover:underline">Start here</Link>.</p>
      </Card>
    </Shell>
  );
}

/** @public loaded by name from the router: the contributor program for experts and locals. */
export function Contribute() {
  const q = useQuery(() => ({ queryKey: ["contributor-roles"], queryFn: () => get("/api/v1/public/contributors/roles") }));
  return (
    <Shell page="open-contribute" eyebrow={t("contribute.eyebrow")} title={t("contribute.title")} lead={t("contribute.lead")}>
      <Card title={t("contribute.how")}>
        <ol class="list-decimal space-y-1 pl-5 text-sm"><li>{t("contribute.step1")}</li><li>{t("contribute.step2")}</li><li>{t("contribute.step3")}</li></ol>
        <Show when={q.data}><p class="text-xs text-muted" data-testid="contribute-counts">{t("contribute.counts", { pending: q.data.suggestions.pending, accepted: q.data.suggestions.accepted })}</p></Show>
        <p><Link to="/open/solutions" class="text-sm text-sky-ink hover:underline">{t("contribute.guideLink")}</Link></p>
      </Card>
      <Expertise roles={q.data?.roles ?? []} />
      <section class="space-y-3" data-testid="contribute-roles">
        <h2 class="font-display text-2xl font-semibold">{t("contribute.who")}</h2>
        <ul class="grid gap-3 md:grid-cols-2"><For each={q.data?.roles ?? []}>{(r: any) => (
          <li class="rounded-3xl border bg-paper p-4">
            <div class="flex items-baseline justify-between gap-2"><span class="font-semibold">{tOr(`role.${r.id}`, r.label)}</span>
              <span class="text-xs text-muted">{t("contribute.members", { n: r.members === "fewer than 5" ? "<5" : num(Number(r.members)) })}</span></div>
            <p class="mt-1 text-sm text-muted">{tOr(`role.${r.id}.asks`, r.asks)}</p>
            <Show when={r.sections.length && r.sections.length < 10}><p class="mt-1 text-xs">{t("contribute.knows", { list: r.sections.map((x: any) => tOr(`section.${x.id}.title`, x.title)).join(", ") })}</p></Show>
          </li>)}</For></ul>
        <p class="text-sm text-muted">{t("contribute.translate")}</p>
      </section>
    </Shell>
  );
}

/** A member's own expertise: self-declared, shown to reviewers only (server/features/contribute.ts). */
function Expertise(p: { roles: { id: string; label: string }[] }) {
  const ses = useSession();
  const mine = useQuery(() => ({ queryKey: ["expertise"], queryFn: () => get("/api/v1/me/expertise"), enabled: approved(ses.data) }));
  const [state, setState] = createSignal<"" | "saving" | "saved">("");
  const [err, setErr] = createSignal("");
  const save = async (e: SubmitEvent) => {
    e.preventDefault(); setErr(""); setState("saving");
    const f = new FormData(e.currentTarget as HTMLFormElement);
    const body = { roles: f.getAll("roles"), regions: String(f.get("regions") ?? "").split(",").map((x) => x.trim()).filter(Boolean),
      link: String(f.get("link") ?? "").trim() || null, note: String(f.get("note") ?? "").trim() || null };
    try {
      await put("/api/v1/me/expertise", body);
      await mine.refetch(); setState("saved");
    } catch (x) { setErr(errText(x)); setState(""); }
  };
  const field = "w-full rounded-2xl border bg-paper px-3 py-2 text-sm";
  const has = (id: string) => (mine.data?.expertise?.roles ?? []).includes(id);
  return (
    <Card title={t("contribute.yours")} id="expertise">
      <p class="text-sm text-muted">{t("contribute.yoursLead")}</p>
      <Show when={approved(ses.data)} fallback={<a href={LOGIN} class="text-sm text-sky-ink hover:underline">{t("contribute.signIn")}</a>}>
        <Show when={!mine.isLoading}>
          <form onSubmit={save} class="space-y-3" data-testid="expertise-form">
            <fieldset class="flex flex-wrap gap-2"><For each={p.roles}>{(r) => (
              <label class="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm">
                <input type="checkbox" name="roles" value={r.id} checked={has(r.id)} data-testid={`expertise-${r.id}`} />{tOr(`role.${r.id}`, r.label)}</label>)}</For></fieldset>
            <label class="block space-y-1 text-sm">{t("contribute.regions")}<input name="regions" class={field} value={(mine.data?.expertise?.regions ?? []).join(", ")} /></label>
            <label class="block space-y-1 text-sm">{t("contribute.link")}<input name="link" type="url" class={field} value={mine.data?.expertise?.link ?? ""} placeholder="https://" /></label>
            <label class="block space-y-1 text-sm">{t("contribute.note")}<input name="note" class={field} maxlength={300} value={mine.data?.expertise?.note ?? ""} /></label>
            <button type="submit" class="rounded-2xl bg-action px-4 py-2 text-sm font-medium text-on-action" disabled={state() === "saving"} data-testid="expertise-save">
              {state() === "saving" ? t("common.saving") : t("common.save")}</button>
            <Show when={state() === "saved"}><span class="ml-3 text-sm" role="status" data-testid="expertise-saved">{t("common.saved")}</span></Show>
            <Show when={err()}><p class="text-sm text-destructive" role="alert">{err()}</p></Show>
          </form>
        </Show>
      </Show>
    </Card>
  );
}

/** @public loaded by name from the router: the solutions guide for experts. */
export function Solutions() {
  const q = useQuery(() => ({ queryKey: ["contributor-roles"], queryFn: () => get("/api/v1/public/contributors/roles") }));
  const block = (title: string, keys: Parameters<typeof t>[0][]) => (
    <Card title={title}><ul class="list-disc space-y-1 pl-5 text-sm"><For each={keys}>{(k) => <li>{t(k)}</li>}</For></ul></Card>);
  return (
    <Shell page="open-solutions" eyebrow={t("solutions.eyebrow")} title={t("solutions.title")} lead={t("solutions.lead")}>
      <div data-testid="solutions-guide" class="space-y-6">
        {block(t("solutions.good"), ["solutions.good1", "solutions.good2", "solutions.good3", "solutions.good4"])}
        {block(t("solutions.review"), ["solutions.review1", "solutions.review2", "solutions.review3"])}
        {block(t("solutions.credit"), ["solutions.credit1", "solutions.credit2"])}
        {block(t("solutions.never"), ["solutions.never1", "solutions.never2", "solutions.never3"])}
        <Card title={t("solutions.byRole")}>
          <dl class="grid gap-3 md:grid-cols-2"><For each={q.data?.roles ?? []}>{(r: any) => (
            <div><dt class="font-semibold">{tOr(`role.${r.id}`, r.label)}</dt><dd class="text-sm text-muted">{tOr(`role.${r.id}.asks`, r.asks)}</dd></div>)}</For></dl>
        </Card>
        <p><Link to="/open/contribute" class="font-medium text-sky-ink hover:underline">{t("solutions.start")}</Link></p>
      </div>
    </Shell>
  );
}
