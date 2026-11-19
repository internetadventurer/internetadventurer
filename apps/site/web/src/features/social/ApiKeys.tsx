/**
 * Privacy center › Apps that can read: API keys for the external API (server: features/extapi.ts). A key lets one of
 * your other apps read your places; you choose what it reads and how precisely, see it once, and can revoke it here.
 */
import { useQuery, useQueryClient } from "@tanstack/solid-query";
import { createSignal, For, Show } from "solid-js";
import { del, errText, get, post } from "~/lib/api";
import { date } from "~/lib/utils";
import { Card, CardContent, CardHeader } from "~/components/ui/card";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Sure } from "./people";

const SCOPE: Record<string, string> = { places: "Places you've been", visits: "How often and when (dates only)", lists: "Your lists and saved places" };

export function ApiKeys() {
  const qc = useQueryClient();
  const q = useQuery(() => ({ queryKey: ["api-keys"], queryFn: () => get<{ keys: any[]; scopes: string[] }>("/api/v1/api-keys") }));
  const [name, setName] = createSignal(""), [scopes, setScopes] = createSignal<string[]>(["places"]), [precision, setPrecision] = createSignal("exact");
  const [made, setMade] = createSignal(""), [msg, setMsg] = createSignal(""), [err, setErr] = createSignal(""), [busy, setBusy] = createSignal(false);
  const set = (d: any) => qc.setQueryData(["api-keys"], (x: any) => ({ ...x, keys: d.keys }));
  const create = async (e: SubmitEvent) => {
    e.preventDefault(); setErr(""); setMsg(""); setBusy(true);
    try { const r = await post<any>("/api/v1/api-keys", { name: name(), scopes: scopes(), precision: precision() }); set(r); setMade(r.key); setName(""); }
    catch (er) { setErr(errText(er, { ref: false })); } finally { setBusy(false); }
  };
  const copy = async () => { try { await navigator.clipboard.writeText(made()); setMsg("Copied."); } catch { setMsg("Select the key and copy it."); } };
  return (
    <Card class="lg:col-span-2" data-testid="privacy-api-keys"><CardHeader title="Apps that can read" subtitle="API keys let your own apps (a personal site, a script) read your places. Read-only, never anything inside a privacy zone, and revocable here." />
      <CardContent class="space-y-4 text-sm">
        <Show when={q.data?.keys.length} fallback={<p class="text-muted-foreground">No keys. Nothing outside this site can read your places.</p>}>
          <ul class="divide-y" data-testid="api-key-list">
            <For each={q.data!.keys}>{(k: any) => (
              <li class="flex flex-wrap items-center gap-2 py-2">
                <span class="min-w-0 flex-1"><b>{k.name}</b> <code class="text-xs text-muted-foreground">…{k.hint}</code>
                  <span class="block text-xs text-muted-foreground">Reads {k.scopes.join(", ")} · {k.precision === "city" ? "cities only" : "exact places"} · made {date(k.created_at, 10)}
                    {k.last_used_at ? ` · last used ${date(k.last_used_at, 10)}` : " · never used"}</span></span>
                <Sure label="Revoke" sure="Revoke it?" onDo={async () => { try { set(await del(`/api/v1/api-keys/${k.id}`)); setMsg(`${k.name} can no longer read anything.`); } catch (er) { setErr(errText(er)); } }} />
              </li>)}</For>
          </ul>
        </Show>
        <Show when={made()}>
          <div class="rounded-xl border bg-muted/50 p-3" data-testid="api-key-made">
            <p class="mb-1 font-medium">Your new key. Copy it now: it won't be shown again.</p>
            <div class="flex flex-wrap items-center gap-2"><code class="min-w-0 flex-1 break-all text-xs" data-testid="api-key-value">{made()}</code>
              <Button size="sm" variant="outline" onClick={copy}>Copy</Button><Button size="sm" variant="ghost" onClick={() => setMade("")}>Done</Button></div>
          </div>
        </Show>
        <form class="space-y-3" onSubmit={create}>
          <div><label for="ak-name" class="mb-1 block text-xs font-medium">New key for</label>
            <Input id="ak-name" value={name()} maxlength={60} placeholder="My website" autocomplete="off" onInput={(e) => setName(e.currentTarget.value)} /></div>
          <fieldset><legend class="mb-1 text-xs font-medium">It may read</legend>
            <For each={q.data?.scopes ?? []}>{(s) => (
              <label class="flex items-center gap-2 py-0.5"><input type="checkbox" checked={scopes().includes(s)}
                onChange={(e) => setScopes((x) => (e.currentTarget.checked ? [...x, s] : x.filter((y) => y !== s)))} />{SCOPE[s] ?? s}</label>)}</For>
          </fieldset>
          <label class="flex flex-wrap items-center gap-2"><span class="text-xs font-medium">How precisely</span>
            <select class="rounded-lg border bg-background px-2 py-1.5" value={precision()} onChange={(e) => setPrecision(e.currentTarget.value)}>
              <option value="exact">Exact places (with coordinates)</option><option value="city">Cities only (no coordinates or addresses)</option>
            </select></label>
          <Button type="submit" disabled={busy() || !name().trim() || !scopes().length} data-testid="api-key-create">Make a key</Button>
        </form>
        <Show when={msg()}><p role="status" class="text-xs text-muted-foreground">{msg()}</p></Show>
        <Show when={err()}><p role="alert" class="text-xs text-bad">{err()}</p></Show>
        <details class="text-xs text-muted-foreground"><summary class="cursor-pointer">How to call it</summary>
          <p class="mt-1">Send the key as a bearer token. Pages hold up to 500 places; pass <code>cursor</code> from <code>next_cursor</code> for the next one. 600 requests an hour per key.</p>
          <pre class="mt-1 overflow-x-auto rounded-lg bg-muted p-2"><code>{`curl -H "Authorization: Bearer ia_key_…" \\
  "${location.origin}/api/external/v1/places?limit=100"

GET /api/external/v1/me                what this key may read
GET /api/external/v1/places            ?cc=PT &category= &q= &since=2026-01-01 &limit= &cursor=
GET /api/external/v1/places.geojson    the same, as map points
GET /api/external/v1/lists             your lists
GET /api/external/v1/lists/:id         one list's places`}</code></pre></details>
      </CardContent></Card>
  );
}
