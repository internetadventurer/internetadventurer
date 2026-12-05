/**
 * @purpose Import your Foursquare data export: the zip Foursquare sends, or its checkins JSON files. It is read in
 *   your browser (only the check-in and liked-place files, never photos or contact details), previewed, then sent in
 *   batches. Check-ins already here from the sync are kept as they are, so it's safe to run alongside it.
 * @why Swarm changed owners in September 2026. The export is a member's own copy of their history; importing it means
 *   nothing is lost if the service changes again, and the sync carries on adding what's new.
 */
import { useQueryClient } from "@tanstack/solid-query";
import { createSignal, Show } from "solid-js";
import { Upload } from "@lucide/solid";
import { errText, post } from "~/lib/api";
import type { ExportRow, ExportSummary } from "~/lib/foursquare-export";
import { date, n } from "~/lib/utils";
import { Card, CardContent, CardHeader } from "~/components/ui/card";
import { Button } from "~/components/ui/button";

// about 250 bytes a check-in: a thousand stays well under the API's 512 kB request limit
const BATCH = 1000;
type Ready = { name: string; bytes: number; rows: ExportRow[]; summary: ExportSummary };

export function FoursquareExportCard() {
  const qc = useQueryClient();
  const [ready, setReady] = createSignal<Ready | null>(null), [busy, setBusy] = createSignal(""), [msg, setMsg] = createSignal("");
  const [progress, setProgress] = createSignal(0);

  const read = (files: File[]) => {
    if (!files.length) return;
    setMsg(""); setReady(null); setBusy("Reading your export in your browser…");
    const w = new Worker(new URL("../lib/foursquare-export.worker.ts", import.meta.url), { type: "module" });
    w.onmessage = (e) => {
      w.terminate(); setBusy("");
      if (e.data.error) setMsg(e.data.error);
      else setReady({ name: files.length === 1 ? files[0].name : `${files.length} files`, bytes: files.reduce((s, f) => s + f.size, 0), ...e.data });
    };
    w.postMessage({ files });
  };

  const send = async () => {
    const r = ready(); if (!r) return;
    let added = 0, likes = 0;
    try {
      setBusy("Importing…");
      const s = await post("/api/v1/imports", { kind: "foursquare_export", name: r.name, bytes: r.bytes, total: r.rows.length });
      const batches = Math.ceil(r.rows.length / BATCH);
      for (let seq = s.cursor + 1; seq < batches; seq++) {
        const out = await post(`/api/v1/imports/${s.id}/batch`, { seq, points: r.rows.slice(seq * BATCH, (seq + 1) * BATCH) });
        added += out.added ?? 0; likes += out.likes ?? 0;
        setProgress(Math.round((100 * (seq + 1)) / batches));
      }
      await post(`/api/v1/imports/${s.id}/done`, {});
      const known = r.summary.checkins - added;
      setMsg(`${s.resumed ? "Resumed and finished." : "Done."} ${n(added)} check-ins added${known > 0 && !s.resumed ? `, ${n(known)} you already had` : ""}${likes ? `, ${n(likes)} liked places` : ""}.`);
      setReady(null);
    } catch (e) {
      setMsg(`${errText(e)} Choose the same export again to pick up where it stopped.`);
    } finally {
      setBusy(""); setProgress(0);
      for (const k of ["imports", "checkins", "overview", "trips"]) qc.invalidateQueries({ queryKey: [k] });
    }
  };

  return (
    <Card id="foursquare-export" data-testid="fsq-export"><CardHeader title="Import your Foursquare export"
      subtitle="The zip Foursquare sends when you ask for your data, or its checkins1.json, checkins2.json… files. It's read in your browser: only your check-ins and liked places are sent, never photos or contact details. Check-ins you already have stay as they are." />
      <CardContent class="space-y-3 text-sm">
        <label class="inline-flex cursor-pointer items-center gap-2 rounded-full border px-4 py-2 hover:bg-surface">
          <Upload class="h-4 w-4" />Choose the export
          <input type="file" class="sr-only" aria-label="Foursquare export" accept=".zip,.json" multiple data-testid="fsq-export-file"
            onChange={(e) => { read([...(e.currentTarget.files ?? [])]); e.currentTarget.value = ""; }} /></label>
        <Show when={busy()}><p role="status">{busy()}{progress() ? ` ${progress()}%` : ""}</p></Show>
        <Show when={ready()}>{(r) => (
          <div class="rounded-xl bg-surface p-3" data-testid="fsq-export-preview">
            <p><b>{n(r().summary.checkins)} check-ins</b> at {n(r().summary.venues)} places
              {r().summary.first ? `, ${date(r().summary.first)} to ${date(r().summary.last)}` : ""}
              {r().summary.likes ? `, and ${n(r().summary.likes)} liked places` : ""}.</p>
            <p class="mt-1 text-xs text-muted">Each check-in keeps the place's name and where your phone was. Ones you already have aren't doubled. You can remove this import later.</p>
            <div class="mt-2 flex gap-2"><Button size="sm" disabled={!!busy() || !r().summary.checkins} onClick={send}>Import {n(r().summary.checkins)} check-ins</Button>
              <Button size="sm" variant="ghost" onClick={() => setReady(null)}>Cancel</Button></div>
          </div>)}
        </Show>
        <Show when={msg()}><p role="status" class="rounded-xl bg-surface px-3 py-2" data-testid="fsq-export-result">{msg()}</p></Show>
      </CardContent></Card>
  );
}
