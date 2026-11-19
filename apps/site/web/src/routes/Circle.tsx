/**
 * /circles/$id: one circle. Rename it, move it up or down (the order is used everywhere), choose what it sees and
 * watch the preview follow, see and change who's in it (and, with federation on, followers from other servers),
 * invite someone straight into it, its check-ins, and delete a circle you made.
 */
import { useQuery } from "@tanstack/solid-query";
import { Link, useNavigate, useParams } from "@tanstack/solid-router";
import { createSignal, For, Show } from "solid-js";
import { ArrowDown, ArrowUp, Copy, Link2, UserPlus, X } from "@lucide/solid";
import { del, get, patch, post, put } from "~/lib/api";
import { date } from "~/lib/utils";
import { Card, CardContent, CardHeader } from "~/components/ui/card";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Skeleton } from "~/components/ui/skeleton";
import { PageHeader } from "~/components/Stat";
import { act, qk } from "~/features/social/api";
import { CHOICE } from "~/features/social/Together";
import { PRECISION } from "~/features/social/audience";
import { Avatar, Outcome, PersonName, pill, Sure } from "~/features/social/people";
import { WhatTheySee } from "~/features/social/WhatTheySee";

export default function CirclePage() {
  const params = useParams({ strict: false }) as () => { id: string };
  const id = () => params().id;
  const navigate = useNavigate();
  const q = useQuery(() => ({ queryKey: qk.circle(id()), queryFn: () => get(`/api/v1/circles/${id()}`) }));
  const list = useQuery(() => ({ queryKey: qk.circles, queryFn: () => get("/api/v1/circles") }));
  const a = act("circle"), people = act("people"), fed = act("federation");
  const d = () => q.data, c = () => q.data?.circle;
  const [name, setName] = createSignal<string | null>(null), [handle, setHandle] = createSignal(""), [made, setMade] = createSignal("");
  const move = (by: number) => {
    const ids: string[] = (list.data?.circles ?? []).map((x: any) => x.id);
    const i = ids.indexOf(id()), j = i + by;
    if (i < 0 || j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    a.run(() => put("/api/v1/circles/order", { ids }), by < 0 ? "Moved up." : "Moved down.");
  };
  const rename = (e: SubmitEvent) => {
    e.preventDefault();
    const n = (name() ?? "").trim();
    if (!n || n === c().name) return setName(null);
    a.run(() => patch(`/api/v1/circles/${id()}`, { name: n }), `Renamed to ${n}.`);
    setName(null);
  };
  const outcome = () => ({ note: a.note() || people.note() || fed.note(), err: a.err() || people.err() || fed.err() });

  return (
    <Show when={d()} fallback={<Skeleton class="h-96" />}>
      <PageHeader crumbs={<Link to="/circles" class="hover:underline">Circles</Link>}
        title={c().name}
        subtitle={PRECISION[c().precision]?.help}
        actions={<>
          <Show when={name() === null && c().kind !== "safety"}><Button size="sm" variant="outline" onClick={() => setName(c().name)}>Rename</Button></Show>
          <Button size="sm" variant="ghost" aria-label="Move up" disabled={c().position <= 0} onClick={() => move(-1)}><ArrowUp class="h-4 w-4" /></Button>
          <Button size="sm" variant="ghost" aria-label="Move down" disabled={c().position >= c().of - 1} onClick={() => move(1)}><ArrowDown class="h-4 w-4" /></Button>
          <Show when={c().kind === "custom"}><Sure label="Delete" sure="Delete circle? People stay connected"
            onDo={() => a.run(async () => { await del(`/api/v1/circles/${id()}`); void navigate({ to: "/circles" }); }, "Circle deleted.")} /></Show>
        </>} />
      <Show when={name() !== null}>
        <form class="mb-4 flex flex-wrap items-end gap-2" onSubmit={rename}>
          <div><label for="circle-name" class="mb-1 block text-xs font-medium">Circle name</label>
            <Input id="circle-name" value={name()!} maxlength={40} onInput={(e) => setName(e.currentTarget.value)} class="max-w-64" /></div>
          <Button type="submit">Save</Button><Button type="button" variant="ghost" onClick={() => setName(null)}>Cancel</Button></form>
      </Show>
      <div class="mb-4"><Outcome note={outcome().note} err={outcome().err} /></div>

      <div class="grid gap-6 lg:grid-cols-2">
        <Card data-testid="circle-settings"><CardHeader title="What they see" subtitle="Someone in several circles sees the widest of them." />
          <CardContent class="space-y-4 text-sm">
            <fieldset><legend class="mb-1.5 text-xs font-medium">History</legend>
              <div class="flex flex-wrap gap-1.5">
                <For each={d().precisions}>{(p: string) => <button type="button" class={pill(c().precision === p)} aria-pressed={c().precision === p ? "true" : "false"}
                  onClick={() => a.run(() => patch(`/api/v1/circles/${id()}`, { precision: p }), `${c().name} now sees: ${PRECISION[p].label.toLowerCase()}.`)}>{PRECISION[p].label}</button>}</For>
              </div></fieldset>
            <fieldset class="flex flex-wrap gap-4 text-xs"><legend class="sr-only">Also</legend>
              <label class="flex items-center gap-1.5"><input type="checkbox" checked={c().sees_lists} onChange={(e) => a.run(() => patch(`/api/v1/circles/${id()}`, { sees_lists: e.currentTarget.checked }))} />Lists</label>
              <label class="flex items-center gap-1.5"><input type="checkbox" checked={c().sees_trips} onChange={(e) => a.run(() => patch(`/api/v1/circles/${id()}`, { sees_trips: e.currentTarget.checked }))} />Trips</label>
              <label class="flex items-center gap-1.5"><input type="checkbox" checked={c().location === "latest"} onChange={(e) => a.run(() => patch(`/api/v1/circles/${id()}`, { location: e.currentTarget.checked ? "latest" : "off" }))} />Latest check-in</label>
            </fieldset>
            <label class="flex flex-wrap items-center gap-2 text-xs"><span class="font-medium">When they add you to a check-in</span>
              <select class="rounded-lg border bg-background px-2 py-1" value={c().tag_approval ?? "default"} data-testid="circle-tag-approval"
                onChange={(e) => a.run(() => patch(`/api/v1/circles/${id()}`, { tag_approval: e.currentTarget.value }), "Saved.")}>
                <For each={["default", "ask", "auto", "never"]}>{(v) => <option value={v}>{CHOICE[v]}</option>}</For>
              </select></label>
            <WhatTheySee preview={d().preview} name={c().name} />
          </CardContent></Card>

        <Card data-testid="circle-members"><CardHeader title="Who's in it" subtitle="They never see which circles they're in." />
          <CardContent class="space-y-4 text-sm">
            <Show when={d().members.length || d().remote?.members.length} fallback={<p class="text-muted-foreground">No one yet.</p>}>
              <ul class="space-y-2">
                <For each={d().members}>{(m: any) => <li class="flex items-center gap-2"><Avatar who={m} />
                  <Link to="/people/$handle" params={{ handle: m.handle ?? m.id }} class="hover:underline"><PersonName who={m} /></Link>
                  <button type="button" class="ml-auto text-muted-foreground hover:text-foreground" aria-label={`Remove ${m.name} from ${c().name}`}
                    onClick={() => people.run(() => del(`/api/v1/circles/${id()}/members/${m.id}`), `${m.name} removed.`)}><X class="h-4 w-4" /></button></li>}</For>
                <For each={d().remote?.members ?? []}>{(m: any) => <li class="flex items-center gap-2"><Avatar who={m} /><PersonName who={m} remote />
                  <button type="button" class="ml-auto text-muted-foreground hover:text-foreground" aria-label={`Remove ${m.name} from ${c().name}`}
                    onClick={() => fed.run(() => del(`/api/v1/federation/followers/${m.id}/circles/${id()}`), `${m.name} removed.`)}><X class="h-4 w-4" /></button></li>}</For>
              </ul>
            </Show>
            <Show when={d().addable.length || d().remote?.addable.length}>
              <div><p class="mb-1.5 text-xs font-medium">Add from your people</p>
                <div class="flex flex-wrap gap-1.5">
                  <For each={d().addable}>{(m: any) => <button type="button" class={pill(false)} onClick={() => people.run(() => put(`/api/v1/circles/${id()}/members/${m.id}`), `${m.name} added.`)}>+ {m.name}</button>}</For>
                  <For each={d().remote?.addable ?? []}>{(m: any) => <button type="button" class={pill(false)} title={m.handle}
                    onClick={() => fed.run(() => put(`/api/v1/federation/followers/${m.id}/circles/${id()}`), `${m.name} added.`)}>+ {m.name} <span class="opacity-70">{m.handle}</span></button>}</For>
                </div></div>
            </Show>
            <Show when={d().pending.length}>
              <div><p class="mb-1 text-xs font-medium">Invited, waiting for a yes</p>
                <ul class="space-y-1"><For each={d().pending}>{(r: any) => <li class="flex items-center gap-2"><PersonName who={r.to} />
                  <button type="button" class="text-xs text-muted-foreground hover:underline" onClick={() => people.run(() => del(`/api/v1/connections/${r.id}`), "Cancelled.")}>Cancel</button></li>}</For></ul></div>
            </Show>
            <form class="flex flex-wrap items-end gap-2 border-t pt-3" onSubmit={(e) => { e.preventDefault(); if (!handle().trim()) return;
              people.run(() => post("/api/v1/connections", { handle: handle(), kind: "invite", circle_id: id() }), (r: any) => r.connected ? "You're connected." : `Invitation sent to ${r.to?.name}: they join ${c().name} if they say yes.`); setHandle(""); }}>
              <div><label for="circle-invite" class="mb-1 block text-xs font-medium">Invite someone into {c().name}</label>
                <Input id="circle-invite" placeholder="@name" value={handle()} onInput={(e) => setHandle(e.currentTarget.value)} autocomplete="off" autocapitalize="none" spellcheck={false} class="max-w-56" /></div>
              <Button type="submit"><UserPlus class="h-4 w-4" />Invite</Button>
              <Button type="button" variant="outline" onClick={() => people.run(async () => { const r = await post("/api/v1/circles/links", { circle_id: id() }); setMade(`${location.origin}${r.path}`); return r; },
                "Link ready: copy it and send it yourself.")}><Link2 class="h-4 w-4" />Make a link</Button>
            </form>
            <Show when={made()}>
              <div class="flex items-center gap-2"><Input readonly value={made()} aria-label="Invite link" onFocus={(e) => e.currentTarget.select()} />
                <Button size="sm" variant="outline" onClick={() => navigator.clipboard?.writeText(made())}><Copy class="h-3.5 w-3.5" />Copy</Button></div>
              <p class="text-xs text-muted-foreground">Shown once. Only its fingerprint is kept.</p>
            </Show>
            <Show when={d().links.length}>
              <ul class="space-y-1 text-xs"><For each={d().links}>{(l: any) => <li>Link · {l.uses}/{l.max_uses} used · expires {date(l.expires_at)}
                <button type="button" class="ml-2 text-muted-foreground hover:underline" onClick={() => people.run(() => del(`/api/v1/circles/links/${l.id}`), "Link revoked.")}>Revoke</button></li>}</For></ul>
            </Show>
          </CardContent></Card>
      </div>

      <Card class="mt-6"><CardHeader title={`Shared with ${c().name}`} subtitle="Your check-ins this circle can see, newest first." />
        <CardContent class="text-sm"><Show when={d().checkins.length} fallback={<p class="text-muted-foreground">Nothing yet. <Link to="/check-in" class="text-primary hover:underline">Check in</Link></p>}>
          <ul class="space-y-1"><For each={d().checkins}>{(k: any) => <li><b>{k.name}</b>{k.city ? `, ${k.city}` : ""} · {date(k.at)}{k.note ? <span class="text-muted-foreground"> · “{k.note}”</span> : null}</li>}</For></ul>
        </Show></CardContent></Card>
    </Show>
  );
}
