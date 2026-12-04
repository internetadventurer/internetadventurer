/**
 * Account › Back up to your own storage: an S3-compatible bucket the member owns (AWS S3, Cloudflare R2, Backblaze B2,
 * MinIO…). Saved only after a test write passes; the secret key is never shown again. Server: features/own-backup.ts.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/solid-query";
import { createSignal, Show } from "solid-js";
import { CloudUpload } from "@lucide/solid";
import { del, errText, get, post, put } from "~/lib/api";
import { Card, CardContent, CardHeader } from "~/components/ui/card";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";

const when = (s?: number | null) => (s ? new Date(s * 1000).toLocaleString() : "—");
const size = (b?: number) => (b == null ? "" : b > 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1e3))} KB`);

export function OwnBackupCard() {
  const qc = useQueryClient();
  const q = useQuery(() => ({ queryKey: ["own-backup"], queryFn: () => get("/api/v1/account/backup") }));
  const [f, setF] = createSignal<Record<string, string>>({ endpoint: "", region: "", bucket: "", prefix: "", key_id: "", secret: "", schedule: "weekly" });
  const [editing, setEditing] = createSignal(false);
  const set = (k: string) => (e: Event) => setF({ ...f(), [k]: (e.currentTarget as HTMLInputElement).value });
  const done = (v: any) => { qc.setQueryData(["own-backup"], v); setEditing(false); setF({ ...f(), secret: "" }); };
  const save = useMutation(() => ({ mutationFn: () => put("/api/v1/account/backup", f()), onSuccess: done }));
  const run = useMutation(() => ({ mutationFn: () => post("/api/v1/account/backup/run"), onSuccess: (v) => qc.setQueryData(["own-backup"], v) }));
  const remove = useMutation(() => ({ mutationFn: () => del("/api/v1/account/backup"), onSuccess: done }));
  const edit = () => {
    const v = q.data ?? {};
    setF({ endpoint: v.endpoint ?? "", region: v.region === "auto" ? "" : v.region ?? "", bucket: v.bucket ?? "", prefix: v.prefix ?? "",
      key_id: "", secret: "", schedule: v.schedule ?? "weekly" });
    setEditing(true);
  };
  const field = (k: string, label: string, hint: string, type = "text") => (
    <label class="block text-xs font-medium">{label}
      <Input class="mt-1" type={type} value={f()[k]} onInput={set(k)} autocomplete="off" aria-label={label} />
      <span class="mt-0.5 block font-normal text-muted-foreground">{hint}</span></label>);

  return (
    <Card id="own-backup" data-testid="own-backup">
      <CardHeader title={<><CloudUpload class="mr-1.5 inline h-4 w-4" />Back up to your own storage</>}
        subtitle="Your whole export, written to a bucket you own, now or on a schedule" />
      <CardContent class="space-y-3 text-sm">
        <p class="text-muted-foreground">Any S3-compatible storage works: AWS S3, Cloudflare R2, Backblaze B2, MinIO. Make a bucket and a key that
          can only write to it. We check the key with a test write before saving it, keep it encrypted, and never show it again. Every
          backup is the same complete export you can download above, in its own dated folder, with <code>latest.json</code> pointing at
          the newest. This site makes no guarantees, so check your backups now and then.</p>
        <Show when={q.data?.configured && !editing()}>
          <div class="rounded-xl border p-3" data-testid="own-backup-status">
            <p><b>{q.data.where}</b> · key {q.data.key_id} · {q.data.schedule === "off" ? "only when you ask" : q.data.schedule}</p>
            <p class="text-muted-foreground">
              <Show when={q.data.running} fallback={<>Last backup: {when(q.data.last?.at)}{q.data.last ? (q.data.last.ok ? ` · ${q.data.last.files} files, ${size(q.data.last.bytes)}` : "") : ""}</>}>
                Backing up now: {q.data.running.files} files written so far.</Show>
              <Show when={q.data.next && !q.data.running}> · next {when(q.data.next)}</Show></p>
            <Show when={q.data.last && !q.data.last.ok}><p class="text-bad" data-testid="own-backup-error">The last backup failed: {q.data.last.error}</p></Show>
          </div>
          <div class="flex flex-wrap gap-2">
            <Button disabled={run.isPending} onClick={() => run.mutate()} data-testid="own-backup-run">Back up now</Button>
            <Button variant="outline" onClick={edit}>Change</Button>
            <Button variant="outline" disabled={remove.isPending} onClick={() => confirm("Stop backing up to this bucket and forget its key? Backups already in it stay there.") && remove.mutate()}>Remove</Button>
          </div>
          <Show when={run.isError}><p class="text-bad">{errText(run.error)}</p></Show>
        </Show>
        <Show when={!q.isPending && (!q.data?.configured || editing())}>
          <form class="grid gap-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); save.mutate(); }} data-testid="own-backup-form">
            {field("endpoint", "Endpoint", "Your provider's S3 address, like https://<account>.r2.cloudflarestorage.com. Leave empty for AWS S3.")}
            {field("region", "Region", "Like us-east-1 for AWS; leave empty for R2 (auto).")}
            {field("bucket", "Bucket", "The bucket's name.")}
            {field("prefix", "Folder (optional)", "Where in the bucket, like backups/. A folder named internetadventurer goes inside it.")}
            {field("key_id", "Access key id", q.data?.configured ? `Saved: ${q.data.key_id}. Give it again to change the key.` : "A key that can write to this bucket.")}
            {field("secret", "Secret access key", q.data?.configured ? "Leave empty to keep the saved one." : "Shown by your provider when you made the key.", "password")}
            <label class="block text-xs font-medium">How often
              <select aria-label="How often" class="mt-1 block w-full rounded-xl border bg-background px-3 py-2 text-sm" value={f().schedule}
                onChange={(e) => setF({ ...f(), schedule: e.currentTarget.value })}>
                <option value="daily">Every day</option><option value="weekly">Every week</option><option value="off">Only when I ask</option>
              </select></label>
            <div class="flex items-end gap-2 sm:col-span-2">
              <Button type="submit" disabled={save.isPending}>{save.isPending ? "Checking the bucket…" : "Check and save"}</Button>
              <Show when={editing()}><Button type="button" variant="outline" onClick={() => setEditing(false)}>Cancel</Button></Show>
            </div>
            <Show when={save.isError}><p class="text-bad sm:col-span-2" data-testid="own-backup-save-error">{errText(save.error)}</p></Show>
          </form>
        </Show>
      </CardContent>
    </Card>
  );
}
