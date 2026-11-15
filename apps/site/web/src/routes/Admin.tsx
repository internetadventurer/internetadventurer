import { useMutation, useQuery, useQueryClient } from "@tanstack/solid-query";
import { createSignal, For, Show } from "solid-js";
import { Check, ChevronDown, Mail, MailWarning, Search, ShieldCheck, X } from "@lucide/solid";
import { ListPublisher, member, SyncProgress } from "~/components/SyncPanel";
import { Drill, Fleet } from "~/components/Ops";
import { get, post } from "~/lib/api";
import { useSession } from "~/lib/session";
import { Card, CardContent, CardHeader } from "~/components/ui/card";
import { Button } from "~/components/ui/button";
import { Badge } from "~/components/ui/badge";
import { PageHeader } from "~/components/Stat";
import { date } from "~/lib/utils";

type Filter = "pending" | "approved" | "rejected" | "all";

/** Administrator (first account): approve or deny beta access; each decision emails the person. */
export default function Admin() {
  const ses = useSession();
  return (
    <Show when={ses.data?.user?.is_owner} fallback={<Card class="p-6">Only the administrator can see this page.</Card>}>
      <AdminPanel />
    </Show>
  );
}

function AdminPanel() {
  const qc = useQueryClient();
  const q = useQuery(() => ({ queryKey: ["admin-users"], queryFn: () => get("/api/v1/admin/users"), refetchInterval: 60_000 }));
  const [filter, setFilter] = createSignal<Filter>("pending");
  const [term, setTerm] = createSignal("");
  const [denying, setDenying] = createSignal<string | null>(null);
  const [reason, setReason] = createSignal("");
  const [note, setNote] = createSignal<{ ok: boolean; text: string } | null>(null);
  const [open, setOpen] = createSignal<string | null>(null);
  const decide = useMutation(() => ({
    mutationFn: (a: { id: string; status: string; reason?: string }) => post(`/api/v1/admin/users/${a.id}/status`, { status: a.status, reason: a.reason }),
    onSuccess: (r: any) => {
      const who = r.user.name || `@${r.user.handle}`;
      setNote({ ok: r.email.sent, text: r.email.sent ? `${who} ${r.user.status === "approved" ? "approved" : "denied"} · email sent`
        : `${who} ${r.user.status === "approved" ? "approved" : "denied"} · email not sent (${r.email.skipped ?? r.email.error})` });
      setDenying(null); setReason("");
    },
    onError: (e: Error) => setNote({ ok: false, text: e.message.replace(/^\d+ /, "") }),
    onSettled: () => qc.invalidateQueries({ queryKey: ["admin-users"] }),
  }));
  const all = () => q.data?.users ?? [];
  const count = (s: Filter) => (s === "all" ? all().length : all().filter((u: any) => u.status === s).length);
  const users = () => all().filter((u: any) => (filter() === "all" || u.status === filter()) &&
    (!term() || `${u.name} ${u.handle} ${u.email ?? ""} ${u.home_city ?? ""}`.toLowerCase().includes(term().toLowerCase())));
  return (
    <>
      <PageHeader title="Admin" subtitle="Beta access for new explorers. Each approval or denial is emailed to the person." />
      <Show when={q.data && !q.data.mail.configured}>
        <Card class="mb-4 border-warn/40 p-4 text-sm"><MailWarning class="mr-1.5 inline h-4 w-4 text-warn" />
          Email isn't configured, so decisions are saved but not emailed. Set <code>RESEND_API_KEY</code> in Vercel and verify the sending domain in Resend.</Card>
      </Show>
      <Card class="mb-6"><CardHeader title="Operations" subtitle="Every member's sync: queue, Foursquare rate limits, calls and real-time pushes. Click a member to drill down." />
        <CardContent><Fleet /></CardContent></Card>
      <Show when={note()}>{(n) => (
        <div role="status" class={`mb-4 rounded-xl px-4 py-2.5 text-sm ${n().ok ? "bg-ok/10 text-ok" : "bg-warn/10 text-warn"}`}>{n().text}</div>
      )}</Show>
      <Card>
        <CardHeader title={<><ShieldCheck class="mr-1.5 inline h-4 w-4" />Explorers</>}
          subtitle={<Show when={q.data}><Mail class="mr-1 inline h-3.5 w-3.5" />Emails from {q.data.mail.from}</Show>} />
        <CardContent>
          <div class="mb-4 flex flex-wrap items-center gap-2">
            <For each={["pending", "approved", "rejected", "all"] as Filter[]}>{(f) => (
              <button onClick={() => setFilter(f)} aria-pressed={filter() === f ? "true" : "false"}
                class={`rounded-full px-3 py-1 text-sm capitalize ring-1 ring-border ${filter() === f ? "bg-primary text-primary-foreground ring-primary" : "hover:bg-muted"}`}>
                {f === "rejected" ? "denied" : f} <span class="opacity-70">{count(f)}</span></button>
            )}</For>
            <label class="relative ml-auto"><Search class="pointer-events-none absolute left-2.5 top-2 h-4 w-4 text-muted-foreground" />
              <input type="search" placeholder="Search name, handle, email" value={term()} onInput={(e) => setTerm(e.currentTarget.value)}
                class="w-64 rounded-full border bg-background py-1.5 pl-8 pr-3 text-sm" /></label>
          </div>
          <div class="divide-y text-sm">
            <For each={users()} fallback={<p class="py-6 text-center text-muted-foreground">{filter() === "pending" ? "No one is waiting for access." : "Nobody here."}</p>}>{(x: any) => (
              <div class="py-3" data-testid={`admin-user-${x.handle}`}>
                <div class="flex flex-wrap items-center gap-3">
                  <Show when={x.photo} fallback={<div class="h-9 w-9 rounded-full bg-muted" />}><img src={x.photo} alt="" class="h-9 w-9 rounded-full" referrerpolicy="no-referrer" /></Show>
                  <div class="min-w-0 flex-1">
                    <div class="truncate font-medium">{x.name} <span class="text-muted-foreground">@{x.handle}</span></div>
                    <div class="text-xs text-muted-foreground">{[x.email ?? "no email on file", x.home_city, `joined ${date(x.created_at)}`, x.sync_state].filter(Boolean).join(" · ")}</div>
                    <Show when={x.status === "rejected" && x.status_reason}><div class="mt-0.5 text-xs text-bad">Denied: {x.status_reason}</div></Show>
                  </div>
                  <Badge variant={x.is_owner ? "ok" : x.status === "approved" ? "ok" : x.status === "pending" ? "warn" : "bad"}>
                    {x.is_owner ? "administrator" : x.status === "rejected" ? "denied" : x.status}</Badge>
                  <Show when={x.status === "approved"}>
                    <Button size="sm" variant="ghost" aria-expanded={open() === x.id ? "true" : "false"} onClick={() => setOpen(open() === x.id ? null : x.id)}>
                      Manage<ChevronDown class={`h-4 w-4 transition ${open() === x.id ? "rotate-180" : ""}`} /></Button>
                  </Show>
                  <Show when={!x.is_owner}>
                    <Show when={x.status !== "approved"}>
                      <Button size="sm" disabled={decide.isPending} onClick={() => decide.mutate({ id: x.id, status: "approved" })}><Check class="h-4 w-4" />Approve</Button></Show>
                    <Show when={x.status !== "rejected" && denying() !== x.id}>
                      <Button size="sm" variant="outline" onClick={() => { setDenying(x.id); setReason(""); }}><X class="h-4 w-4" />{x.status === "approved" ? "Revoke" : "Deny"}</Button></Show>
                  </Show>
                </div>
                <Show when={open() === x.id && x.status !== "approved"}>
                  <p class="mt-3 rounded-xl border bg-muted/30 p-4 text-sm text-muted-foreground lg:ml-12">Nothing is synced or stored for this
                    account until it's approved, so declining or deleting it leaves nothing behind.</p>
                </Show>
                <Show when={open() === x.id && x.status === "approved"}>
                  <div class="mt-3 grid gap-4 rounded-xl border bg-muted/30 p-4 lg:grid-cols-2 lg:pl-12">
                    <div><div class="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Sync</div>
                      <SyncProgress target={member(x.id)} /></div>
                    <div><div class="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Best-of lists</div>
                      <ListPublisher target={member(x.id)} writes={!!x.allow_writes} /></div>
                    <div class="lg:col-span-2"><div class="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Operations</div>
                      <Drill uid={x.id} /></div>
                  </div>
                </Show>
                <Show when={denying() === x.id}>
                  <form class="mt-3 flex flex-wrap gap-2 pl-12" onSubmit={(e) => { e.preventDefault(); decide.mutate({ id: x.id, status: "rejected", reason: reason() }); }}>
                    <input required autofocus maxlength={500} placeholder="Reason (included in the email)" value={reason()} onInput={(e) => setReason(e.currentTarget.value)}
                      aria-label="Reason for denying" class="min-w-64 flex-1 rounded-lg border bg-background px-3 py-1.5" />
                    <Button size="sm" type="submit" class="bg-bad text-white" disabled={!reason().trim() || decide.isPending}>Deny & email</Button>
                    <Button size="sm" variant="outline" type="button" onClick={() => setDenying(null)}>Cancel</Button>
                  </form>
                </Show>
              </div>
            )}</For>
          </div>
        </CardContent>
      </Card>
    </>
  );
}
