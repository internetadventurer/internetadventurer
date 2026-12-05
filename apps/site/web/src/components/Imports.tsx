/**
 * Import location files: Google Timeline in every shape Google has exported, GPX, KML, GeoJSON, CSV, Arc. The file is read
 * in your browser; you see what it holds before anything is sent; points go up in batches, and an interrupted import
 * picks up where it stopped when you choose the same file again. Each import can be removed on its own.
 */
import { useQuery, useQueryClient } from "@tanstack/solid-query";
import { createSignal, For, Show } from "solid-js";
import { Upload } from "@lucide/solid";
import { del, errText, get, post } from "~/lib/api";
import { KIND_LABEL, type Kind } from "~/lib/importers";
import { date, n } from "~/lib/utils";
import { Card, CardContent, CardHeader } from "~/components/ui/card";
import { Button } from "~/components/ui/button";

const BATCH = 5000;
type Ready = { file: File; kind: Kind; summary: { count: number; first: number | null; last: number | null; days: number }; flat: Float64Array };

export function ImportsCard() {
  const qc = useQueryClient();
  const list = useQuery(() => ({ queryKey: ["imports"], queryFn: () => get("/api/v1/imports") }));
  const [ready, setReady] = createSignal<Ready | null>(null), [busy, setBusy] = createSignal(""), [msg, setMsg] = createSignal("");
  const [progress, setProgress] = createSignal(0);

  const read = (file: File) => {
    setMsg(""); setReady(null); setBusy("Reading the file in your browser…");
    const w = new Worker(new URL("../lib/importer.worker.ts", import.meta.url), { type: "module" });
    w.onmessage = (e) => { w.terminate(); setBusy(""); if (e.data.error) setMsg(e.data.error); else setReady({ file, ...e.data }); };
    w.postMessage({ file });
  };
  const send = async () => {
    const r = ready(); if (!r) return;
    const total = r.flat.length / 6;
    try {
      setBusy("Importing…");
      const s = await post("/api/v1/imports", { kind: r.kind, name: r.file.name, bytes: r.file.size, total });
      const batches = Math.ceil(total / BATCH);
      for (let seq = s.cursor + 1; seq < batches; seq++) {
        const pts: (number | null)[][] = [];
        for (let i = seq * BATCH; i < Math.min(total, (seq + 1) * BATCH); i++)
          pts.push(Array.from(r.flat.subarray(i * 6, i * 6 + 6), (v) => (Number.isNaN(v) ? null : v)));
        await post(`/api/v1/imports/${s.id}/batch`, { seq, points: pts });
        setProgress(Math.round((100 * (seq + 1)) / batches));
      }
      await post(`/api/v1/imports/${s.id}/done`, {});
      setMsg(`${s.resumed ? "Resumed and finished" : "Imported"} ${n(total)} points from ${r.file.name}.`);
      setReady(null);
    } catch (e) {
      setMsg(`${errText(e)} Choose the same file again to pick up where it stopped.`);
    } finally { setBusy(""); setProgress(0); qc.invalidateQueries({ queryKey: ["imports"] }); }
  };

  return (
    <Card id="imports" data-testid="imports"><CardHeader title="Import location files"
      subtitle="Google Timeline in any shape (Takeout, the Android or iPhone export, Timeline Edits, monthly history), GPX, KML, GeoJSON, CSV or Arc. The file is read in your browser; you'll see what it holds before anything is sent." />
      <CardContent class="space-y-3 text-sm">
        <label class="inline-flex cursor-pointer items-center gap-2 rounded-full border px-4 py-2 hover:bg-surface">
          <Upload class="h-4 w-4" />Choose a file
          <input type="file" class="sr-only" aria-label="Location file" accept=".json,.gpx,.kml,.geojson,.csv,.txt"
            onChange={(e) => { const f = e.currentTarget.files?.[0]; if (f) read(f); e.currentTarget.value = ""; }} /></label>
        <Show when={busy()}><p role="status">{busy()}{progress() ? ` ${progress()}%` : ""}</p></Show>
        <Show when={ready()}>{(r) => (
          <div class="rounded-xl bg-surface p-3" data-testid="import-preview">
            <p><b>{KIND_LABEL[r().kind]}</b> · {n(r().summary.count)} points over {n(r().summary.days)} days
              {r().summary.first ? `, ${date(r().summary.first)} to ${date(r().summary.last)}` : ""}.</p>
            <p class="mt-1 text-xs text-muted">They join your private location history. Privacy zones still apply, and you can remove this import later.</p>
            <div class="mt-2 flex gap-2"><Button size="sm" disabled={!!busy() || !r().summary.count} onClick={send}>Import {n(r().summary.count)} points</Button>
              <Button size="sm" variant="ghost" onClick={() => setReady(null)}>Cancel</Button></div>
          </div>)}
        </Show>
        <Show when={msg()}><p role="status" class="rounded-xl bg-surface px-3 py-2">{msg()}</p></Show>
        <Show when={list.data?.imports?.length}>
          <ul class="divide-y text-xs"><For each={list.data.imports.filter((i: any) => i.kind !== "strava")}>{(i: any) => <li class="flex flex-wrap items-center gap-2 py-1.5">
            <span class="font-medium">{i.name}</span><span class="text-muted">{i.kind === "foursquare_export" ? "Foursquare export" : KIND_LABEL[i.kind as Kind] ?? i.kind} · {n(i.added)} {i.kind === "foursquare_export" ? "check-ins" : "points"}
              {i.first_t ? ` · ${date(i.first_t)} to ${date(i.last_t)}` : ""} · {i.state === "running" ? "unfinished: choose the file again to resume" : i.state === "deleting" ? "removing…" : `imported ${date(i.finished_at)}`}</span>
            <Show when={i.state !== "deleting"}>{(() => { const [sure, setSure] = createSignal(false);
              return <button type="button" class={`ml-auto hover:underline ${sure() ? "font-semibold text-danger" : "text-muted"}`} onBlur={() => setSure(false)}
                onClick={async () => { if (!sure()) return setSure(true); await del(`/api/v1/imports/${i.id}`); qc.invalidateQueries({ queryKey: ["imports"] }); }}>
                {sure() ? `Remove its ${n(i.added)} ${i.kind === "foursquare_export" ? "check-ins" : "points"}?` : "Remove"}</button>; })()}</Show></li>}</For></ul>
        </Show>
      </CardContent></Card>
  );
}
