/**
 * Admin › Developers: every app on the platform and the review queue (its count is the badge on Admin's menu). Review
 * checks the listing, the logo, the privacy policy and terms (each a link to open) and which version of the app
 * guidelines the developer accepted. Approve, reject with a note, suspend and restore, verify, set an app's hourly
 * limit, list or unlist it in the gallery, and the platform's usage. Server: features/devadmin.ts.
 */
import { useQuery, useQueryClient } from "@tanstack/solid-query";
import { createSignal, For, Show } from "solid-js";
import { BadgeCheck } from "@lucide/solid";
import { errText, get, post } from "~/lib/api";
import { date } from "~/lib/utils";
import { Card, CardContent, CardHeader } from "~/components/ui/card";
import { Button } from "~/components/ui/button";
import { Input, Textarea } from "~/components/ui/input";
import { Badge } from "~/components/ui/badge";
import { AppLogo, UsageView } from "~/features/platform/parts";
import { Stat } from "~/components/Stat";

const LABEL: Record<string, string> = { development: "In development", review: "Waiting for review", approved: "Approved", rejected: "Changes needed", suspended: "Suspended" };
const FILTERS = ["all", "review", "approved", "development", "rejected", "suspended"] as const;

export function DevelopersPanel() {
  const qc = useQueryClient();
  const q = useQuery(() => ({ queryKey: ["admin-developers"], queryFn: () => get<any>("/api/v1/admin/developers") }));
  const [filter, setFilter] = createSignal<(typeof FILTERS)[number]>("review");
  const [msg, setMsg] = createSignal(""), [err, setErr] = createSignal("");
  const act = async (id: string, body: Record<string, unknown>, ok: string) => {
    setErr(""); setMsg("");
    try { qc.setQueryData(["admin-developers"], await post(`/api/v1/admin/developers/${id}`, body)); qc.invalidateQueries({ queryKey: ["admin-queue"] }); setMsg(ok); return true; }
    catch (e) { setErr(errText(e, { ref: false })); return false; }
  };
  const apps = () => (q.data?.apps ?? []).filter((a: any) => filter() === "all" || a.state === filter());
  return (
    <Show when={q.data} fallback={<p class="text-sm text-muted-foreground">{q.error ? errText(q.error) : "Loading…"}</p>}>
      {(d) => (
        <div class="space-y-6" data-testid="admin-developers">
          <div class="grid gap-3 sm:grid-cols-4">
            <Stat label="Apps" value={d().apps.length} />
            <Stat label="Developers" value={d().developers} />
            <Stat label="Waiting for review" value={d().waiting} />
            <Stat label="Default hourly limit" value={d().default_limit} hint="per key or token" />
          </div>
          <Show when={msg()}><p role="status" class="text-sm text-muted-foreground">{msg()}</p></Show>
          <Show when={err()}><p role="alert" class="text-sm text-bad">{err()}</p></Show>
          <Card><CardHeader title="Apps" subtitle="The queue first. Rejecting or suspending needs a note: the developer sees it on their dashboard."
            action={<div class="flex flex-wrap gap-1" role="group" aria-label="Show">
              <For each={FILTERS}>{(f) => <button type="button" aria-pressed={filter() === f ? "true" : "false"} onClick={() => setFilter(f)}
                class={`rounded-full px-2.5 py-1 text-xs ring-1 ${filter() === f ? "bg-ice font-semibold text-primary ring-primary/40" : "ring-border hover:bg-muted"}`}>{f === "all" ? "All" : LABEL[f]}
                {f === "review" && d().waiting ? <span class="ml-1 rounded-full bg-warn px-1.5 text-[10px] text-primary-foreground">{d().waiting}</span> : null}</button>}</For></div>} />
            <CardContent class="space-y-3">
              <Show when={apps().length} fallback={<p class="text-sm text-muted-foreground">No apps here.</p>}>
                <For each={apps()}>{(a: any) => <AppRow a={a} act={act} defaultLimit={d().default_limit} />}</For>
              </Show>
            </CardContent></Card>
          <Card><CardHeader title="Platform usage, 30 days" subtitle="Every app's requests together." /><CardContent><UsageView u={d().usage} log={false} /></CardContent></Card>
          <Card><CardHeader title="The open API, 30 days" subtitle="Requests with no key: open place data." /><CardContent><UsageView u={d().open} log={false} /></CardContent></Card>
        </div>)}
    </Show>
  );
}

function AppRow(props: { a: any; defaultLimit: number; act: (id: string, b: Record<string, unknown>, ok: string) => Promise<boolean> }) {
  const a = () => props.a;
  const [note, setNote] = createSignal(""), [limit, setLimit] = createSignal(String(props.a.rate_limit ?? ""));
  const go = (action: string, ok: string) => props.act(a().id, { action, note: note() }, ok).then((done) => done && setNote(""));
  return (
    <details class="rounded-2xl border p-4" open={a().state === "review"} data-testid="admin-app">
      <summary class="flex cursor-pointer flex-wrap items-center gap-3 text-sm">
        <AppLogo app={a()} />
        <b>{a().name}</b><Show when={a().verified}><BadgeCheck class="h-4 w-4 text-primary" aria-label="Verified" /></Show>
        <Badge variant={a().state === "review" ? "warn" : a().state === "approved" ? "ok" : ["rejected", "suspended"].includes(a().state) ? "bad" : "outline"}>{LABEL[a().state] ?? a().state}</Badge>
        <span class="text-xs text-muted-foreground">by {a().owner} · {a().members} members · {a().requests_30d.toLocaleString()} requests in 30 days</span>
      </summary>
      <div class="mt-3 space-y-3 text-sm">
        <p>{a().description ?? <span class="text-muted-foreground">No description.</span>}</p>
        <p class="text-xs text-muted-foreground">{a().website ?? "No website"} · redirects: {(a().redirect_uris ?? []).join(", ") || "none"} · {a().keys} keys · {a().webhooks} webhooks
          · made {date(a().created_at)}{a().requested_at ? ` · review asked ${date(a().requested_at)}` : ""}</p>
        <ul class="grid gap-1 rounded-xl bg-muted/50 p-3 text-xs sm:grid-cols-2" aria-label="Review checklist" data-testid="admin-checklist">
          <For each={[["Category", a().category], ["Logo", a().logo_url], ["Website", a().website], ["Privacy policy", a().privacy_url], ["Terms of service", a().terms_url],
            ["Guidelines accepted", a().guidelines_version ? `version ${a().guidelines_version}${a().guidelines_accepted_at ? `, ${date(a().guidelines_accepted_at)}` : ""}` : null]] as [string, string | null][]}>{([l, v]) => (
            <li class="flex items-center gap-1.5"><span class={v ? "text-ok-fg" : "text-bad"} aria-hidden="true">{v ? "✓" : "✗"}</span><span class="font-medium">{l}:</span>
              <Show when={v} fallback={<span class="text-bad">missing</span>}>{(val) => /^https:\/\//.test(val()) ? <a href={val()} target="_blank" rel="noopener" class="truncate text-primary hover:underline">{val().replace(/^https:\/\//, "")}</a> : <span>{val()}</span>}</Show></li>)}</For>
        </ul>
        <Show when={a().review_note}><p class="text-xs"><b>Last note:</b> {a().review_note}</p></Show>
        <div><label for={`n-${a().id}`} class="mb-1 block text-xs font-medium">Note to the developer (needed to reject or suspend)</label>
          <Textarea id={`n-${a().id}`} rows={2} maxlength={600} value={note()} onInput={(e) => setNote(e.currentTarget.value)} /></div>
        <div class="flex flex-wrap gap-2">
          <Show when={a().state !== "approved" && a().state !== "suspended"}><Button size="sm" data-testid="admin-approve" disabled={!a().privacy_url || !a().terms_url || !a().guidelines_version} onClick={() => go("approve", `${a().name} is approved.`)}>Approve</Button></Show>
          <Show when={a().state === "review"}><Button size="sm" variant="outline" disabled={!note().trim()} onClick={() => go("reject", `${a().name} needs changes.`)}>Reject</Button></Show>
          <Show when={a().state !== "suspended"}><Button size="sm" variant="outline" disabled={!note().trim()} onClick={() => go("suspend", `${a().name} is suspended.`)}>Suspend</Button></Show>
          <Show when={a().state === "suspended"}><Button size="sm" variant="outline" onClick={() => go("restore", `${a().name} is back in development.`)}>Restore</Button></Show>
          <Button size="sm" variant="outline" onClick={() => props.act(a().id, { action: "verify", verified: !a().verified }, a().verified ? "No longer verified." : "Verified.")}>{a().verified ? "Unverify" : "Verify (allowlist)"}</Button>
          <Show when={a().state === "approved"}><Button size="sm" variant="outline" onClick={() => props.act(a().id, { action: "gallery" }, "Gallery listing changed.")}>{a().gallery ? "Unlist" : "List in gallery"}</Button></Show>
        </div>
        <form class="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); props.act(a().id, { action: "limit", limit: limit() }, "Limit saved."); }}>
          <div><label for={`l-${a().id}`} class="mb-1 block text-xs font-medium">Hourly limit (empty: the default, {props.defaultLimit})</label>
            <Input id={`l-${a().id}`} type="number" min="10" max="100000" value={limit()} onInput={(e) => setLimit(e.currentTarget.value)} class="w-40" /></div>
          <Button size="sm" variant="outline" type="submit">Save limit</Button>
        </form>
      </div>
    </details>
  );
}
