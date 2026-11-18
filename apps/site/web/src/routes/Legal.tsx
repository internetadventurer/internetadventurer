/**
 * /legal: the whole data pipeline and its defensible design, every outside service and dataset with its terms, and our
 * consolidated terms of data. /data: the canonical reference (every flow in detail, our public API and the data model).
 * Both read the one registry in lib/dataflows.ts.
 */
import { For, Show } from "solid-js";
import type { JSX } from "@solidjs/web";
import { Link } from "@tanstack/solid-router";
import { FLOWS, KIND_LABEL, MODEL, PUBLIC_API, type Flow, type Kind } from "~/lib/dataflows";

const KINDS: Kind[] = ["member", "open", "api", "link", "infra"];
const Terms = (p: { f: Flow }) => (
  <>{p.f.terms.map((t, i) => <>{i ? " · " : ""}<a class="text-primary underline" href={t.url} target="_blank" rel="noopener">{t.label}</a></>)}</>
);
const Status = (p: { s: Flow["status"] }) => (
  <span class={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${p.s === "live" ? "bg-good/15 text-good" : p.s === "optional" ? "bg-warn/15 text-warn" : "bg-muted text-muted-foreground"}`}>
    {p.s === "live" ? "Live" : p.s === "optional" ? "Optional" : "Coming"}</span>
);
const Section = (p: { id: string; title: string; children: JSX.Element }) => (
  <section id={p.id} class="rounded-[24px] border bg-card p-5 md:p-7">
    <h2 class="font-display text-2xl font-semibold">{p.title}</h2>
    <div class="mt-3 space-y-3 text-sm leading-relaxed text-muted-foreground">{p.children}</div>
  </section>
);

/** The pipeline: where data comes from, where it goes, and the valves on the way. */
function Pipeline() {
  const box = "fill-[var(--card)] stroke-[var(--border)]";
  const B = (p: { x: number; y: number; w: number; t: string; s: string; hi?: boolean }) => (
    <g>
      <rect x={p.x} y={p.y} width={p.w} height="58" rx="12" class={p.hi ? "fill-[color-mix(in_oklab,var(--emerald)_14%,transparent)] stroke-[var(--emerald)]" : box} stroke-width="1.5" />
      <text x={p.x + p.w / 2} y={p.y + 25} text-anchor="middle" class="fill-[var(--foreground)] text-[13px] font-semibold">{p.t}</text>
      <text x={p.x + p.w / 2} y={p.y + 43} text-anchor="middle" class="fill-[var(--muted-foreground)] text-[11px]">{p.s}</text>
    </g>
  );
  const A = (p: { d: string }) => <path d={p.d} class="fill-none stroke-[var(--muted-foreground)]" stroke-width="1.5" marker-end="url(#larrow)" />;
  return (
    <svg viewBox="0 0 900 300" class="w-full" role="img" aria-label="Data pipeline: your imports and open data are resolved into your private account; only opted-in totals reach the community; everything else is links out">
      <defs><marker id="larrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
        <path d="M0 0L10 5L0 10z" class="fill-[var(--muted-foreground)]" /></marker></defs>
      <B x={10} y={20} w={170} t="Your imports" s="Foursquare, files, photos" />
      <B x={10} y={120} w={170} t="Open data" s="Wikidata · OSM · FSQ OS" />
      <B x={10} y={220} w={170} t="Switchable sources" s="ratings · discovery" />
      <B x={240} y={120} w={170} t="Resolve" s="match to open places" hi />
      <B x={470} y={120} w={170} t="Your account" s="private, row-level security" hi />
      <B x={700} y={20} w={190} t="Community" s="opted-in totals only" />
      <B x={700} y={120} w={190} t="Your exports" s="JSON · CSV · KML · PDF" />
      <B x={700} y={220} w={190} t="Links out" s="publishers, UNESCO, Google" />
      <A d="M180 49C215 49 215 140 236 145" /><A d="M180 149H236" /><A d="M180 249C215 249 215 158 236 153" />
      <A d="M410 149H466" /><A d="M640 140C670 120 670 55 696 49" /><A d="M640 149H696" /><A d="M640 158C670 180 670 245 696 249" />
      <text x="190" y="292" class="fill-[var(--muted-foreground)] text-[10px]">each switchable source has an off switch and a purge in Admin</text>
    </svg>
  );
}

export default function Legal() {
  const switched = FLOWS.filter((f) => f.switch);
  return (
    <div class="mx-auto max-w-5xl space-y-6" data-testid="legal">
      <section class="night topo rounded-[28px] p-7 text-white ring-1 ring-white/10 md:p-10">
        <div class="eyebrow text-mint">Legal · data flows</div>
        <h1 class="font-display mt-2 text-4xl font-semibold leading-tight md:text-5xl">Where every byte comes from, and the terms behind it</h1>
        <p class="mt-3 max-w-2xl text-white/75">Our whole data pipeline, why each use is defensible, every service and dataset with links to its own terms,
          and our terms of data in one place. Plain words; not legal advice.</p>
        <p class="mt-4 flex flex-wrap gap-2 text-sm">
          <a href="#pipeline" class="rounded-full bg-white/10 px-3 py-1 hover:bg-white/20">Pipeline</a>
          <a href="#design" class="rounded-full bg-white/10 px-3 py-1 hover:bg-white/20">Defensible design</a>
          <a href="#flows" class="rounded-full bg-white/10 px-3 py-1 hover:bg-white/20">Every flow</a>
          <a href="#terms-of-data" class="rounded-full bg-white/10 px-3 py-1 hover:bg-white/20">Terms of data</a>
          <Link to="/data" class="rounded-full bg-white/10 px-3 py-1 hover:bg-white/20">Data reference</Link>
        </p>
      </section>

      <Section id="pipeline" title="The pipeline">
        <div class="overflow-x-auto"><div class="min-w-[640px]"><Pipeline /></div></div>
        <p>Your imports and open data are matched to real places in our open index and stored in your account, where row-level
          security keeps your rows apart from everyone else's. Only totals and favourites of members who opted in reach the
          community. Editorial guides, UNESCO, Protected Planet and Google are links out: we point to them and copy nothing.</p>
      </Section>

      <Section id="design" title="Defensible by design">
        <ul class="grid gap-2 sm:grid-cols-2">
          <li class="rounded-2xl border p-4"><b class="text-foreground">Always on</b>: links out, open data with credit, members' own data, our community's own rankings.</li>
          <li class="rounded-2xl border p-4"><b class="text-foreground">Behind a switch</b>: anything with caching or reuse limits, off in seconds from Admin, with a separate purge.</li>
          <li class="rounded-2xl border p-4"><b class="text-foreground">Never</b>: scraping guides, copying reviews or rankings, storing Google Places content beyond place ids, selling data.</li>
          <li class="rounded-2xl border p-4"><b class="text-foreground">Provenance</b>: every fact keeps its source, license and retrieval date, shown where it appears.</li>
        </ul>
        <p class="font-medium text-foreground">The switches today:</p>
        <ul class="list-disc space-y-1 pl-5">
          <For each={switched}>{(f) => <li><b class="text-foreground">{f.name}</b>: {f.basis}. <Terms f={f} /></li>}</For>
        </ul>
      </Section>

      <Section id="flows" title="Every flow">
        <For each={KINDS}>{(k) => (
          <div>
            <h3 class="mt-4 font-semibold text-foreground">{KIND_LABEL[k]}</h3>
            <ul class="mt-2 grid gap-2 sm:grid-cols-2">
              <For each={FLOWS.filter((f) => f.kind === k)}>{(f) => (
                <li class="rounded-2xl border p-4" id={`flow-${f.id}`}>
                  <div class="flex items-center justify-between gap-2"><a href={f.url} target="_blank" rel="noopener" class="font-semibold text-foreground hover:underline">{f.name}</a><Status s={f.status} /></div>
                  <p class="mt-1">{f.what}</p>
                  <p class="mt-1 text-xs">Terms: <Terms f={f} /></p>
                </li>)}</For>
            </ul>
          </div>)}</For>
      </Section>

      <Section id="terms-of-data" title="Our terms of data">
        <ol class="list-decimal space-y-2 pl-5">
          <li><b class="text-foreground">Your data is yours.</b> You can export all of it at any time and delete your account; deleted accounts leave every backup within 30 days.</li>
          <li><b class="text-foreground">We never sell data</b>, show ads, or share your data with anyone except the processors that run the site (listed above).</li>
          <li><b class="text-foreground">Private by default.</b> Your checkins, times and homes are never public; community pages use only totals and favourites, and one switch takes you off them.</li>
          <li><b class="text-foreground">We respect every source's terms.</b> Open data is credited under its license; restricted sources are linked, not copied; anything with limits sits behind a switch.</li>
          <li><b class="text-foreground">We honour takedowns.</b> A rights holder who objects to a use gets it switched off at once and purged on request.</li>
          <li><b class="text-foreground">We give back.</b> What we resolve from open data will be published under the same open terms, one layer per license.</li>
          <li><b class="text-foreground">Provenance always.</b> Every visit and fact says where it came from.</li>
        </ol>
        <p>The full documents: <Link to="/privacy-policy" class="text-primary underline">Privacy Policy</Link> · <Link to="/terms-of-use" class="text-primary underline">Terms of Use</Link> ·{" "}
          <Link to="/data" class="text-primary underline">Data reference</Link> · <Link to="/open" class="text-primary underline">Open</Link></p>
      </Section>
    </div>
  );
}

/** @public loaded by name from the router */
export function DataReference() {
  return (
    <div class="mx-auto max-w-5xl space-y-6" data-testid="data-reference">
      <section class="night topo rounded-[28px] p-7 text-white ring-1 ring-white/10 md:p-10">
        <div class="eyebrow text-mint">Data reference</div>
        <h1 class="font-display mt-2 text-4xl font-semibold leading-tight md:text-5xl">The canonical data and API reference</h1>
        <p class="mt-3 max-w-2xl text-white/75">Every source in detail, our public API, and the records behind every page with the provenance each carries.
          The overview lives on <Link to="/legal" class="underline">Legal</Link>.</p>
      </section>

      <Section id="sources" title="Sources and services">
        <div class="overflow-x-auto">
          <table class="w-full min-w-[720px] text-left text-xs">
            <thead><tr class="border-b text-foreground"><th class="py-2 pr-3">Source</th><th class="pr-3">What</th><th class="pr-3">What we keep</th><th class="pr-3">Basis</th><th class="pr-3">Terms</th><th>Switch</th></tr></thead>
            <tbody>
              <For each={FLOWS}>{(f) => (
                <tr class="border-b align-top" id={`ref-${f.id}`}>
                  <td class="py-2 pr-3"><a href={f.url} target="_blank" rel="noopener" class="font-semibold text-foreground hover:underline">{f.name}</a><div class="mt-1"><Status s={f.status} /></div></td>
                  <td class="py-2 pr-3">{f.what}</td><td class="py-2 pr-3">{f.kept}</td><td class="py-2 pr-3">{f.basis}</td>
                  <td class="py-2 pr-3"><Terms f={f} /></td><td class="py-2"><Show when={f.switch} fallback="—"><code>{f.switch}</code></Show></td>
                </tr>)}</For>
            </tbody>
          </table>
        </div>
      </Section>

      <Section id="api" title="Public API">
        <p>Free, no key, JSON over HTTPS at <code>https://internetadventurer.com</code>. Rate limits apply per address. Errors are RFC 9457 problem details.</p>
        <ul class="space-y-1">
          <For each={PUBLIC_API}>{(a) => <li><code class="text-foreground">{a.path}</code>: {a.what}</li>}</For>
        </ul>
        <p>Coming: the open place index API (by id, nearby, search, designation) and the monthly archive, each with a license manifest.</p>
      </Section>

      <Section id="model" title="Data model and provenance">
        <ul class="grid gap-2 sm:grid-cols-2">
          <For each={MODEL}>{(m) => <li class="rounded-2xl border p-4"><div class="font-semibold text-foreground">{m.name}</div><p class="mt-1">{m.what}</p><p class="mt-1 text-xs">Provenance: {m.provenance}</p></li>}</For>
        </ul>
      </Section>
    </div>
  );
}
