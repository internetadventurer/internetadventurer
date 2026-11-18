/**
 * Account › Strava: link your Strava account and your activities with GPS come in as points (one import per account,
 * in numbered batches); sync for new ones, unlink to remove them all. Hidden when the site has no Strava app.
 */
import { useQuery, useQueryClient } from "@tanstack/solid-query";
import { createSignal, For, onSettled, Show } from "solid-js";
import { Activity } from "@lucide/solid";
import { del, errText, get, post } from "~/lib/api";
import { date, n } from "~/lib/utils";
import { Card, CardContent, CardHeader } from "~/components/ui/card";
import { Button } from "~/components/ui/button";

export function StravaCard() {
  const qc = useQueryClient();
  const q = useQuery(() => ({ queryKey: ["strava"], queryFn: () => get("/api/v1/strava") }));
  const [busy, setBusy] = createSignal(false), [msg, setMsg] = createSignal(""), [sure, setSure] = createSignal("");
  const refresh = () => qc.invalidateQueries({ queryKey: ["strava"] });
  const link = async () => {
    setBusy(true); setMsg("");
    try { const r = await post("/api/v1/strava/link", {}); location.href = r.url; }
    catch (e) { setMsg(errText(e)); setBusy(false); }
  };
  const sync = async () => {
    setBusy(true); setMsg("Reading your activities…");
    try {
      const r = await post("/api/v1/strava/sync", {});
      setMsg(r.error ? r.error : `Read ${n(r.activities)} ${r.activities === 1 ? "activity" : "activities"} (${n(r.points)} points).${r.more ? " More follow at the next sync." : ""}`);
    } catch (e) { setMsg(errText(e)); }
    finally { setBusy(false); refresh(); qc.invalidateQueries({ queryKey: ["imports"] }); }
  };
  const unlink = async (id: string) => {
    if (sure() !== id) { setSure(id); return; }
    try { await del(`/api/v1/strava/${encodeURIComponent(id)}`); setMsg("Unlinked. Its points are hidden now and removed tonight."); }
    catch (e) { setMsg(errText(e)); }
    setSure(""); refresh(); qc.invalidateQueries({ queryKey: ["imports"] });
  };
  // back from Strava's consent screen: read the activities right away
  onSettled(() => { if (location.search.includes("connected=strava")) void sync(); });
  return (
    <Show when={q.data?.configured}>
      <Card data-testid="strava"><CardHeader title={<><Activity class="mr-1.5 inline h-4 w-4" />Strava</>}
        subtitle="Link Strava and your runs, rides and walks with GPS join your private location history. Unlinking removes them." />
        <CardContent class="space-y-3 text-sm">
          <For each={q.data.accounts}>{(a: any) => (
            <div class="flex flex-wrap items-center gap-3 rounded-xl border p-3" data-testid="strava-account">
              <div class="min-w-0 flex-1"><div class="font-semibold">{a.name}</div>
                <div class="text-xs text-muted-foreground">{n(a.activities)} activities · {n(a.added)} points{a.first_t ? ` · ${date(a.first_t)} to ${date(a.last_t)}` : ""}
                  {a.synced_at ? ` · synced ${date(a.synced_at)}` : " · not synced yet"}</div>
                <Show when={a.error}><div class="text-xs text-bad">{a.error}</div></Show></div>
              <Button size="sm" variant="outline" disabled={busy()} onClick={sync}>Sync</Button>
              <button type="button" class={`text-xs hover:underline ${sure() === a.account_id ? "font-semibold text-bad" : "text-muted-foreground"}`} onBlur={() => setSure("")}
                onClick={() => unlink(a.account_id)}>{sure() === a.account_id ? "Unlink and remove its points?" : "Unlink"}</button>
            </div>)}</For>
          <Show when={!q.data.accounts.length}><Button disabled={busy()} onClick={link}>{busy() ? "Opening Strava…" : "Link Strava"}</Button></Show>
          <Show when={msg()}><p role="status" class="rounded-xl bg-muted px-3 py-2">{msg()}</p></Show>
        </CardContent></Card>
    </Show>
  );
}
