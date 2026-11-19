/**
 * /circles: your people. Requests waiting for you, your circles (each opens its own page, where what it sees is set),
 * check-ins shared with you, everyone you're connected with and which circles they're in, finding people by name,
 * suggestions from Foursquare while that's on, and invite links you share yourself. Federation lives in /privacy-center.
 */
import { useQuery } from "@tanstack/solid-query";
import { Link } from "@tanstack/solid-router";
import { createSignal, For, Show } from "solid-js";
import { Check, ChevronRight, Copy, Link2, MapPin, Plus, ShieldCheck, UserPlus } from "@lucide/solid";
import { del, get, post, put } from "~/lib/api";
import { date } from "~/lib/utils";
import { Card, CardContent, CardHeader } from "~/components/ui/card";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Badge } from "~/components/ui/badge";
import { Skeleton } from "~/components/ui/skeleton";
import { PageHeader } from "~/components/Stat";
import { CircleFeed } from "~/components/CheckIn";
import { act, qk } from "~/features/social/api";
import { PRECISION } from "~/features/social/audience";
import { Avatar, PersonName, pill, Sure } from "~/features/social/people";

const nameOf = (w: any) => <PersonName who={w} />;

export default function Circles() {
  const q = useQuery(() => ({ queryKey: qk.circles, queryFn: () => get("/api/v1/circles") }));
  const a = act("people");
  const run = a.run, note = a.note, err = a.err;
  const d = () => q.data;
  const [handle, setHandle] = createSignal(""), [newName, setNewName] = createSignal("");
  const [linkCircle, setLinkCircle] = createSignal(""), [made, setMade] = createSignal("");
  const circleName = (id: string) => d()?.circles.find((c: any) => c.id === id)?.name ?? "";

  return (
    <Show when={d()} fallback={<Skeleton class="h-96" />}>
      <PageHeader title={<>Your <span class="vibrant-text">circles</span></>}
        subtitle="People you choose, each seeing exactly as much as you decide. Nobody joins without saying yes, and nobody sees which circle they're in."
        actions={<>
          <Link to="/check-in" class="aurora inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-sm font-semibold"><MapPin class="h-4 w-4" />Check in</Link>
          <Link to="/privacy-center" class="inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-sm ring-1 ring-border hover:bg-muted"><ShieldCheck class="h-4 w-4" />Privacy center</Link>
        </>} />
      <Show when={note()}><p role="status" class="mb-4 rounded-xl bg-muted px-3 py-2 text-sm">{note()}</p></Show>
      <Show when={err()}><p role="alert" class="mb-4 rounded-xl bg-bad/10 px-3 py-2 text-sm text-bad">{err()}</p></Show>

      <Show when={d().incoming.length}>
        <Card class="mb-6" data-testid="circle-requests"><CardHeader title="Waiting for you" subtitle="Say yes, and choose which of your circles they join." />
          <CardContent><ul class="space-y-3 text-sm"><For each={d().incoming}>{(r: any) => {
            const [into, setInto] = createSignal(d().circles.find((c: any) => c.kind === "friends")?.id ?? "");
            return <li class="flex flex-wrap items-center gap-3">
              <Avatar who={r.from} />{nameOf(r.from)}
              <span class="text-muted-foreground">{r.kind === "invite" ? "invited you to connect" : "asked to see your travels"}{r.via === "foursquare" ? " · a Foursquare friend" : ""}</span>
              <select aria-label="Add them to" class="rounded-full border bg-card px-3 py-1 text-xs" value={into()} onChange={(e) => setInto(e.currentTarget.value)}>
                <For each={d().circles}>{(c: any) => <option value={c.id}>{c.name}</option>}</For></select>
              <Button size="sm" onClick={() => run(() => post(`/api/v1/connections/${r.id}/accept`, { circle_id: into() }), `You're connected with ${r.from.name}.`)}><Check class="h-3.5 w-3.5" />Accept</Button>
              <Button size="sm" variant="ghost" onClick={() => run(() => post(`/api/v1/connections/${r.id}/decline`), "Declined.")}>Decline</Button>
            </li>; }}</For></ul></CardContent></Card>
      </Show>

      <div class="mb-6"><CircleFeed /></div>

      <div class="grid gap-6 lg:grid-cols-2">
        <For each={d().circles}>{(c: any) => (
          <Card data-testid={`circle-${c.kind}-${c.name}`}>
            <Link to="/circles/$id" params={{ id: c.id }} class="block rounded-[inherit] transition hover:bg-muted/40" aria-label={`${c.name}: open its page`}>
              <CardHeader title={c.name} subtitle={`Sees ${PRECISION[c.precision]?.label.toLowerCase() ?? c.precision}${[c.sees_lists && "lists", c.sees_trips && "trips", c.location === "latest" && "your latest check-in"].filter(Boolean).map((x) => `, ${x}`).join("")}`}
                action={<ChevronRight class="h-4 w-4 text-muted-foreground" />} />
              <CardContent class="text-sm">
                <Show when={c.members.length} fallback={<p class="text-xs text-muted-foreground">No one yet.</p>}>
                  <ul class="flex flex-wrap gap-2"><For each={c.members}>{(m: any) => <li class="flex items-center gap-1.5 rounded-full bg-muted py-0.5 pl-0.5 pr-2 text-xs"><Avatar who={m} />{m.name}</li>}</For></ul>
                </Show>
              </CardContent>
            </Link>
          </Card>)}</For>
        <Card><CardHeader title="New circle" subtitle="Hiking crew, colleagues, the reunion trip…" />
          <CardContent><form class="flex gap-2" onSubmit={(e) => { e.preventDefault(); run(() => post("/api/v1/circles", { name: newName() }), "Circle added."); setNewName(""); }}>
            <Input aria-label="Circle name" placeholder="Name" value={newName()} onInput={(e) => setNewName(e.currentTarget.value)} maxlength={40} />
            <Button type="submit" disabled={!newName().trim()}><Plus class="h-4 w-4" />Add</Button></form></CardContent></Card>
      </div>

      <Card class="mt-6" data-testid="circle-people"><CardHeader title="Your people" subtitle="Everyone you're connected with. Tick the circles they belong to; they never see which." />
        <CardContent>
          <Show when={d().people.length} fallback={<p class="text-sm text-muted-foreground">No connections yet. Find people below, or share an invite link.</p>}>
            <ul class="divide-y text-sm"><For each={d().people}>{(p: any) => (
              <li class="flex flex-wrap items-center gap-3 py-2.5">
                <Avatar who={p} /><Link to="/people/$handle" params={{ handle: p.handle ?? p.id }} class="hover:underline">{nameOf(p)}</Link>
                <span class="text-xs text-muted-foreground">since {date(p.since)}</span>
                <span class="flex flex-wrap gap-1"><For each={d().circles}>{(c: any) => { const inIt = () => p.circles.includes(c.id);
                  return <button type="button" class={pill(inIt())} aria-pressed={inIt() ? "true" : "false"}
                    onClick={() => run(() => inIt() ? del(`/api/v1/circles/${c.id}/members/${p.id}`) : put(`/api/v1/circles/${c.id}/members/${p.id}`))}>{c.name}</button>; }}</For></span>
                <Sure class="ml-auto" label="Disconnect" sure="Disconnect? You'll both stop seeing each other"
                  onDo={() => run(() => del(`/api/v1/connected/${p.id}`), `Disconnected from ${p.name}.`)} />
              </li>)}</For></ul>
          </Show>
        </CardContent></Card>

      <div class="mt-6 grid gap-6 lg:grid-cols-2">
        <Card><CardHeader title="Find people" subtitle="By their public name on Internet Adventurer." />
          <CardContent class="space-y-3 text-sm">
            <form class="flex flex-wrap gap-2" onSubmit={(e) => e.preventDefault()}>
              <Input aria-label="Their name" placeholder="@name" value={handle()} onInput={(e) => setHandle(e.currentTarget.value)} class="max-w-56" />
              <Button type="button" disabled={!handle().trim()} onClick={() => run(() => post("/api/v1/connections", { handle: handle(), kind: "invite" }),
                (r) => r.connected ? "You're connected." : `Invitation sent to ${r.to?.name}.`)}><UserPlus class="h-4 w-4" />Invite</Button>
              <Button type="button" variant="outline" disabled={!handle().trim()} onClick={() => run(() => post("/api/v1/connections", { handle: handle(), kind: "request" }),
                (r) => r.connected ? "You're connected." : `Request sent to ${r.to?.name}.`)}>Ask to follow</Button>
            </form>
            <Show when={d().outgoing.length}>
              <ul class="space-y-1.5"><For each={d().outgoing}>{(o: any) => <li class="flex items-center gap-2"><Avatar who={o.to} />{nameOf(o.to)}
                <Badge>{o.kind === "invite" ? "invited" : "asked"}</Badge>
                <button type="button" class="text-xs text-muted-foreground hover:underline" onClick={() => run(() => del(`/api/v1/connections/${o.id}`), "Cancelled.")}>Cancel</button></li>}</For></ul>
            </Show>
          </CardContent></Card>

        <Card data-testid="circle-links"><CardHeader title="Invite links" subtitle="Share one yourself, by message or in person. We never contact anyone. Each link works once by default and expires in two weeks." />
          <CardContent class="space-y-3 text-sm">
            <div class="flex flex-wrap items-center gap-2">
              <select aria-label="They join" class="rounded-full border bg-card px-3 py-1.5 text-xs" value={linkCircle()} onChange={(e) => setLinkCircle(e.currentTarget.value)}>
                <option value="">Friends</option><For each={d().circles.filter((c: any) => c.kind !== "friends")}>{(c: any) => <option value={c.id}>{c.name}</option>}</For></select>
              <Button size="sm" onClick={() => run(async () => { const r = await post("/api/v1/circles/links", { circle_id: linkCircle() || null }); setMade(`${location.origin}${r.path}`); return r; }, "Link ready: copy it and send it yourself.")}>
                <Link2 class="h-3.5 w-3.5" />Make a link</Button>
            </div>
            <Show when={made()}>
              <div class="flex items-center gap-2"><Input readonly value={made()} aria-label="Invite link" onFocus={(e) => e.currentTarget.select()} />
                <Button size="sm" variant="outline" onClick={() => navigator.clipboard?.writeText(made())}><Copy class="h-3.5 w-3.5" />Copy</Button></div>
              <p class="text-xs text-muted-foreground">Shown once. Only its fingerprint is kept, so we can't show it again.</p>
            </Show>
            <Show when={d().links.length}>
              <ul class="space-y-1 text-xs"><For each={d().links}>{(l: any) => <li>Into {circleName(l.circle_id) || "Friends"} · {l.uses}/{l.max_uses} used · expires {date(l.expires_at)}
                <button type="button" class="ml-2 text-muted-foreground hover:underline" onClick={() => run(() => del(`/api/v1/circles/links/${l.id}`), "Link revoked.")}>Revoke</button></li>}</For></ul>
            </Show>
          </CardContent></Card>
      </div>

      <p class="mt-6 text-sm text-muted-foreground">People on Mastodon and other servers, and everything else about who sees what:{" "}
        <Link to="/privacy-center" class="text-primary hover:underline">the privacy center</Link>.</p>

      <Show when={d().suggestions.foursquare}>{(f) => (
        <Card class="mt-6" data-testid="circle-foursquare"><CardHeader title="From your Foursquare friends"
          subtitle="Friends who are already here can be invited. For the rest, make an invite link and send it yourself. Connections you make stay yours, even if Foursquare goes." />
          <CardContent class="space-y-3 text-sm">
            <Show when={f().members.length} fallback={<p class="text-muted-foreground">None of your Foursquare friends are members yet.</p>}>
              <ul class="space-y-2"><For each={f().members}>{(m: any) => <li class="flex items-center gap-2"><Avatar who={m} />{nameOf(m)}
                <Button size="sm" variant="outline" onClick={() => run(() => post("/api/v1/connections", { member_id: m.id, kind: "invite", via: "foursquare" }), `Invitation sent to ${m.name}.`)}>
                  <UserPlus class="h-3.5 w-3.5" />Invite</Button></li>}</For></ul>
            </Show>
            <Show when={f().others.length}>
              <details><summary class="cursor-pointer text-muted-foreground">{f().others.length} more aren't members yet</summary>
                <p class="mt-2 text-xs">{f().others.map((o: any) => o.name).join(", ")}</p>
                <p class="mt-2 text-xs text-muted-foreground">Make an invite link above and send it to whoever you'd like.</p></details>
            </Show>
          </CardContent></Card>)}
      </Show>
    </Show>
  );
}
