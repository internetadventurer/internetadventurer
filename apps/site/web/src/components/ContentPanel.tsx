/**
 * Admin › Content: every page, email, public file, image and data file the administrator can change without a deploy.
 * Each shows whether the site uses the repository's default or an override, and who changed it last, when and why.
 * Text opens in a code editor (Markdown with a live preview, JSON checked as you type, emails previewed with sample
 * values); images are uploaded and checked. Every save is a version: compare any two, restore any one, or reset to the
 * default. Loaded on its own (with the editor) only when this section opens.
 */
import { useQuery, useQueryClient } from "@tanstack/solid-query";
import { createEffect, createSignal, For, Show, onSettled } from "solid-js";
import { Dynamic, type JSX } from "@solidjs/web";
import { FileText, History, Image as ImageIcon, RotateCcw, Upload } from "@lucide/solid";
import { errText, get, post, put } from "~/lib/api";
import { Card, CardContent, CardHeader } from "~/components/ui/card";
import { Button } from "~/components/ui/button";
import { Badge } from "~/components/ui/badge";
import { CodeEditor } from "~/components/CodeEditor";
import { BuiltinOnly } from "~/components/Overridable";
import { toMarkdown } from "~/lib/html-markdown";

const when = (t: number | null | undefined) => (t ? new Date(t * 1000).toLocaleString() : "");
const kb = (n: number) => (n < 1024 ? `${n} B` : `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} KB`);
const ACTION: Record<string, string> = { save: "saved", upload: "uploaded", revert: "restored", reset: "reset to default" };
const KIND: Record<string, string> = { json: "JSON", text: "text", markdown: "Markdown", email: "email", image: "image" };

/** The built-in pages, to start an override from their text. */
const BUILTIN: Record<string, () => Promise<() => JSX.Element>> = {
  privacy: () => import("~/routes/Privacy").then((m) => m.default),
  terms: () => import("~/routes/Terms").then((m) => m.default),
  open: () => import("~/routes/Open").then((m) => m.default),
  "open-philosophy": () => import("~/routes/Open").then((m) => m.Philosophy),
  "open-community": () => import("~/routes/Open").then((m) => m.Community),
  "open-data": () => import("~/routes/Open").then((m) => m.OpenData),
  "open-platform": () => import("~/routes/Open").then((m) => m.Platform),
  "open-source": () => import("~/routes/Open").then((m) => m.Source),
  "open-federated": () => import("~/routes/Open").then((m) => m.Federated),
  "open-impact": () => import("~/routes/Open").then((m) => m.Impact),
  "open-vision": () => import("~/routes/Open").then((m) => m.Vision),
  "open-research": () => import("~/routes/Open").then((m) => m.Research),
};

/** @public (loaded by name from Admin.tsx) */
export default function ContentPanel() {
  const q = useQuery(() => ({ queryKey: ["admin-content"], queryFn: () => get("/api/v1/admin/content") }));
  const [sel, setSel] = createSignal<string | null>(location.hash.length > 1 ? decodeURIComponent(location.hash.slice(1)) : null);
  // links in from elsewhere (Admin › Data, Search engines) name the item in the address: /administration/content#robots
  onSettled(() => {
    const follow = () => { if (location.hash.length > 1) setSel(decodeURIComponent(location.hash.slice(1))); };
    addEventListener("hashchange", follow);
    return () => removeEventListener("hashchange", follow);
  });
  const open = (key: string) => {
    setSel(key);
    history.replaceState(history.state, "", `#${encodeURIComponent(key)}`);
    requestAnimationFrame(() => document.getElementById("content-editor")?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };
  return (
    <div class="space-y-6" data-testid="admin-content">
      <Show when={q.data}>{(d) => (<>
        <Show when={!d().storage}><p class="rounded-xl bg-warn/10 px-3 py-2 text-sm text-warn">Object storage isn't set up, so images can't be replaced yet (they're kept in the primary bucket). Text can be edited as usual. Set it up in Admin › Backups › Storage.</p></Show>
        <div class="grid gap-6 xl:grid-cols-2">
          <For each={d().groups}>{(g: any) => (
            <Card data-testid={`content-group-${g.id}`}><CardHeader title={g.label} subtitle={g.help} />
              <CardContent><div class="divide-y rounded-2xl border text-sm">
                <For each={d().items.filter((i: any) => i.group === g.id)}>{(i: any) => (
                  <div class={`flex flex-wrap items-center gap-2 px-3 py-2 ${sel() === i.key ? "bg-muted/60" : ""}`} data-testid={`content-${i.key}`}>
                    <div class="min-w-0 flex-1">
                      <div class="flex flex-wrap items-center gap-2"><span class="font-medium">{i.label}</span>
                        <Badge variant={i.overridden ? "blue" : "outline"}>{i.overridden ? `overridden · v${i.version}` : "default"}</Badge>
                        <span class="text-[11px] text-muted-foreground">{KIND[i.kind]}</span></div>
                      <div class="truncate text-xs text-muted-foreground">
                        {i.url ? <><a href={i.url} target="_blank" rel="noopener" class="text-primary hover:underline">{i.url}</a> · </> : null}
                        default: <code>{i.file ?? (i.builtin ? `built in (${i.builtin.split("/").pop()})` : "none")}</code></div>
                      <Show when={i.last}>{(l) => <div class="truncate text-xs text-muted-foreground">Last {ACTION[l().action] ?? l().action} by {l().author ?? "an administrator"}, {when(l().at)}: {l().reason}</div>}</Show>
                    </div>
                    <Button size="sm" variant={sel() === i.key ? "default" : "outline"} onClick={() => open(i.key)} aria-label={`Edit ${i.label}`}>
                      {i.kind === "image" ? <ImageIcon class="h-4 w-4" /> : <FileText class="h-4 w-4" />}{i.kind === "image" ? "Replace" : "Edit"}</Button>
                  </div>)}</For>
              </div></CardContent></Card>)}</For>
        </div>
      </>)}</Show>
      <Show when={sel()} keyed>{(k) => <Editor itemKey={k} onClose={() => { setSel(null); history.replaceState(history.state, "", location.pathname); }} />}</Show>
    </div>
  );
}

function Editor(props: { itemKey: string; onClose: () => void }) {
  const qc = useQueryClient();
  const q = useQuery(() => ({ queryKey: ["admin-content", props.itemKey], queryFn: () => get(`/api/v1/admin/content/${encodeURIComponent(props.itemKey)}`) }));
  const changed = (d: any) => { qc.setQueryData(["admin-content", props.itemKey], d); void qc.invalidateQueries({ queryKey: ["admin-content"], exact: true }); };
  return (
    <Card id="content-editor" class="scroll-mt-4" data-testid="content-editor">
      <Show when={q.data} fallback={<CardContent class="p-6 text-sm text-muted-foreground">Loading…</CardContent>}>{(d) => (<>
        <CardHeader title={<>{d().item.label} <Badge variant={d().overridden ? "blue" : "outline"}>{d().overridden ? `overridden · v${d().version}` : "default"}</Badge></>}
          subtitle={d().item.help} action={<Button size="sm" variant="ghost" onClick={() => props.onClose()}>Close</Button>} />
        <CardContent class="space-y-4 text-sm">
          <p class="text-xs text-muted-foreground">
            <Show when={d().item.url}>Public at <a href={d().item.url} target="_blank" rel="noopener" class="text-primary hover:underline">{d().item.url}</a> · </Show>
            Default: <code>{d().item.file ?? d().item.builtin ?? "none"}</code> (stays in the repository; Reset to default goes back to it).</p>
          <Show when={d().item.kind === "image"} fallback={<TextEditor d={d()} changed={changed} />}><ImageEditor d={d()} changed={changed} /></Show>
          <Versions d={d()} changed={changed} />
        </CardContent>
      </>)}</Show>
    </Card>
  );
}

/** The reason box every change needs (it goes in the change log with your name). */
function Reason(props: { value: string; onInput: (v: string) => void }) {
  return <label class="flex min-w-[16rem] flex-1 flex-col gap-1 text-xs"><span class="font-medium">Why (for the change log)</span>
    <input aria-label="Reason for the change" class="rounded-full border bg-card px-3 py-1.5" placeholder="e.g. new contact address, 2026-11-20"
      value={props.value} onInput={(e) => props.onInput(e.currentTarget.value)} /></label>;
}

function TextEditor(props: { d: any; changed: (d: any) => void }) {
  const it = () => props.d.item;
  const [draft, setDraft] = createSignal(() => props.d.text ?? "");
  const [reason, setReason] = createSignal("");
  const [note, setNote] = createSignal<{ ok: boolean; text: string } | null>(null);
  const [check, setCheck] = createSignal<{ ok: boolean; text: string; preview?: any } | null>(null);
  const [preview, setPreview] = createSignal("");
  const [armed, setArmed] = createSignal(false);
  const [extract, setExtract] = createSignal<(() => JSX.Element) | null>(null);
  const dirty = () => draft() !== (props.d.text ?? "");
  // check as you type (a moment after you stop): the same checks the save runs, and an email's message with sample values
  createEffect(() => draft(), (t) => {
    if (t === (props.d.text ?? "") && it().kind !== "email") { setCheck(null); return; }   // unchanged: nothing to check (emails still preview)
    const timer = setTimeout(async () => {
      if (it().kind === "json") { try { JSON.parse(t); } catch { /* the server says where */ } }
      try {
        const r = await post(`/api/v1/admin/content/${it().key}/check`, { text: t });
        if (r.preview) { const { sanitize } = await import("~/lib/markdown"); setCheck({ ok: true, text: "Looks good.", preview: { ...r.preview, html: sanitize(r.preview.html) } }); }
        else setCheck({ ok: true, text: "Looks good." });
      } catch (e) { setCheck({ ok: false, text: errText(e, { ref: false }) }); }
    }, 450);
    return () => clearTimeout(timer);
  });
  // pages: the preview as the page will show it (rendered and sanitised exactly like the public page)
  createEffect(() => (it().kind === "markdown" ? draft() : null), (t) => {
    if (t === null) return;
    void import("~/lib/markdown").then(({ render }) => setPreview(render(t)));
  });
  const save = async () => {
    setNote(null);
    try { props.changed(await put(`/api/v1/admin/content/${it().key}`, { text: draft(), reason: reason() })); setReason(""); setNote({ ok: true, text: "Saved. The site uses it within a few minutes (caches)." }); }
    catch (e) { setNote({ ok: false, text: errText(e) }); }
  };
  const reset = async () => {
    setNote(null); setArmed(false);
    try { props.changed(await post(`/api/v1/admin/content/${it().key}/reset`, { reason: reason() })); setReason(""); setNote({ ok: true, text: "Back to the default. The override is kept in the history." }); }
    catch (e) { setNote({ ok: false, text: errText(e) }); }
  };
  // "Start from the built-in page": draw it off screen, then turn its text into Markdown
  let hidden: HTMLDivElement | undefined;
  const startFromBuiltin = async () => {
    const load = BUILTIN[it().key];
    if (!load) return;
    const C = await load();
    setExtract(() => C);
    let last = -1;
    for (let i = 0; i < 25; i++) {
      await new Promise((r) => setTimeout(r, 160));
      const body = hidden?.querySelector<HTMLElement>("[data-content-body]");
      const size = body?.innerHTML.length ?? 0;
      if (body && size > 0 && size === last) { setDraft(toMarkdown(body)); break; }
      last = size;
    }
    setExtract(null);
  };
  return (
    <div class="space-y-3">
      <Show when={it().kind === "email"}>
        <p class="text-xs text-muted-foreground">Placeholders: <For each={Object.entries(it().vars ?? {})}>{([k, v]: [string, any], i) => <>{i() ? " · " : ""}<code>{`{{${k}}}`}</code>{it().required?.includes(k) ? <b> (required)</b> : null}: {v}</>}</For></p>
      </Show>
      <Show when={it().kind === "markdown" && !props.d.overridden}>
        <div class="flex flex-wrap items-center gap-2 rounded-xl bg-muted px-3 py-2 text-xs">This page uses its built-in text.
          <Button size="sm" variant="outline" onClick={startFromBuiltin} disabled={Boolean(extract())}>{extract() ? "Reading the page…" : "Start from the built-in page"}</Button></div>
      </Show>
      <div class={it().kind === "markdown" || it().kind === "email" ? "grid gap-4 lg:grid-cols-2" : ""}>
        <CodeEditor value={draft()} lang={it().kind === "json" ? "json" : it().kind === "text" ? "text" : "markdown"} label={`${it().label} text`} onChange={setDraft} testid="content-code" />
        <Show when={it().kind === "markdown"}>
          <div class="max-h-[34rem] overflow-auto rounded-2xl border bg-background p-4"><div class="mb-2 text-xs font-medium text-muted-foreground">Preview</div>
            <div class="md-content" data-testid="content-preview" innerHTML={preview()} /></div>
        </Show>
        <Show when={it().kind === "email"}>
          <div class="max-h-[34rem] overflow-auto rounded-2xl border bg-background p-4" data-testid="email-preview"><div class="mb-2 text-xs font-medium text-muted-foreground">Preview with sample values</div>
            <Show when={check()?.preview} fallback={<p class="text-xs text-muted-foreground">{check() && !check()!.ok ? "Fix the problem below to see the preview." : "…"}</p>}>{(p) => (<>
              <div class="mb-3 text-sm"><span class="text-muted-foreground">Subject:</span> <b data-testid="email-preview-subject">{p().subject}</b></div>
              <div innerHTML={p().html} />
            </>)}</Show></div>
        </Show>
      </div>
      <Show when={check()}>{(c) => <p role="status" data-testid="content-check" class={`text-xs ${c().ok ? "text-ok" : "text-bad"}`}>{c().text}</p>}</Show>
      <div class="flex flex-wrap items-end gap-2">
        <Reason value={reason()} onInput={setReason} />
        <Button size="sm" disabled={!dirty() || reason().trim().length < 3 || check()?.ok === false} onClick={save}>Save as a new version</Button>
        <Show when={dirty()}><Button size="sm" variant="ghost" onClick={() => setDraft(props.d.text ?? "")}>Discard changes</Button></Show>
        <Show when={props.d.overridden}>
          <Show when={armed()} fallback={<Button size="sm" variant="outline" disabled={reason().trim().length < 3} onClick={() => setArmed(true)}><RotateCcw class="h-4 w-4" />Reset to default</Button>}>
            <Button size="sm" variant="destructive" onClick={reset}>Reset to the default now?</Button>
            <Button size="sm" variant="ghost" onClick={() => setArmed(false)}>Keep it</Button></Show>
        </Show>
      </div>
      <Show when={note()}>{(n) => <p role="status" data-testid="content-note" class={`text-xs ${n().ok ? "text-ok" : "text-bad"}`}>{n().text}</p>}</Show>
      <Show when={extract()}>{(C) => <div ref={hidden} class="hidden"><BuiltinOnly value={true}><Dynamic component={C()} /></BuiltinOnly></div>}</Show>
    </div>
  );
}

function ImageEditor(props: { d: any; changed: (d: any) => void }) {
  const it = () => props.d.item;
  const [file, setFile] = createSignal<File | null>(null);
  const [local, setLocal] = createSignal<string | null>(null);
  const [reason, setReason] = createSignal("");
  const [note, setNote] = createSignal<{ ok: boolean; text: string } | null>(null);
  const [armed, setArmed] = createSignal(false);
  const [busy, setBusy] = createSignal(false);
  const rule = () => it().image ?? {};
  const rules = () => [rule().formats?.map((f: string) => f.toUpperCase()).join(" or "),
    rule().width ? `exactly ${rule().width} × ${rule().height}` : rule().ratio ? `${rule().ratio[0]} × ${rule().ratio[1]} (or the same shape)` : rule().square ? "square" : null,
    rule().min ? `at least ${rule().min} px` : null, rule().maxBytes ? `up to ${kb(rule().maxBytes)}` : null].filter(Boolean).join(", ");
  const choose = (f: File | null) => {
    if (local()) URL.revokeObjectURL(local()!);
    setFile(f); setLocal(f ? URL.createObjectURL(f) : null); setNote(null);
  };
  onSettled(() => () => { if (local()) URL.revokeObjectURL(local()!); });
  const upload = async () => {
    const f = file();
    if (!f) return;
    setBusy(true); setNote(null);
    try {
      const form = new FormData(); form.set("file", f); form.set("reason", reason());
      const r = await fetch(`/api/v1/admin/content/${it().key}/upload`, { method: "POST", body: form });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(`${j.detail ?? `Upload failed (HTTP ${r.status})`}`);
      props.changed(j); choose(null); setReason("");
      setNote({ ok: true, text: "Uploaded. Browsers pick it up within the hour (they keep icons a while)." });
    } catch (e) { setNote({ ok: false, text: errText(e) }); } finally { setBusy(false); }
  };
  const reset = async () => {
    setArmed(false); setNote(null);
    try { props.changed(await post(`/api/v1/admin/content/${it().key}/reset`, { reason: reason() })); setReason(""); setNote({ ok: true, text: "Back to the default image." }); }
    catch (e) { setNote({ ok: false, text: errText(e) }); }
  };
  const src = (v: string | number) => `/api/v1/admin/content/${it().key}/file?v=${v}&t=${props.d.version ?? 0}`;
  return (
    <div class="space-y-3">
      <div class="grid gap-3 sm:grid-cols-3">
        <figure class="rounded-2xl border p-3"><figcaption class="mb-2 text-xs text-muted-foreground">Now ({props.d.overridden ? `v${props.d.version}` : "default"})</figcaption>
          <Show when={props.d.overridden || it().file} fallback={<p class="text-xs text-muted-foreground">The built-in mark (part of the app).</p>}>
            <img src={src(props.d.overridden ? props.d.version : "default")} alt={`${it().label} now`} class="max-h-40 rounded-lg bg-muted object-contain" data-testid="image-now" /></Show></figure>
        <figure class="rounded-2xl border p-3"><figcaption class="mb-2 text-xs text-muted-foreground">Default</figcaption>
          <Show when={it().file} fallback={<p class="text-xs text-muted-foreground">The built-in mark (part of the app).</p>}>
            <img src={src("default")} alt={`${it().label} default`} class="max-h-40 rounded-lg bg-muted object-contain" /></Show></figure>
        <figure class="rounded-2xl border p-3"><figcaption class="mb-2 text-xs text-muted-foreground">New</figcaption>
          <Show when={local()} fallback={<p class="text-xs text-muted-foreground">Choose a file to see it here before uploading.</p>}>
            <img src={local()!} alt="The chosen file" class="max-h-40 rounded-lg bg-muted object-contain" /></Show></figure>
      </div>
      <p class="text-xs text-muted-foreground">Needs: {rules()}. Checked again on upload.</p>
      <div class="flex flex-wrap items-end gap-2">
        <label class="flex flex-col gap-1 text-xs"><span class="font-medium">Image file</span>
          <input type="file" aria-label="Image file" accept={(rule().formats ?? []).map((f: string) => (f === "svg" ? "image/svg+xml" : `image/${f}`)).join(",")}
            onChange={(e) => choose(e.currentTarget.files?.[0] ?? null)} class="text-xs" /></label>
        <Reason value={reason()} onInput={setReason} />
        <Button size="sm" disabled={!file() || busy() || reason().trim().length < 3 || !props.d.storage} onClick={upload}><Upload class="h-4 w-4" />Upload as a new version</Button>
        <Show when={props.d.overridden}>
          <Show when={armed()} fallback={<Button size="sm" variant="outline" disabled={reason().trim().length < 3} onClick={() => setArmed(true)}><RotateCcw class="h-4 w-4" />Reset to default</Button>}>
            <Button size="sm" variant="destructive" onClick={reset}>Reset to the default now?</Button>
            <Button size="sm" variant="ghost" onClick={() => setArmed(false)}>Keep it</Button></Show>
        </Show>
      </div>
      <Show when={note()}>{(n) => <p role="status" data-testid="content-note" class={`text-xs ${n().ok ? "text-ok" : "text-bad"}`}>{n().text}</p>}</Show>
    </div>
  );
}

/** Every version, newest first: who, when, why; compare any two (text) and restore any one. */
function Versions(props: { d: any; changed: (d: any) => void }) {
  const it = () => props.d.item;
  const [from, setFrom] = createSignal<string>(() => (it().kind === "markdown" ? "current" : "default"));   // pages have no text default
  const [to, setTo] = createSignal<string>("current");
  const [cmp, setCmp] = createSignal<any>(null);
  const [err, setErr] = createSignal("");
  const [restoring, setRestoring] = createSignal<number | null>(null);
  const [reason, setReason] = createSignal("");
  const compare = async (a = from(), b = to()) => {
    setFrom(a); setTo(b); setErr("");
    try { setCmp(await get(`/api/v1/admin/content/${it().key}/diff`, { from: a, to: b })); } catch (e) { setErr(errText(e)); setCmp(null); }
  };
  const restore = async (v: number) => {
    setErr("");
    try { props.changed(await post(`/api/v1/admin/content/${it().key}/revert`, { version: v, reason: reason() })); setRestoring(null); setReason(""); setCmp(null); }
    catch (e) { setErr(errText(e)); }
  };
  const options = () => [...(it().kind === "markdown" ? [] : [["default", "Default (repository)"]]), ["current", "Now on the site"],
    ...props.d.history.filter((v: any) => v.action !== "reset").map((v: any) => [String(v.version), `v${v.version} · ${ACTION[v.action]} ${when(v.at)}`])];
  return (
    <section class="space-y-2 border-t pt-4" data-testid="content-history">
      <div class="flex items-center gap-2 font-semibold"><History class="h-4 w-4" />History</div>
      <Show when={props.d.history.length} fallback={<p class="text-xs text-muted-foreground">No changes yet: the site uses the default.</p>}>
        <div class="divide-y rounded-2xl border text-xs">
          <For each={props.d.history}>{(v: any) => (
            <div class="flex flex-wrap items-center gap-2 px-3 py-2" data-testid={`content-version-${v.version}`}>
              <b class="tabular-nums">v{v.version}</b>
              <span class="min-w-0 flex-1">{ACTION[v.action] ?? v.action}{v.revert_of ? ` (v${v.revert_of})` : ""} by {v.author ?? "an administrator"}, {when(v.at)}: <i>{v.reason}</i>
                <span class="text-muted-foreground">{v.bytes ? ` · ${kb(v.bytes)}` : ""}{v.width ? ` · ${v.width} × ${v.height}` : ""}</span></span>
              <Show when={it().kind === "image" && v.action !== "reset"}><img src={`/api/v1/admin/content/${it().key}/file?v=${v.version}`} alt={`Version ${v.version}`} class="h-8 w-8 rounded bg-muted object-contain" /></Show>
              <Show when={it().kind !== "image" && v.action !== "reset"}><Button size="sm" variant="ghost" onClick={() => compare(String(v.version), "current")}>Compare with now</Button></Show>
              <Show when={v.action !== "reset" && !(props.d.overridden && props.d.history[0].sha256 === v.sha256)}>
                <Show when={restoring() === v.version} fallback={<Button size="sm" variant="outline" onClick={() => { setRestoring(v.version); setErr(""); }}>Restore</Button>}>
                  <input aria-label={`Reason to restore version ${v.version}`} class="w-56 rounded-full border bg-card px-3 py-1" placeholder="Why restore it?" value={reason()} onInput={(e) => setReason(e.currentTarget.value)} />
                  <Button size="sm" disabled={reason().trim().length < 3} onClick={() => restore(v.version)}>Restore v{v.version} now</Button>
                  <Button size="sm" variant="ghost" onClick={() => setRestoring(null)}>Cancel</Button></Show>
              </Show>
            </div>)}</For>
        </div>
      </Show>
      <Show when={it().kind !== "image" && props.d.history.length}>
        <div class="flex flex-wrap items-center gap-2 text-xs">
          <span>Compare</span>
          <select aria-label="Compare from" class="rounded-full border bg-card px-2 py-1" value={from()} onChange={(e) => setFrom(e.currentTarget.value)}>
            <For each={options()}>{([v, l]: any) => <option value={v}>{l}</option>}</For></select>
          <span>with</span>
          <select aria-label="Compare with" class="rounded-full border bg-card px-2 py-1" value={to()} onChange={(e) => setTo(e.currentTarget.value)}>
            <For each={options()}>{([v, l]: any) => <option value={v}>{l}</option>}</For></select>
          <Button size="sm" variant="outline" onClick={() => compare()}>Show changes</Button>
        </div>
      </Show>
      <Show when={err()}><p role="alert" class="text-xs text-bad">{err()}</p></Show>
      <Show when={cmp()}>{(c) => (
        <div class="rounded-2xl border" data-testid="content-diff">
          <div class="border-b px-3 py-1.5 text-xs text-muted-foreground"><span class="text-ok">+{c().added}</span> <span class="text-bad">−{c().removed}</span> lines</div>
          <Show when={c().hunks.length} fallback={<p class="px-3 py-2 text-xs text-muted-foreground">No differences.</p>}>
            <div class="max-h-96 overflow-auto font-mono text-[12px] leading-snug">
              <For each={c().hunks}>{(h: any) => (<>
                <div class="bg-muted px-3 py-0.5 text-muted-foreground">@@ line {h.a_start} → {h.b_start}</div>
                <For each={h.lines}>{(l: any) => (
                  <div class={`whitespace-pre-wrap break-all px-3 ${l.op === "+" ? "bg-ok/10 text-ok" : l.op === "-" ? "bg-bad/10 text-bad" : ""}`}>{l.op} {l.text}</div>)}</For>
              </>)}</For>
            </div>
          </Show>
        </div>)}</Show>
    </section>
  );
}
