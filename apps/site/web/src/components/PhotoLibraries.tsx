/** Account › Photo libraries: link Immich or PhotoPrism with an API key. Originals stay in your library; we read each
 * item's time and place into your history and keep small thumbnails. */
import { useQuery, useQueryClient } from "@tanstack/solid-query";
import { createSignal, For, Show } from "solid-js";
import { Images } from "@lucide/solid";
import { del, errText, get, post } from "~/lib/api";
import { date, n } from "~/lib/utils";
import { Card, CardContent, CardHeader } from "~/components/ui/card";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";

const LABEL: Record<string, string> = { immich: "Immich", photoprism: "PhotoPrism" };
const HOW: Record<string, string> = { immich: "Immich › Account settings › API keys", photoprism: "PhotoPrism › Settings › Account › Apps and devices" };

export function PhotoLibrariesCard() {
  const qc = useQueryClient();
  const q = useQuery(() => ({ queryKey: ["photo-libraries"], queryFn: () => get("/api/v1/photo-libraries") }));
  const [kind, setKind] = createSignal("immich"), [url, setUrl] = createSignal(""), [key, setKey] = createSignal("");
  const [msg, setMsg] = createSignal(""), [busy, setBusy] = createSignal("");
  const refresh = () => qc.invalidateQueries({ queryKey: ["photo-libraries"] });
  const run = async (label: string, fn: () => Promise<any>, ok: (r: any) => string) => {
    setBusy(label); setMsg("");
    try { setMsg(ok(await fn())); } catch (e) { setMsg(errText(e)); } finally { setBusy(""); refresh(); }
  };
  return (
    <Card data-testid="photo-libraries"><CardHeader title="Photo libraries" subtitle="Link Immich or PhotoPrism. Originals stay in your library; we read when and where each photo was taken into your history, and keep small thumbnails for your timeline." />
      <CardContent class="space-y-3 text-sm">
        <form class="grid gap-2 md:grid-cols-[auto_1fr_1fr_auto]" onSubmit={(e) => { e.preventDefault();
          run("link", () => post("/api/v1/photo-libraries", { kind: kind(), url: url(), key: key() }), (r) => { setUrl(""); setKey(""); return `Linked ${LABEL[r.kind]} at ${r.host}. Sync it to read your photos.`; }); }}>
          <select aria-label="Library" class="rounded-full border bg-card px-3 py-1.5" value={kind()} onChange={(e) => setKind(e.currentTarget.value)}>
            <option value="immich">Immich</option><option value="photoprism">PhotoPrism</option></select>
          <Input aria-label="Library address" placeholder="https://photos.example.com" value={url()} onInput={(e) => setUrl(e.currentTarget.value)} />
          <Input aria-label="API key" type="password" autocomplete="off" placeholder="API key" value={key()} onInput={(e) => setKey(e.currentTarget.value)} />
          <Button type="submit" disabled={!!busy() || !url().trim() || !key().trim()}><Images class="h-4 w-4" />Link</Button>
        </form>
        <p class="text-xs text-muted-foreground">Make a key in {HOW[kind()]}. It's stored encrypted and never shown again.</p>
        <Show when={q.data?.sources?.length}>
          <ul class="divide-y"><For each={q.data.sources}>{(s: any) => { const [sure, setSure] = createSignal(false);
            return <li class="flex flex-wrap items-center gap-2 py-2">
              <b>{LABEL[s.kind]}</b><span class="text-muted-foreground">{s.host} · {n(s.items)} items{s.synced_at ? ` · synced ${date(s.synced_at)}` : ""}</span>
              <Show when={s.state === "error"}><span class="text-xs text-bad">{s.error}</span></Show>
              <span class="ml-auto flex gap-2">
                <Button size="sm" variant="outline" disabled={!!busy()} onClick={() => run("sync", () => post(`/api/v1/photo-libraries/${s.id}/sync`), (r) =>
                  `Read ${n(r.added)} items${r.thumbnails ? `, ${n(r.thumbnails)} thumbnails` : ""}.${r.done ? "" : " More to go: sync again."}`)}>Sync</Button>
                <Button size="sm" variant={sure() ? "destructive" : "ghost"} onBlur={() => setSure(false)}
                  onClick={() => (sure() ? run("unlink", () => del(`/api/v1/photo-libraries/${s.id}`), () => "Unlinked. Its photos, thumbnails and points are removed here; your library is untouched.") : setSure(true))}>
                  {sure() ? "Unlink and remove?" : "Unlink"}</Button>
              </span></li>; }}</For></ul>
        </Show>
        <Show when={busy()}><p class="text-xs">{busy() === "sync" ? "Reading your library…" : "Working…"}</p></Show>
        <Show when={msg()}><p role="status" class="rounded-xl bg-muted px-3 py-2">{msg()}</p></Show>
      </CardContent></Card>
  );
}
