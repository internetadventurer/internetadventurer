/**
 * /open: the foundations and philosophy section. Why we're open, how the community works, the data we use and give
 * back, how the platform is built, the source, and federation. Each page says plainly what is live today and what is
 * coming, so nothing here promises more than the site does.
 */
import { For, Show } from "solid-js";
import type { JSX } from "@solidjs/web";
import { Link, useLocation } from "@tanstack/solid-router";
import { Award, Code2, Database, Heart, Layers, Network, Scale, Users } from "@lucide/solid";
import { useQuery } from "@tanstack/solid-query";
import { get } from "~/lib/api";
import { n } from "~/lib/utils";
import { PUBLIC_FLOWS as FLOWS } from "~/lib/dataflows";
import { Overridable } from "~/components/Overridable";

const SECTIONS = [
  { to: "/open/philosophy", label: "Philosophy", icon: Heart, blurb: "Why we're building this, and the principles we hold to." },
  { to: "/open/community", label: "Community", icon: Users, blurb: "How the community works: private first, opt-in, trusted data." },
  { to: "/open/data", label: "Data", icon: Database, blurb: "The open data we stand on, and what we'll give back." },
  { to: "/open/platform", label: "Platform", icon: Layers, blurb: "How it's built and run, in full." },
  { to: "/open/source", label: "Source", icon: Code2, blurb: "The code, its license, and running your own copy." },
  { to: "/open/federated", label: "Federated", icon: Network, blurb: "Check-ins and friends across servers, over ActivityPub." },
  { to: "/open/impact", label: "Impact", icon: Award, blurb: "What our community gives back to OpenStreetMap, Wikidata and open data." },
] as const;

const Badge = (p: { live?: boolean }) => (
  <span class={`ml-2 rounded-full px-2 py-0.5 align-middle text-[10px] font-semibold uppercase tracking-wider ${p.live ? "bg-good/15 text-good" : "bg-muted text-muted-foreground"}`}>
    {p.live ? "Live" : "Coming"}</span>
);

/** Each Open page: its header and the section links, then its content, which Admin › Content can replace (`page`). */
function Shell(p: { page: string; eyebrow: string; title: string; lead: string; children: JSX.Element }) {
  const loc = useLocation();
  return (
    <div class="mx-auto max-w-5xl space-y-6" data-testid="open-page">
      <section class="night topo rounded-[28px] p-7 text-white ring-1 ring-white/10 md:p-10">
        <div class="eyebrow text-mint">{p.eyebrow}</div>
        <h1 class="font-display mt-2 text-4xl font-semibold leading-tight md:text-5xl">{p.title}</h1>
        <p class="mt-3 max-w-2xl text-white/75">{p.lead}</p>
      </section>
      <nav aria-label="Open" class="flex flex-wrap gap-2">
        <Link to="/open" class={`rounded-full px-3.5 py-1.5 text-sm ring-1 ring-border ${loc().pathname === "/open" ? "bg-primary text-primary-foreground ring-primary" : "hover:bg-muted"}`}>Overview</Link>
        <For each={SECTIONS}>{(s) => (
          <Link to={s.to} aria-current={loc().pathname === s.to ? "page" : undefined}
            class={`rounded-full px-3.5 py-1.5 text-sm ring-1 ring-border ${loc().pathname === s.to ? "bg-primary text-primary-foreground ring-primary" : "hover:bg-muted"}`}>{s.label}</Link>)}</For>
        <Link to="/legal" class="rounded-full px-3.5 py-1.5 text-sm ring-1 ring-border hover:bg-muted">Legal &amp; data flows</Link>
      </nav>
      <Overridable page={p.page} class="space-y-6">{p.children}</Overridable>
    </div>
  );
}

const Card = (p: { title?: string; children: JSX.Element; id?: string }) => (
  <section id={p.id} class="rounded-[24px] border bg-card p-5 md:p-7">
    <Show when={p.title}><h2 class="font-display text-2xl font-semibold">{p.title}</h2></Show>
    <div class="mt-3 space-y-3 text-sm leading-relaxed text-muted-foreground">{p.children}</div>
  </section>
);

const List = (p: { items: [string, string, boolean?][] }) => (
  <ul class="grid gap-2 sm:grid-cols-2">
    <For each={p.items}>{([t, d, live]) => (
      <li class="rounded-2xl border p-4"><div class="font-semibold text-foreground">{t}<Show when={live !== undefined}><Badge live={live} /></Show></div>
        <p class="mt-1">{d}</p></li>)}</For>
  </ul>
);

export default function OpenIndex() {
  return (
    <Shell page="open" eyebrow="Open" title="Open by design" lead="Internet Adventurer is built in the open: open data in and out, an open federated protocol, and open source from the first public release. Here's how, and why.">
      <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <For each={SECTIONS}>{(s) => (
          <Link to={s.to} class="rounded-2xl border bg-card p-5 transition hover:border-primary/40">
            <s.icon class="h-5 w-5 text-primary" /><div class="mt-2 font-semibold">{s.label}</div>
            <p class="mt-1 text-sm text-muted-foreground">{s.blurb}</p></Link>)}</For>
        <Link to="/legal" class="rounded-2xl border bg-card p-5 transition hover:border-primary/40">
          <Scale class="h-5 w-5 text-primary" /><div class="mt-2 font-semibold">Legal &amp; data flows</div>
          <p class="mt-1 text-sm text-muted-foreground">Every API and dataset, what we keep, and the terms behind each.</p></Link>
      </div>
    </Shell>
  );
}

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
        <p class="font-medium text-foreground">Dustin Whittle, founder</p>
      </Card>
      <Card title="Principles">
        <List items={[
          ["Yours", "Your history is yours: import it, export all of it, delete it. Nothing is sold, ever."],
          ["Import, not lock-in", "Bring your past from anywhere and take it anywhere. Connections only make re-imports easier."],
          ["Open data, every fact credited", "We build on open data and say where each fact comes from, with its license."],
          ["Defensible from the start", "We use open data with credit, your own data with your permission, and links out for everything else."],
          ["Private first", "Nothing about you is public until you choose; the community sees only what you opt into."],
          ["Free, and built to last", "No plans, no ads, no paywall, and a design that keeps running if any one company changes course."],
        ]} />
      </Card>
      <Card title="Where it's headed">
        <p>Read the full <Link to="/use-cases" class="text-primary underline">roadmap</Link> and how we'll get there on the{" "}
          <Link to="/open/platform" class="text-primary underline">platform</Link> page.</p>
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
            <li class="rounded-2xl border p-4"><div class="font-semibold text-foreground">
              <a href={f.url} target="_blank" rel="noopener" class="hover:underline">{f.name}</a><Badge live={f.status === "live"} /></div>
              <p class="mt-1">{f.what}</p>
              <p class="mt-1 text-xs">{f.terms.map((t, i) => <>{i ? " · " : ""}<a class="text-primary underline" href={t.url} target="_blank" rel="noopener">{t.label}</a></>)}</p></li>)}</For>
        </ul>
        <p>The full list, including the services we call and the sites we only link to, is on <Link to="/data" class="text-primary underline">/data</Link>.</p>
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
        <p>Every library, service and dataset is on <Link to="/built-with" class="text-primary underline">Built with</Link>.</p>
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
  return (
    <Shell page="open-source" eyebrow="Open · Source" title="Open source, from the first public release" lead="The code will be published under the GNU Affero General Public License v3.0, so anyone can run, study and improve it, and hosted copies stay open too.">
      <Card title="The license">
        <p>The GNU AGPL v3.0 lets anyone use, change and run the code. If you run a modified copy for other people, you share your
          changes with them. That keeps every hosted copy as open as this one.</p>
        <p><a class="text-primary underline" href="https://www.gnu.org/licenses/agpl-3.0.html" target="_blank" rel="noopener">Read the AGPL v3.0</a></p>
      </Card>
      <Card title="Today">
        <p>The repository is private while we prepare the first public release. When it opens, it comes with the full history, the
          documentation, and everything needed to run your own copy: a Docker Compose setup for a laptop, and the same playbooks we
          use in production.</p>
      </Card>
      <Card title="Contributing">
        <p>Once the code is public: issues and pull requests on GitHub, every change through the same tests we use (server tests,
          browser tests and an unused-code check), and the open data sources credited on <Link to="/built-with" class="text-primary underline">Built with</Link>.</p>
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
        <p><a class="text-primary underline" href="https://www.w3.org/TR/activitypub/" target="_blank" rel="noopener">The ActivityPub standard</a> ·{" "}
          <a class="text-primary underline" href="https://www.w3.org/TR/activitystreams-vocabulary/" target="_blank" rel="noopener">Activity Vocabulary (Arrive, Place)</a></p>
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
            <div class="rounded-2xl border bg-card p-5"><div class="text-3xl font-semibold tabular-nums">{n(v)}</div><div class="mt-1 text-sm text-muted-foreground">{l}</div></div>)}</For>
        </div>
        <Card title="Contributors">
          <Show when={d().leaderboard.length} fallback={<p>No public contributors yet. Link your OpenStreetMap or Wikidata account from your Account page to be the first.</p>}>
            <ol class="divide-y" data-testid="impact-board">
              <For each={d().leaderboard}>{(r: any, i) => (
                <li class="flex flex-wrap items-center gap-3 py-2.5">
                  <span class="w-6 text-right font-semibold tabular-nums text-muted-foreground">{i() + 1}</span>
                  <Link to="/u/$handle" params={{ handle: r.handle }} class="font-medium text-foreground hover:text-primary">{r.name}</Link>
                  <span class="text-xs">{r.badges.join(" · ")}</span>
                  <span class="ml-auto text-sm tabular-nums">{n(r.since)} since joining{r.osm != null ? ` · ${n(r.osm)} OSM` : ""}{r.wikidata != null ? ` · ${n(r.wikidata)} Wikidata` : ""}</span>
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
            ["Earn badges", "Contributor, Mapper, Data editor, then Regular, Cartographer and Atlas maker as your edits since joining grow.", true],
          ]} />
        </Card>
      </>)}</Show>
    </Shell>
  );
}

