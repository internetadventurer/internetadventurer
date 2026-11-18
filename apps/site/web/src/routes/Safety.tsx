/**
 * /safety: your emergency circle, "back by" plans, SOS, who opened your last-seen page, and reports.
 * /safety/$handle: someone's last-seen page, for the people in their emergency circle.
 * /seen/$token: the same page through an alert link (no sign-in needed; the member sees every view).
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/solid-query";
import { Link, useParams } from "@tanstack/solid-router";
import { createSignal, For, Show } from "solid-js";
import { LifeBuoy, ShieldCheck, Siren } from "@lucide/solid";
import { del, errText, get, post, put } from "~/lib/api";
import { Card, CardContent, CardHeader } from "~/components/ui/card";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Skeleton } from "~/components/ui/skeleton";
import { PageHeader } from "~/components/Stat";

const at = (t?: number | null) => (t ? new Date(t * 1000).toLocaleString() : "—");
const ago = (t: number) => { const m = Math.round((Date.now() / 1000 - t) / 60); return m < 60 ? `${m} min ago` : m < 2880 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`; };
const pill = (on: boolean) => `rounded-full px-2.5 py-1 text-xs ring-1 transition ${on ? "bg-primary text-primary-foreground ring-primary" : "ring-border hover:bg-muted"}`;

export default function Safety() {
  const qc = useQueryClient();
  const s = useQuery(() => ({ queryKey: ["safety"], queryFn: () => get("/api/v1/safety") }));
  const c = useQuery(() => ({ queryKey: ["circles"], queryFn: () => get("/api/v1/circles") }));
  const [msg, setMsg] = createSignal(""), [err, setErr] = createSignal("");
  const act = useMutation(() => ({
    mutationFn: async (x: { run: () => Promise<any>; ok?: (r: any) => string }) => ({ r: await x.run(), ok: x.ok }),
    onSuccess: ({ r, ok }) => { setErr(""); setMsg(ok ? ok(r) : ""); qc.invalidateQueries({ queryKey: ["safety"] }); qc.invalidateQueries({ queryKey: ["circles"] }); },
    onError: (e) => { setMsg(""); setErr(errText(e)); },
  }));
  const run = (fn: () => Promise<any>, ok?: (r: any) => string) => act.mutate({ run: fn, ok });
  const [what, setWhat] = createSignal(""), [place, setPlace] = createSignal(""), [back, setBack] = createSignal(""), [grace, setGrace] = createSignal("30");
  const [armed, setArmed] = createSignal(false);
  const d = () => s.data;
  const inCircle = (id: string) => d()?.people.some((p: any) => p.id === id);

  return (
    <Show when={d() && c.data} fallback={<Skeleton class="h-96" />}>
      <PageHeader title={<>Stay <span class="vibrant-text">safe</span></>} subtitle={d().note} />
      <Show when={msg()}><p role="status" class="mb-4 rounded-xl bg-muted px-3 py-2 text-sm">{msg()}</p></Show>
      <Show when={err()}><p role="alert" class="mb-4 rounded-xl bg-bad/10 px-3 py-2 text-sm text-bad">{err()}</p></Show>

      <div class="grid gap-6 lg:grid-cols-2">
        <Card data-testid="safety-circle"><CardHeader title="Your emergency circle" subtitle="Who gets an alert and your last-seen page. They see nothing else of your travels through this circle." />
          <CardContent class="space-y-3 text-sm">
            <Show when={d().circle} fallback={<><p>Safety is off until you choose at least one person.</p>
              <Button onClick={() => run(() => post("/api/v1/safety/setup", {}), () => "Now choose who's in it.")}><ShieldCheck class="h-4 w-4" />Set up my emergency circle</Button></>}>
              <Show when={c.data.people.length} fallback={<p class="text-muted-foreground">Connect with someone first, from <Link to="/circles" class="text-primary hover:underline">Circles</Link>.</p>}>
                <div class="flex flex-wrap gap-1.5"><For each={c.data.people}>{(p: any) => <button type="button" class={pill(inCircle(p.id))} aria-pressed={inCircle(p.id) ? "true" : "false"}
                  onClick={() => run(() => inCircle(p.id) ? del(`/api/v1/circles/${d().circle.id}/members/${p.id}`) : put(`/api/v1/circles/${d().circle.id}/members/${p.id}`))}>{p.name}</button>}</For></div>
              </Show>
              <p class="text-xs text-muted-foreground">{d().on ? `Safety is on: ${d().people.length} ${d().people.length === 1 ? "person" : "people"}.` : "Safety is off until someone is in it."}</p>
            </Show>
          </CardContent></Card>

        <Card data-testid="safety-sos"><CardHeader title="SOS" subtitle="Emails your emergency circle a link to where you were last seen, working for 24 hours." />
          <CardContent class="space-y-3 text-sm">
            <Button variant={armed() ? "destructive" : "outline"} disabled={!d().on || act.isPending}
              onClick={() => { if (armed()) { setArmed(false); run(() => post("/api/v1/safety/sos", { confirm: true }), (r) => `SOS sent to ${r.sent} of ${r.of}.`); } else { setArmed(true); setTimeout(() => setArmed(false), 6000); } }}>
              <Siren class="h-4 w-4" />{armed() ? `Send SOS to ${d().people.length} now` : "SOS"}</Button>
            <Show when={d().links.length}><ul class="space-y-1 text-xs"><For each={d().links}>{(l: any) => <li>{l.reason === "sos" ? "SOS" : "Late plan"} link, until {at(l.expires_at)}
              <button type="button" class="ml-2 text-muted-foreground hover:underline" onClick={() => run(() => del(`/api/v1/safety/links/${l.id}`), () => "Link turned off.")}>Turn off</button></li>}</For></ul></Show>
          </CardContent></Card>

        <Card data-testid="safety-plan"><CardHeader title="Back by…" subtitle="Say where you're going and when you'll be back. If you haven't marked yourself safe by then (plus the grace time), your emergency circle is alerted." />
          <CardContent class="space-y-3 text-sm">
            <form class="grid gap-2" onSubmit={(e) => { e.preventDefault(); run(() => post("/api/v1/safety/plans", { what: what(), place: place(), back_by: Math.floor(new Date(back()).getTime() / 1000), grace_min: Number(grace()) }),
              () => { setWhat(""); setPlace(""); setBack(""); return "Plan saved. Mark yourself safe when you're back."; }); }}>
              <Input aria-label="What you're doing" placeholder="Hiking Half Dome" value={what()} onInput={(e) => setWhat(e.currentTarget.value)} maxlength={200} />
              <Input aria-label="Where" placeholder="Where (optional)" value={place()} onInput={(e) => setPlace(e.currentTarget.value)} maxlength={120} />
              <div class="flex flex-wrap items-center gap-2">
                <label class="text-xs text-muted-foreground">Back by <input type="datetime-local" aria-label="Back by" class="ml-1 rounded-full border bg-card px-3 py-1" value={back()} onInput={(e) => setBack(e.currentTarget.value)} /></label>
                <label class="text-xs text-muted-foreground">Grace <select aria-label="Grace" class="ml-1 rounded-full border bg-card px-2 py-1" value={grace()} onChange={(e) => setGrace(e.currentTarget.value)}>
                  <For each={["0", "15", "30", "60", "120"]}>{(g) => <option value={g}>{g} min</option>}</For></select></label>
                <Button type="submit" disabled={!d().on || !what().trim() || !back()}>Save plan</Button>
              </div>
            </form>
            <ul class="divide-y"><For each={d().plans}>{(p: any) => <li class="flex flex-wrap items-center gap-2 py-2">
              <span><b>{p.what}</b>{p.place ? ` · ${p.place}` : ""} · back by {at(p.back_by)}</span>
              <span class={`rounded-full px-2 py-0.5 text-xs ${p.state === "alerted" ? "bg-bad/15 text-bad" : p.state === "open" ? "bg-primary/10" : "bg-muted"}`}>{p.state}</span>
              <Show when={p.state === "open" || p.state === "alerted"}>
                <Button size="sm" onClick={() => run(() => post(`/api/v1/safety/plans/${p.id}/safe`), () => "Marked safe. Any alert link for it is off.")}><LifeBuoy class="h-3.5 w-3.5" />I'm safe</Button>
                <Show when={p.state === "open"}><Button size="sm" variant="ghost" onClick={() => run(() => post(`/api/v1/safety/plans/${p.id}/cancel`), () => "Plan cancelled.")}>Cancel</Button></Show>
              </Show></li>}</For></ul>
          </CardContent></Card>

        <Card data-testid="safety-views"><CardHeader title="Who looked" subtitle="Every view of your last-seen page, and what your circle reported." />
          <CardContent class="space-y-3 text-sm">
            <Show when={d().views.length} fallback={<p class="text-muted-foreground">No one has opened it.</p>}>
              <ul class="space-y-1 text-xs"><For each={d().views}>{(v: any) => <li>{at(v.at)} · {v.viewer ?? "someone with an alert link"}{v.via_link ? " (link)" : ""}</li>}</For></ul></Show>
            <Show when={d().reports.length}><ul class="space-y-1"><For each={d().reports}>{(r: any) => <li>“{r.text}” · {r.by} · {at(r.created_at)}</li>}</For></ul></Show>
          </CardContent></Card>
      </div>

      <Show when={d().for_others.length}>
        <Card class="mt-6"><CardHeader title="You're an emergency contact for" />
          <CardContent><ul class="flex flex-wrap gap-2 text-sm"><For each={d().for_others}>{(p: any) =>
            <li><Link to="/safety/$handle" params={{ handle: p.handle ?? p.id }} class="text-primary hover:underline">{p.name}: last seen →</Link></li>}</For></ul></CardContent></Card>
      </Show>
    </Show>
  );
}

function LastSeen(p: { d: any; onReport?: (text: string) => Promise<any> }) {
  const [text, setText] = createSignal(""), [msg, setMsg] = createSignal("");
  return (
    <div class="space-y-6" data-testid="last-seen">
      <PageHeader title={<>{p.d.member.name}: <span class="vibrant-text">last seen</span></>} subtitle={p.d.note} />
      <Show when={p.d.plans.length}><Card><CardHeader title="Their plan" />
        <CardContent><ul class="text-sm"><For each={p.d.plans}>{(x: any) => <li><b>{x.what}</b>{x.place ? ` · ${x.place}` : ""} · back by {at(x.back_by)} · {x.state}</li>}</For></ul></CardContent></Card></Show>
      <Card><CardHeader title="Every signal we have" subtitle="Newest first, each with its source and how precise it is." />
        <CardContent><Show when={p.d.signals.length} fallback={<p class="text-sm text-muted-foreground">No signals yet.</p>}>
          <ul class="divide-y text-sm"><For each={p.d.signals}>{(s: any) => <li class="py-2">
            <b>{s.where ?? (s.lat != null ? `${s.lat.toFixed(5)}, ${s.lng.toFixed(5)}` : s.kind)}</b> · {ago(s.at)} ({at(s.at)})
            <div class="text-xs text-muted-foreground">{s.source} · {s.accuracy}{s.lat != null ? <> · <a class="text-primary hover:underline" target="_blank" rel="noopener"
              href={`https://www.openstreetmap.org/?mlat=${s.lat}&mlon=${s.lng}#map=16/${s.lat}/${s.lng}`}>map</a></> : null}</div></li>}</For></ul></Show></CardContent></Card>
      <Card><CardHeader title="What people saw" />
        <CardContent class="space-y-3 text-sm">
          <ul class="space-y-1"><For each={p.d.reports} fallback={<li class="text-muted-foreground">No reports yet.</li>}>{(r: any) => <li>“{r.text}” · {r.by} · {at(r.created_at)}</li>}</For></ul>
          <Show when={p.onReport}>
            <form class="flex gap-2" onSubmit={async (e) => { e.preventDefault(); try { await p.onReport!(text()); setText(""); setMsg("Added. They'll see it too."); } catch (x) { setMsg(errText(x)); } }}>
              <Input aria-label="What you saw" placeholder="Saw them at the trailhead at 9" value={text()} onInput={(e) => setText(e.currentTarget.value)} maxlength={300} />
              <Button type="submit" disabled={!text().trim()}>Add</Button></form>
            <Show when={msg()}><p role="status" class="text-xs">{msg()}</p></Show>
          </Show>
        </CardContent></Card>
    </div>
  );
}

/** @public (loaded by name from the router) */
export function SafetyPerson() {
  const params = useParams({ strict: false }) as () => { handle: string };
  const qc = useQueryClient();
  const q = useQuery(() => ({ queryKey: ["last-seen", params().handle], queryFn: () => get(`/api/v1/safety/people/${encodeURIComponent(params().handle)}`), retry: false }));
  return (
    <Show when={!q.isError} fallback={<Card><CardContent class="py-8 text-sm">You're not in their emergency circle.</CardContent></Card>}>
      <Show when={q.data} fallback={<Skeleton class="h-96" />}>
        <LastSeen d={q.data} onReport={async (text) => { await post(`/api/v1/safety/people/${encodeURIComponent(params().handle)}/reports`, { text, seen_at: Math.floor(Date.now() / 1000) });
          qc.invalidateQueries({ queryKey: ["last-seen", params().handle] }); }} />
      </Show>
    </Show>
  );
}

/** @public (loaded by name from the router) */
export function SeenLink() {
  const params = useParams({ strict: false }) as () => { token: string };
  const q = useQuery(() => ({ queryKey: ["seen", params().token], queryFn: () => get(`/api/v1/public/seen/${encodeURIComponent(params().token)}`), retry: false }));
  return (
    <div class="mx-auto max-w-3xl py-6">
      <Show when={!q.isError} fallback={<Card><CardContent class="py-8 text-sm">This link has expired or been turned off. If you're still worried, contact them directly or call your local emergency number.</CardContent></Card>}>
        <Show when={q.data} fallback={<Skeleton class="h-96" />}>
          <p class="mb-4 rounded-xl bg-bad/10 px-3 py-2 text-sm">{q.data.reason === "sos" ? "They sent an SOS." : "They haven't marked themselves safe after their plan."} This link works until {at(q.data.expires_at)}, and they can see that it was opened.</p>
          <LastSeen d={q.data} />
        </Show>
      </Show>
    </div>
  );
}
