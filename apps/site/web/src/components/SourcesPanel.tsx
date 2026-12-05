/**
 * Admin › Sources: every source the place reference uses or points to, its level (link, live, store) with the reason
 * for each change, purge, the refresh, and members' suggestions waiting for review. Internal only.
 */
import { useQuery, useQueryClient } from "@tanstack/solid-query";
import { createSignal, For, Show } from "solid-js";
import { Link } from "@tanstack/solid-router";
import { get } from "~/lib/api";
import { Card, CardContent, CardHeader } from "~/components/ui/card";
import { Button } from "~/components/ui/button";

const when = (s: number | null) => (s ? new Date(s * 1000).toLocaleString() : "never");
async function send(path: string, body: unknown) {
  const r = await fetch(path, { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.detail ?? j.message ?? `HTTP ${r.status}`);
  return j;
}

export function SourcesPanel() {
  const qc = useQueryClient();
  const q = useQuery(() => ({ queryKey: ["admin-sources"], queryFn: () => get("/api/v1/admin/sources") }));
  const pending = useQuery(() => ({ queryKey: ["admin-pending-claims"], queryFn: () => get("/api/v1/admin/claims/pending") }));
  const maps = useQuery(() => ({ queryKey: ["admin-mappings"], queryFn: () => get("/api/v1/admin/mappings") }));
  const world = useQuery(() => ({ queryKey: ["admin-world"], queryFn: () => get("/api/v1/admin/world/status") }));
  const [edit, setEdit] = createSignal<Record<string, string>>({});
  const mkey = (m: any) => `${m.domain}|${m.source_id}|${m.raw}`;
  const saveMap = (m: any) => {
    const text = (edit()[mkey(m)] ?? "").trim();
    let canonical: unknown = text;
    if (text.startsWith("[")) { try { canonical = JSON.parse(text); } catch { setNote("Lists are JSON, like [\"Europe\", \"Asia\"]."); return; } }
    act(() => send("/api/v1/admin/mappings", { domain: m.domain, source_id: m.source_id, raw: m.raw, canonical: text ? canonical : null }), `Mapped ${m.raw}.`)
      .then(() => qc.invalidateQueries({ queryKey: ["admin-mappings"] }));
  };
  const [reason, setReason] = createSignal<Record<string, string>>({}), [note, setNote] = createSignal(""), [busy, setBusy] = createSignal(false);
  const act = async <R,>(fn: () => Promise<R>, ok: string | ((r: R) => string)): Promise<void> => {
    setBusy(true); setNote("");
    try { const r = await fn(); setNote(typeof ok === "function" ? ok(r) : ok); qc.invalidateQueries({ queryKey: ["admin-sources"] }); qc.invalidateQueries({ queryKey: ["admin-pending-claims"] }); }
    catch (e: any) { setNote(e.message); } finally { setBusy(false); }
  };
  const level = (id: string, lv: string) => act(() => send(`/api/v1/admin/sources/${id}/level`, { level: lv, reason: reason()[id] ?? "" }), `Saved: ${id} is now ${lv}.`);
  const purge = (id: string) => { const c = prompt(`Type PURGE to delete everything stored from ${id}. This can't be undone.`); if (c) act(() => send(`/api/v1/admin/sources/${id}/purge`, { confirm: c, reason: reason()[id] || "purged" }), `Purged ${id}.`); };
  return (
    <div class="space-y-6" data-testid="admin-sources">
      <Card><CardHeader title="Sources" subtitle="Link: a reference card only. Live: shown at view time, never stored. Store: kept and refreshed. Lowering a level hides stored values; purge deletes them." />
        <CardContent class="space-y-3 text-sm">
          <div class="flex flex-wrap items-center gap-2">
            <Button size="sm" disabled={busy()} onClick={() => act(async () => {
              // the world's places first (failed steps retried now), then a slice of the rest; each is one request under a minute
              const w = (await send("/api/v1/admin/world/refresh", {})) as { ran: string[] };
              await send("/api/v1/admin/reference/refresh", {});
              qc.invalidateQueries({ queryKey: ["admin-world"] });
              return w.ran;
            }, (ran) => ran.length ? `Refreshed. The world's places: ${ran.join(" · ")}` : "Refreshed a slice of the reference.")}>Refresh the reference now</Button>
            <Link to="/places/world" class="text-sky-ink hover:underline">Open the world index →</Link>
          </div>
          <Show when={world.data}>{(w) => (
            <p class="text-muted" data-testid="world-status">The world's places: parks loaded for {w().parks_done} countries
              {w().parks_waiting ? `, ${w().parks_waiting} waiting` : ""}.
              <For each={Object.entries(w().errors ?? {})}>{([k, e]) => <> {k} failed: {String(e)}.</>}</For></p>)}
          </Show>
          <Show when={note()}><p role="status" class="rounded-xl bg-surface px-3 py-2">{note()}</p></Show>
          <div class="overflow-x-auto"><table class="w-full min-w-[760px] text-left text-xs">
            <thead><tr class="border-b"><th class="py-2 pr-3">Source</th><th class="pr-3">Licence</th><th class="pr-3">Facts</th><th class="pr-3">Level</th><th class="pr-3">Reason for a change</th><th /></tr></thead>
            <tbody><For each={q.data?.sources ?? []}>{(s: any) => (
              <tr class="border-b align-top" data-testid={`source-${s.id}`}>
                <td class="py-2 pr-3"><a href={s.url} target="_blank" rel="noopener" class="font-semibold hover:underline">{s.name}</a>
                  <div class="text-muted">{s.kind}{s.frozen ? " · frozen" : ""}{s.verified === false ? " · link pattern unverified" : ""}</div></td>
                <td class="py-2 pr-3">{s.license}</td>
                <td class="py-2 pr-3 tabular-nums">{s.claims}<div class="text-muted">{s.last ? when(s.last) : ""}</div></td>
                <td class="py-2 pr-3"><div class="flex flex-wrap gap-1"><For each={s.levels}>{(lv: string) => (
                  <button type="button" disabled={busy() || s.levels.length === 1} onClick={() => level(s.id, lv)}
                    class={`rounded-full px-2.5 py-1 ring-1 ${s.level === lv ? "bg-action text-on-action ring-action" : "ring-line hover:bg-surface"}`}>{lv}</button>)}</For></div></td>
                <td class="py-2 pr-3"><Show when={s.levels.length > 1 || s.kind !== "open"}>
                  <input aria-label={`Reason for ${s.name}`} class="field field-sm w-56" placeholder="e.g. written exemption, 2026-11-20" value={reason()[s.id] ?? ""} onInput={(e) => setReason({ ...reason(), [s.id]: e.currentTarget.value })} /></Show></td>
                <td class="py-2"><Show when={s.kind !== "open" && s.claims > 0}><Button size="sm" variant="outline" disabled={busy() || s.level !== "link"} onClick={() => purge(s.id)}>Purge</Button></Show></td>
              </tr>)}</For></tbody>
          </table></div>
          <details><summary class="cursor-pointer font-medium">Change log</summary>
            <ul class="mt-2 space-y-1 text-xs"><For each={q.data?.log ?? []}>{(l: any) => <li>{when(l.at)} · <b>{l.source_id}</b> {l.action}{l.level ? ` → ${l.level}` : ""} by {l.by ?? "?"}: {l.reason}</li>}</For></ul></details>
        </CardContent></Card>
      <Card data-testid="admin-mappings"><CardHeader title="Mappings" subtitle="How each source's raw values become ours, so the data stays consistent. Values no mapping covers yet are listed first; set them here and they apply at the next refresh." />
        <CardContent class="space-y-2 text-sm">
          <Show when={maps.data}>{(m) => (<>
            <p class="text-xs text-muted"><For each={Object.entries(m().domains)}>{([d, v]: [string, any], i) => <>{i() ? " · " : ""}<b>{d}</b>: {v.what}</>}</For></p>
            <div class="max-h-[28rem] overflow-auto"><table class="w-full min-w-[680px] text-left text-xs">
              <thead class="sticky top-0 bg-paper"><tr class="border-b"><th class="py-2 pr-3">Domain</th><th class="pr-3">Source</th><th class="pr-3">Raw value</th><th class="pr-3">Ours</th><th>Set</th></tr></thead>
              <tbody><For each={m().mappings}>{(r: any) => (
                <tr class={`border-b ${r.canonical == null ? "bg-warning/5" : ""}`} data-testid={`map-${r.domain}-${r.raw}`}>
                  <td class="py-1.5 pr-3">{r.domain}</td><td class="pr-3">{r.source_id}</td>
                  <td class="pr-3">{r.raw}{r.seen ? <span class="text-muted"> (seen {r.seen}×)</span> : ""}</td>
                  <td class="pr-3">{r.canonical == null ? <b class="text-warning">needs mapping</b> : JSON.stringify(r.canonical)}<span class="text-muted">{r.origin === "admin" ? ` · by ${r.updated_by}` : ""}</span></td>
                  <td class="flex gap-1 py-1"><input aria-label={`Map ${r.raw}`} class="field field-sm w-40" placeholder={r.domain === "continent" ? '["Europe"]' : "canonical value"}
                    value={edit()[mkey(r)] ?? ""} onInput={(e) => setEdit({ ...edit(), [mkey(r)]: e.currentTarget.value })} />
                    <Button size="sm" variant="outline" disabled={busy()} onClick={() => saveMap(r)}>Save</Button></td>
                </tr>)}</For></tbody></table></div>
          </>)}</Show>
        </CardContent></Card>
      <Card><CardHeader title="Suggestions to review" subtitle="Members' facts. Approved ones show on the place page, credited to the community, as open data (CC0)." />
        <CardContent class="space-y-2 text-sm">
          <Show when={(pending.data?.claims ?? []).length} fallback={<p class="text-muted">Nothing waiting.</p>}>
            <For each={pending.data.claims}>{(c: any) => (
              <div class="flex flex-wrap items-center gap-3 rounded-xl border p-3">
                <div class="min-w-0 flex-1"><div><Link to="/place/$slug" params={{ slug: c.slug }} class="font-semibold hover:underline">{c.place}</Link> · {c.property.replace(/_/g, " ")}</div>
                  <div>{String(c.value)}</div>
                  <div class="text-xs text-muted">by {c.member ?? "a member"} · {when(c.retrieved_at)}{c.qualifiers?.reference_url ? <> · <a href={c.qualifiers.reference_url} target="_blank" rel="noopener" class="text-sky-ink hover:underline">source</a></> : ""}</div></div>
                <Button size="sm" disabled={busy()} onClick={() => act(() => send(`/api/v1/admin/claims/${c.id}/review`, { approve: true }), "Approved.")}>Approve</Button>
                <Button size="sm" variant="outline" disabled={busy()} onClick={() => act(() => send(`/api/v1/admin/claims/${c.id}/review`, { approve: false }), "Declined.")}>Decline</Button>
              </div>)}</For>
          </Show>
        </CardContent></Card>
    </div>
  );
}
