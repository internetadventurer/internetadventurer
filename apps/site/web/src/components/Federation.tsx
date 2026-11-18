/**
 * Circles › On other servers: switch federation on (your public name becomes your address), approve people who follow
 * you from Mastodon and other servers and choose their circles, and follow people elsewhere.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/solid-query";
import { createSignal, For, Show } from "solid-js";
import { Globe2 } from "@lucide/solid";
import { del, errText, get, post, put } from "~/lib/api";
import { Card, CardContent, CardHeader } from "~/components/ui/card";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Badge } from "~/components/ui/badge";

const pill = (on: boolean) => `rounded-full px-2.5 py-1 text-xs ring-1 transition ${on ? "bg-primary text-primary-foreground ring-primary" : "ring-border hover:bg-muted"}`;
const who = (a: any) => <span class="font-medium">{a.name ?? a.handle}{a.handle ? <span class="ml-1 text-xs text-muted-foreground">{a.handle}</span> : ""}</span>;

export function FederationCard(props: { circles: { id: string; name: string; kind: string }[] }) {
  const qc = useQueryClient();
  const q = useQuery(() => ({ queryKey: ["federation"], queryFn: () => get("/api/v1/federation") }));
  const [msg, setMsg] = createSignal(""), [addr, setAddr] = createSignal("");
  const act = useMutation(() => ({
    mutationFn: async (x: { run: () => Promise<any>; ok?: string }) => ({ r: await x.run(), ok: x.ok }),
    onSuccess: ({ ok }) => { setMsg(ok ?? ""); qc.invalidateQueries({ queryKey: ["federation"] }); },
    onError: (e) => setMsg(errText(e)),
  }));
  const run = (fn: () => Promise<any>, ok?: string) => act.mutate({ run: fn, ok });
  const circles = () => props.circles.filter((c) => c.kind !== "safety");
  const d = () => q.data;
  return (
    <Card class="mt-6" data-testid="federation"><CardHeader title="On other servers"
      subtitle="Mastodon and other ActivityPub apps. Off by default. Followers need your yes; public check-ins go to all of them, circle check-ins only to the ones you put in that circle. Nothing else leaves." />
      <CardContent class="space-y-4 text-sm">
        <Show when={d()}>
          <div class="flex flex-wrap items-center gap-3">
            <Show when={d().enabled} fallback={<Button disabled={!d().can_enable} onClick={() => run(() => post("/api/v1/federation", { enabled: true }), "You're on other servers now.")}>
              <Globe2 class="h-4 w-4" />Turn on</Button>}>
              <span>Your address: <b data-testid="fed-address">{d().address}</b></span>
              <Button size="sm" variant="ghost" onClick={() => run(() => post("/api/v1/federation", { enabled: false }), "Turned off. Other servers can no longer find you.")}>Turn off</Button>
            </Show>
            <Show when={!d().can_enable}><span class="text-xs text-muted-foreground">Choose a public name in Account first; it becomes your address.</span></Show>
          </div>
          <Show when={d().enabled}>
            <div>
              <p class="mb-1 font-medium">Followers</p>
              <ul class="space-y-2"><For each={d().followers} fallback={<li class="text-muted-foreground">No one yet. Share your address.</li>}>{(f: any) => <li class="flex flex-wrap items-center gap-2">
                {who(f)}<Show when={f.state === "pending"} fallback={<span class="flex flex-wrap gap-1"><For each={circles()}>{(c) => { const inIt = () => f.circles.includes(c.id);
                  return <button type="button" class={pill(inIt())} aria-pressed={inIt() ? "true" : "false"}
                    onClick={() => run(() => inIt() ? del(`/api/v1/federation/followers/${f.id}/circles/${c.id}`) : put(`/api/v1/federation/followers/${f.id}/circles/${c.id}`))}>{c.name}</button>; }}</For>
                  <button type="button" class="text-xs text-muted-foreground hover:underline" onClick={() => run(() => del(`/api/v1/federation/followers/${f.id}`), "Removed.")}>Remove</button></span>}>
                  <Badge>wants to follow</Badge>
                  <Button size="sm" onClick={() => run(() => post(`/api/v1/federation/followers/${f.id}/accept`, {}), "Approved. Choose their circles.")}>Approve</Button>
                  <Button size="sm" variant="ghost" onClick={() => run(() => post(`/api/v1/federation/followers/${f.id}/reject`), "Declined.")}>Decline</Button>
                </Show></li>}</For></ul>
            </div>
            <div>
              <p class="mb-1 font-medium">Following</p>
              <form class="mb-2 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); run(() => post("/api/v1/federation/following", { handle: addr() }), "Follow request sent."); setAddr(""); }}>
                <Input aria-label="Their address" placeholder="@name@mastodon.social" value={addr()} onInput={(e) => setAddr(e.currentTarget.value)} class="max-w-72" />
                <Button type="submit" disabled={!addr().trim()}>Follow</Button></form>
              <ul class="space-y-1"><For each={d().following}>{(f: any) => <li class="flex items-center gap-2">{who(f)}<Badge>{f.state === "accepted" ? "following" : f.state}</Badge>
                <button type="button" class="text-xs text-muted-foreground hover:underline" onClick={() => run(() => del(`/api/v1/federation/following/${f.id}`), "Unfollowed.")}>Unfollow</button></li>}</For></ul>
            </div>
          </Show>
          <Show when={msg()}><p role="status" class="rounded-xl bg-muted px-3 py-2">{msg()}</p></Show>
        </Show>
      </CardContent></Card>
  );
}
