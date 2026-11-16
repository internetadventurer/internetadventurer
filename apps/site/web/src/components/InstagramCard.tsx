import { useQuery, useQueryClient } from "@tanstack/solid-query";
import { createSignal, onSettled, Show } from "solid-js";
import { Aperture, RefreshCw, Upload } from "@lucide/solid";
import { errText, get, post } from "~/lib/api";
import { isPostsFile, parsePosts, resized, zipEntries, zipRead } from "~/lib/instagram-zip";
import { Card, CardContent, CardHeader } from "~/components/ui/card";
import { Button } from "~/components/ui/button";

const BACK: Record<string, string> = { connected: "Instagram is connected. Your newest posts are in; the rest arrive over the next day.",
  cancelled: "Instagram sign-in was cancelled.", expired: "That Instagram sign-in took too long. Try again.",
  failed: "Instagram didn't accept the connection. Only Creator and Business accounts can connect; anyone can import their ZIP below." };

/** Account › Instagram: connect a Creator/Business account, or import any account's "Download your information" ZIP. */
export function InstagramCard() {
  const qc = useQueryClient();
  const q = useQuery(() => ({ queryKey: ["instagram"], queryFn: () => get("/api/v1/instagram") }));
  const [note, setNote] = createSignal(""), [busy, setBusy] = createSignal(""), [removeToo, setRemoveToo] = createSignal(false);
  onSettled(() => { const r = new URLSearchParams(location.search).get("instagram"); if (r && BACK[r]) setNote(BACK[r]); });
  const done = () => { qc.invalidateQueries({ queryKey: ["instagram"] }); qc.invalidateQueries({ queryKey: ["trip"] }); qc.invalidateQueries({ queryKey: ["photo-years"] }); };

  const sync = async () => {
    setBusy("Getting new posts…");
    try { const r = await post("/api/v1/instagram/sync"); setNote(r.error ? `Instagram said: ${r.error}` : `${r.added} new post${r.added !== 1 ? "s" : ""}.`); }
    catch (e) { setNote(errText(e)); }
    setBusy(""); done();
  };
  const disconnect = async (remove: boolean) => {
    await post("/api/v1/instagram/disconnect", { remove_posts: remove }).catch((e) => setNote(errText(e)));
    setNote(remove ? "Your imported Instagram posts and pictures are deleted." : "Disconnected. Imported posts stay until you delete them.");
    setRemoveToo(false);
    done();
  };

  /** Read the ZIP here, send post facts in batches, then each resized picture. Nothing else leaves the device. */
  const importZip = async (file: File) => {
    setNote("");
    try {
      setBusy("Reading the ZIP…");
      const entries = await zipEntries(file);
      const byName = new Map(entries.map((e) => [e.name, e]));
      const files = await Promise.all(entries.filter((e) => isPostsFile(e.name)).map(async (e) => JSON.parse(await (await zipRead(file, e)).text())));
      const posts = parsePosts(files);
      if (!posts.length) { setBusy(""); setNote("No posts found. In Instagram, choose Download your information › JSON format, with posts included."); return; }
      const todo: { id: string; key: string }[] = [];
      for (let i = 0; i < posts.length; i += 100) {
        setBusy(`Saving posts ${Math.min(i + 100, posts.length)} of ${posts.length}…`);
        const r = await post("/api/v1/instagram/import", { posts: posts.slice(i, i + 100) });
        todo.push(...r.posts.filter((p: any) => p.need_image));
      }
      let pics = 0;
      for (const [n, p] of todo.entries()) {
        setBusy(`Uploading pictures ${n + 1} of ${todo.length}…`);
        const e = byName.get(p.key) ?? entries.find((x) => x.name.endsWith(`/${p.key}`));
        if (!e || /\.(mp4|mov|m4v|webm)$/i.test(e.name)) continue;
        const img = await resized(await zipRead(file, e)).catch(() => null);
        if (!img) continue;
        const r = await fetch(`/api/v1/instagram/posts/${p.id}/image?w=${img.width}&h=${img.height}`, { method: "PUT", body: img.blob,
          headers: { "Content-Type": "image/jpeg" }, credentials: "same-origin" });
        if (r.ok) pics++;
      }
      setNote(`Imported ${posts.length.toLocaleString()} posts${todo.length ? ` and ${pics.toLocaleString()} pictures` : ""}. They now appear in your trip journals and photo gallery.`);
    } catch (e) { setNote(errText(e) || "Couldn't read that ZIP."); }
    setBusy(""); done();
  };

  return (
    <Card id="instagram" data-testid="instagram"><CardHeader title={<><Aperture class="mr-1.5 inline h-4 w-4" />Instagram</>}
      subtitle="Your own posts beside your trips: on each journal day and in your photo gallery. Only you see them." />
      <CardContent class="space-y-3 text-sm">
        <Show when={q.data} fallback={<p class="text-muted-foreground">Loading…</p>}>
          <p data-testid="instagram-count" class="text-muted-foreground">{q.data.posts ? `${q.data.posts.toLocaleString()} posts imported${q.data.first ? `, ${new Date(q.data.first * 1000).getFullYear()} to ${new Date(q.data.last * 1000).getFullYear()}` : ""}.` : "No posts imported yet."}</p>
          <Show when={q.data.connected} fallback={
            <Show when={q.data.configured} fallback={<p class="text-xs text-muted-foreground">Connecting an account isn't set up on this site yet; the ZIP import works for everyone.</p>}>
              <div><a href="/api/v1/instagram/connect" class="inline-flex items-center gap-1.5 rounded-full bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground">Connect Instagram</a>
                <p class="mt-1 text-xs text-muted-foreground">For Creator and Business accounts (Instagram no longer lets apps read personal accounts). New posts arrive daily.</p></div>
            </Show>}>
            <div class="flex flex-wrap items-center gap-2">
              <span>Connected as <b>@{q.data.connected.username}</b></span>
              <Show when={q.data.connected.synced}><span class="text-xs text-muted-foreground">· checked {new Date(q.data.connected.synced * 1000).toLocaleString()}</span></Show>
              <Button size="sm" variant="outline" disabled={!!busy()} onClick={sync}><RefreshCw class="h-4 w-4" />Get new posts</Button>
            </div>
            <Show when={q.data.connected.error}><p class="text-xs text-bad">Instagram: {q.data.connected.error}</p></Show>
          </Show>
          <div class="rounded-xl bg-muted/50 p-3">
            <label class="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium ring-1 ring-border hover:bg-muted">
              <Upload class="h-4 w-4" />Import a ZIP
              <input type="file" accept=".zip,application/zip" class="sr-only" data-testid="instagram-zip" disabled={!!busy()}
                onChange={(e) => { const f = e.currentTarget.files?.[0]; e.currentTarget.value = ""; if (f) void importZip(f); }} />
            </label>
            <p class="mt-1.5 text-xs text-muted-foreground">Any account: in Instagram, Accounts Center › Your information and permissions › Download your information,
              choose <b>JSON</b> and include posts. The ZIP is read here in your browser; only each post's time, caption and location, and a resized copy of its picture, are uploaded.
              Importing again skips what's already here.{q.data.storage ? "" : " (Picture storage isn't set up on this site, so posts are imported without pictures.)"}</p>
          </div>
          <Show when={q.data.connected} fallback={<Show when={q.data.posts}>
            <Button size="sm" variant="ghost" disabled={!!busy()} onClick={() => void disconnect(true)}>Delete imported posts</Button></Show>}>
            <div class="flex flex-wrap items-center gap-3 text-xs">
              <label class="inline-flex items-center gap-1.5"><input type="checkbox" checked={removeToo()} onChange={(e) => setRemoveToo(e.currentTarget.checked)} />Also delete imported posts and pictures</label>
              <Button size="sm" variant="ghost" disabled={!!busy()} onClick={() => void disconnect(removeToo())}>Disconnect</Button>
            </div>
          </Show>
        </Show>
        <Show when={busy() || note()}><p role="status" data-testid="instagram-status" class="text-muted-foreground">{busy() || note()}</p></Show>
      </CardContent></Card>
  );
}
