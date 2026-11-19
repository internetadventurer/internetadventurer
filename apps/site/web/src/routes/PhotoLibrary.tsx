/**
 * /photos: every photo of yours in one place, by year, kind or source: your Foursquare photos and the Immich,
 * PhotoPrism or uploaded libraries you linked. Each shows where and when it was taken, what kind of scene it is (from
 * the place, from you, or from an AI label you asked for) and where it came from. People are never identified.
 */
import { useQuery } from "@tanstack/solid-query";
import { Link } from "@tanstack/solid-router";
import { createSignal, For, Show } from "solid-js";
import { Sparkles } from "@lucide/solid";
import { get, post, put } from "~/lib/api";
import { Card, CardContent } from "~/components/ui/card";
import { Button } from "~/components/ui/button";
import { Skeleton } from "~/components/ui/skeleton";
import { PageHeader } from "~/components/Stat";
import { act } from "~/features/social/api";
import { Outcome, pill } from "~/features/social/people";

const BY: Record<string, string> = { rules: "from the place", you: "your label", ai: "AI label" };

export default function PhotoLibrary() {
  const [filter, setFilter] = createSignal<{ year?: number; kind?: string; source?: string; unlabelled?: boolean }>({});
  const q = useQuery(() => ({ queryKey: ["library", filter()], queryFn: () => get("/api/v1/library", { ...filter(), unlabelled: filter().unlabelled ? 1 : undefined }) }));
  const a = act("privacy");
  const d = () => q.data;
  const pct = () => (d()?.total ? Math.round((100 * d().classified) / d().total) : 0);
  const relabel = (key: string, kind: string) => a.run(async () => { await put("/api/v1/library/label", { key, kind: kind || null }); await q.refetch(); }, kind ? `Labelled ${kind}.` : "Back to the place's kind.");
  const unlabelled = () => d()?.kinds.find((k: any) => k.kind === "unlabelled")?.photos ?? 0;
  return (
    <>
      <PageHeader title={<>Photo <span class="vibrant-text">library</span></>}
        subtitle="Every photo of yours, with where and when it was taken, what kind of scene it is, and where it came from. Only you see this page." />
      <div class="mb-4"><Outcome note={a.note()} err={a.err()} /></div>
      <Show when={d()} fallback={<Skeleton class="h-96" />}>
        <Show when={d().total} fallback={<Card class="p-6 text-sm">No photos yet. They arrive with your Foursquare history, or link Immich or PhotoPrism, or upload, in <Link to="/account" class="text-primary hover:underline">Account</Link>.</Card>}>
          <p class="mb-3 text-sm text-muted-foreground" data-testid="library-summary">{d().total.toLocaleString("en-US")} photos · {pct()}% have a place, a date and a kind · every one with its source</p>
          <div class="mb-4 flex flex-wrap items-center gap-1.5" role="group" aria-label="Show">
            <For each={d().years}>{(y: any) => <button type="button" class={pill(d().year === y.year)} aria-pressed={d().year === y.year ? "true" : "false"} onClick={() => setFilter({ year: y.year })}>{y.year} <span class="opacity-70">{y.photos}</span></button>}</For>
            <label class="ml-2 text-xs">Kind <select class="ml-1 rounded-full border bg-card px-2 py-1 text-xs" value={filter().kind ?? ""} onChange={(e) => setFilter(e.currentTarget.value ? { kind: e.currentTarget.value } : {})}>
              <option value="">any</option><For each={d().all_kinds}>{(k: string) => <option value={k}>{k}</option>}</For></select></label>
            <label class="text-xs">Source <select class="ml-1 rounded-full border bg-card px-2 py-1 text-xs" value={filter().source ?? ""} onChange={(e) => setFilter(e.currentTarget.value ? { source: e.currentTarget.value } : {})}>
              <option value="">any</option><For each={d().sources}>{(s: any) => <option value={s.source}>{s.source}</option>}</For></select></label>
            <Show when={unlabelled()}><button type="button" class={pill(Boolean(filter().unlabelled))} aria-pressed={filter().unlabelled ? "true" : "false"} onClick={() => setFilter({ unlabelled: !filter().unlabelled })}>Unlabelled {unlabelled()}</button></Show>
            <Show when={d().ai.available && unlabelled()}>
              <Button size="sm" variant="outline" class="ml-auto" disabled={a.pending()} onClick={() => a.run(async () => { const r = await post("/api/v1/library/ai-label", {}); await q.refetch(); return r; },
                (r: any) => r.labelled ? `Labelled ${r.labelled} with AI.` : r.unavailable ? "AI couldn't see those photos right now." : "Nothing to label.")}>
                <Sparkles class="h-3.5 w-3.5" />Label 12 with AI</Button></Show>
          </div>
          <Card><CardContent class="pt-5">
            <ul class="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5" data-testid="library-grid">
              <For each={d().photos}>{(p: any) => <li class="space-y-1 text-xs">
                <Show when={p.thumb} fallback={<div class="flex aspect-square items-center justify-center rounded-xl bg-muted text-muted-foreground">No preview</div>}>
                  <img src={p.thumb} alt={`${p.kind ?? "Photo"}${p.place ? ` at ${p.place}` : p.city ? ` in ${p.city}` : ""}, ${p.date}`} loading="lazy" width="200" height="200" class="aspect-square w-full rounded-xl object-cover" /></Show>
                <p class="truncate font-medium">{p.place ?? p.city ?? "Somewhere"}</p>
                <p class="text-muted-foreground">{p.date} · {p.source_label}</p>
                <label class="flex items-center gap-1"><span class="sr-only">Kind of scene</span>
                  <select class="w-full rounded-full border bg-card px-2 py-0.5" value={p.kind ?? ""} onChange={(e) => relabel(p.key, e.currentTarget.value)}>
                    <option value="">{p.kind_by === "you" || p.kind_by === "ai" ? "back to the place's kind" : "unlabelled"}</option>
                    <For each={d().all_kinds}>{(k: string) => <option value={k}>{k}</option>}</For></select></label>
                <Show when={p.kind_by}><p class="text-muted-foreground">{BY[p.kind_by]}</p></Show>
              </li>}</For>
            </ul>
          </CardContent></Card>
        </Show>
      </Show>
    </>
  );
}
