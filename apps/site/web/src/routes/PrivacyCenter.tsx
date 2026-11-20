/**
 * /privacy-center: who can see what of yours, on one page. Each section says where it's changed; links you've shared can be
 * revoked right here. Federation is switched on and managed here too, and is described only as "off" until it is.
 */
import { useQuery, useQueryClient } from "@tanstack/solid-query";
import { Link } from "@tanstack/solid-router";
import { createSignal, For, Show } from "solid-js";
import { Globe2, Lock } from "@lucide/solid";
import { del, errText, get, post, put } from "~/lib/api";
import { date } from "~/lib/utils";
import { Card, CardContent, CardHeader } from "~/components/ui/card";
import { Skeleton } from "~/components/ui/skeleton";
import { PageHeader } from "~/components/Stat";
import { FederationCard } from "~/components/Federation";
import { act, qk } from "~/features/social/api";
import { describe, PRECISION } from "~/features/social/audience";
import { Outcome, Sure } from "~/features/social/people";
import { WithYou } from "~/features/social/Together";
import { ApiKeys } from "~/features/social/ApiKeys";

const go = "text-xs text-primary hover:underline";

export default function PrivacyCenter() {
  const q = useQuery(() => ({ queryKey: qk.privacy, queryFn: () => get("/api/v1/privacy") }));
  const a = act("privacy"), aud = act("circle");
  const p = () => q.data;
  const links = () => p() ? p().links.invites.length + p().links.journals.length + p().links.plans.length + p().links.alerts.length : 0;
  return (
    <Show when={p()} fallback={<Skeleton class="h-96" />}>
      <PageHeader title={<>Privacy <span class="vibrant-text">center</span></>}
        subtitle="Everything that decides who sees what of yours. Nothing is shared until you choose; here's everything you've chosen." />
      <div class="mb-4"><Outcome note={a.note() || aud.note()} err={a.err() || aud.err()} /></div>
      <div class="grid gap-6 lg:grid-cols-2">
        <Card data-testid="privacy-profile"><CardHeader title="Your public profile" action={<Link to="/account" class={go}>Change in Account</Link>} />
          <CardContent class="space-y-1 text-sm">
            <p class="flex items-center gap-1.5">{p().profile.public ? <Globe2 class="h-4 w-4" /> : <Lock class="h-4 w-4" />}
              {p().profile.public ? "On: your name, photo, home city and summary stats are public. Never single check-ins, times or where you are." : "Off: only you and your circles see anything."}</p>
            <Show when={p().profile.public}><p class="text-muted-foreground">Explorer level and badges: {p().profile.level ? "shown" : "hidden"}.</p></Show>
          </CardContent></Card>

        <Card data-testid="privacy-checkins"><CardHeader title="New check-ins go to" action={<Link to="/check-in" class={go}>Check in</Link>} />
          <CardContent class="space-y-2 text-sm">
            <p><b>{describe(p().checkins.audience, p().circles, p().federation.enabled)}</b>
              <span class="text-muted-foreground">{p().checkins.audience.remembered ? " · remembered from your last choice" : " · until you choose otherwise"}</span></p>
            <Show when={p().checkins.audience.remembered}>
              <button type="button" class={go} onClick={() => aud.run(() => put("/api/v1/checkin/audience", { forget: true }), "Forgotten: new check-ins start as just you.")}>Forget it</button></Show>
            <p class="text-xs text-muted-foreground">{p().checkins.shared_recently} check-in{p().checkins.shared_recently === 1 ? "" : "s"} shared in the last two months.</p>
          </CardContent></Card>

        <Card class="lg:col-span-2" data-testid="privacy-circles"><CardHeader title="Your circles" subtitle={`${p().connections} connection${p().connections === 1 ? "" : "s"}. Someone in several circles sees the widest of them.`}
          action={<Link to="/circles" class={go}>All circles</Link>} />
          <CardContent>
            <table class="w-full text-left text-sm">
              <thead class="text-xs text-muted-foreground"><tr><th class="py-1.5 font-medium">Circle</th><th class="font-medium">Sees</th><th class="font-medium">Also</th><th class="text-right font-medium">People</th></tr></thead>
              <tbody class="divide-y"><For each={p().circles}>{(c: any) => <tr>
                <td class="py-2"><Link to="/circles/$id" params={{ id: c.id }} class="font-medium hover:underline">{c.name}</Link></td>
                <td>{PRECISION[c.precision]?.label}</td>
                <td class="text-muted-foreground">{[c.lists && "lists", c.trips && "trips", c.latest && "latest check-in"].filter(Boolean).join(", ") || "—"}</td>
                <td class="text-right">{c.people}{c.followers ? ` + ${c.followers} on other servers` : ""}</td>
              </tr>}</For></tbody>
            </table>
          </CardContent></Card>

        <WithYou />
        <Card data-testid="privacy-zones"><CardHeader title="Privacy zones" action={<Link to="/account" class={go}>Change in Account</Link>} />
          <CardContent class="text-sm"><p>{p().zones.count ? `${p().zones.count} zone${p().zones.count === 1 ? "" : "s"}: nothing inside them is shown as an exact place, to anyone.` : "None yet. Add home or work so exact places around them never show."}</p>
            <Show when={p().devices}><p class="mt-1 text-xs text-muted-foreground">{p().devices} device{p().devices === 1 ? "" : "s"} recording your location. Your trail is never shown to anyone.</p></Show>
          </CardContent></Card>

        <Card data-testid="privacy-links"><CardHeader title="Links you've shared" subtitle="Anyone with one of these can open what it points to, until it ends or you revoke it." />
          <CardContent class="space-y-2 text-sm">
            <Show when={links()} fallback={<p class="text-muted-foreground">None open.</p>}>
              <ul class="space-y-2">
                <For each={p().links.invites}>{(l: any) => <li class="flex flex-wrap items-center gap-2">Invite into {l.circle ?? "Friends"}
                  <span class="text-xs text-muted-foreground">{l.uses}/{l.max_uses} used · ends {date(l.expires_at)}</span>
                  <Sure class="ml-auto" label="Revoke" sure="Revoke it?" onDo={() => a.run(() => del(`/api/v1/circles/links/${l.id}`), "Invite link revoked.")} /></li>}</For>
                <For each={p().links.journals}>{(l: any) => <li class="flex flex-wrap items-center gap-2">A trip journal
                  <span class="text-xs text-muted-foreground">since {date(l.created_at)}</span>
                  <Sure class="ml-auto" label="Revoke" sure="Revoke it?" onDo={() => a.run(() => post(`/api/v1/trips/${encodeURIComponent(l.trip_id)}/share`, { shared: false }), "Journal link revoked.")} /></li>}</For>
                <For each={p().links.plans}>{(l: any) => <li class="flex flex-wrap items-center gap-2">Plan: {l.title}
                  <span class="text-xs text-muted-foreground">since {date(l.created_at)}</span>
                  <Sure class="ml-auto" label="Revoke" sure="Revoke it?" onDo={() => a.run(() => del(`/api/v1/plans/${l.id}/link`), "Plan link revoked.")} /></li>}</For>
                <For each={p().links.alerts}>{(l: any) => <li class="flex flex-wrap items-center gap-2">Safety alert ({l.reason === "sos" ? "SOS" : "overdue"})
                  <span class="text-xs text-muted-foreground">ends {date(l.expires_at, 16).replace("T", " ")}</span>
                  <Sure class="ml-auto" label="Revoke" sure="Revoke it?" onDo={() => a.run(() => del(`/api/v1/safety/links/${l.id}`), "Alert link revoked.")} /></li>}</For>
              </ul>
            </Show>
          </CardContent></Card>

        <ConnectedApps />

        <Card data-testid="privacy-writes"><CardHeader title="Apps that can write" action={<Link to="/account" class={go}>Change in Account</Link>} />
          <CardContent class="text-sm"><p>Foursquare: {p().writes.foursquare ? "may save best-of places and publish the lists you choose." : "read only. Nothing is written to your Foursquare account."}</p></CardContent></Card>
        <ApiKeys />
      </div>
      <FederationCard circles={p().circles} />
    </Show>
  );
}

/** Apps the member connected over OAuth, with what each may do, and a way to disconnect. */
function ConnectedApps() {
  const qc = useQueryClient();
  const q = useQuery(() => ({ queryKey: ["oauth-connected"], queryFn: () => get<{ apps: any[] }>("/api/v1/oauth/connected") }));
  const [note, setNote] = createSignal("");
  return (
    <Card data-testid="privacy-apps"><CardHeader title="Connected apps" subtitle="Apps you allowed on the consent screen. Each sees only what you ticked." />
      <CardContent class="space-y-2 text-sm">
        <Show when={(q.data?.apps ?? []).length} fallback={<p class="text-muted-foreground">None. <Link to="/platform/developers/apps" class="text-primary hover:underline">Apps you could connect</Link></p>}>
          <ul class="space-y-2">
            <For each={q.data!.apps}>{(c: any) => (
              <li class="flex flex-wrap items-center gap-2" data-testid="connected-app"><b>{c.name}</b>
                <span class="text-xs text-muted-foreground">{c.scopes.join(", ")} · {c.precision === "city" ? "cities only" : "exact places"} · since {date(c.created_at)}{c.last_used_at ? ` · last used ${date(c.last_used_at)}` : ""}</span>
                <Sure class="ml-auto" label="Disconnect" sure={`Disconnect ${c.name}?`} onDo={async () => {
                  try { await del(`/api/v1/oauth/connected/${c.id}`); setNote(`${c.name} is disconnected; its tokens no longer work.`); qc.invalidateQueries({ queryKey: ["oauth-connected"] }); }
                  catch (e) { setNote(errText(e)); } }} /></li>)}</For>
          </ul>
        </Show>
        <Show when={note()}><p role="status" class="text-xs text-muted-foreground">{note()}</p></Show>
      </CardContent></Card>
  );
}
