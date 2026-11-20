/**
 * Admin › Docs: the repository's guides and runbooks, grouped, searchable and readable in place (server:
 * features/docs.ts). GuideLink is the small "Guide" link each admin section shows, pointing at the doc behind it.
 */
import { useQuery } from "@tanstack/solid-query";
import { createEffect, createSignal, For, Show } from "solid-js";
import { Link, useNavigate, useSearch } from "@tanstack/solid-router";
import { BookOpen } from "@lucide/solid";
import { errText, get } from "~/lib/api";
import { Card, CardContent } from "~/components/ui/card";
import { Input } from "~/components/ui/input";

type Listing = { docs: { path: string; title: string; group: string; words: number }[]; groups: string[]; guides: Record<string, { doc: string; anchor?: string; label: string }> };
const useDocs = () => useQuery(() => ({ queryKey: ["admin-docs"], queryFn: () => get<Listing>("/api/v1/admin/docs"), staleTime: 3600_000 }));

/** A link from an admin section to the guide that explains it. */
export function GuideLink(props: { section: string }) {
  const q = useDocs();
  const g = () => q.data?.guides[props.section];
  return (
    <Show when={props.section !== "docs" && g()}>
      <Link to="/administration/$tab" params={{ tab: "docs" }} search={{ doc: g()!.doc, at: g()!.anchor } as any} data-testid="admin-guide"
        class="inline-flex items-center gap-1 text-xs text-primary hover:underline"><BookOpen class="h-3.5 w-3.5" />Guide: {g()!.label}</Link>
    </Show>
  );
}

export function DocsPanel() {
  const q = useDocs();
  const search = useSearch({ strict: false }) as () => { doc?: string; at?: string };
  const nav = useNavigate();
  const [term, setTerm] = createSignal("");
  const open = (doc: string, at?: string) => nav({ to: "/administration/$tab", params: { tab: "docs" }, search: { doc, at } as any });
  const current = () => search().doc ?? "README.md";
  const doc = useQuery(() => ({ queryKey: ["admin-doc", current()], queryFn: () => get<{ title: string; markdown: string }>("/api/v1/admin/docs/read", { path: current() }), staleTime: 3600_000 }));
  const hits = useQuery(() => ({ queryKey: ["admin-docs-search", term().trim()], queryFn: () => get<{ hits: any[] }>("/api/v1/admin/docs/search", { q: term().trim() }), enabled: term().trim().length >= 2 }));
  const rendered = useQuery(() => ({ queryKey: ["admin-doc-html", current(), doc.data?.markdown?.length ?? 0], enabled: Boolean(doc.data),
    queryFn: async () => ({ html: (await import("~/lib/markdown")).render(doc.data!.markdown) }), staleTime: Infinity }));
  const html = () => (rendered.status === "success" ? rendered.data.html : "");
  let body: HTMLDivElement | undefined;
  // links between docs stay inside the admin; a heading asked for is scrolled to once the doc is on the page
  const click = (e: MouseEvent) => {
    const a = (e.target as HTMLElement).closest("a");
    const href = a?.getAttribute("href") ?? "";
    if (!a || /^(https?:|mailto:|#)/.test(href) || !/\.md(#|$)/.test(href)) return;
    e.preventDefault();
    const [file, at] = href.split("#");
    const base = current().includes("/") ? current().slice(0, current().lastIndexOf("/") + 1) : "";
    const parts: string[] = [];
    for (const seg of (base + file).split("/")) { if (seg === "..") parts.pop(); else if (seg !== ".") parts.push(seg); }
    open(parts.join("/"), at);
  };
  createEffect(() => [html(), search().at] as const, ([h, at]) => {
    if (!h || !body) return;
    requestAnimationFrame(() => { const el = at ? body!.querySelector(`#${CSS.escape(at)}`) : null; if (el) el.scrollIntoView({ block: "start" }); else body!.scrollIntoView({ block: "start" }); });
  });
  return (
    <div class="grid gap-6 lg:grid-cols-[16rem_minmax(0,1fr)]" data-testid="admin-docs">
      <nav aria-label="Docs" class="min-w-0 space-y-4 text-sm lg:sticky lg:top-20 lg:max-h-[calc(100dvh-6rem)] lg:self-start lg:overflow-y-auto">
        <search><label for="docs-q" class="sr-only">Search the docs</label>
          <Input id="docs-q" type="search" placeholder="Search the docs" value={term()} onInput={(e) => setTerm(e.currentTarget.value)} autocomplete="off" spellcheck={false} /></search>
        <Show when={term().trim().length >= 2} fallback={
          <For each={q.data?.groups ?? []}>{(g) => (
            <Show when={q.data!.docs.some((d) => d.group === g)}>
              <div><div class="mb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{g}</div>
                <ul><For each={q.data!.docs.filter((d) => d.group === g)}>{(d) => (
                  <li><button type="button" aria-current={current() === d.path ? "page" : undefined} onClick={() => open(d.path)}
                    class={`w-full rounded-lg px-2 py-1 text-left hover:bg-muted ${current() === d.path ? "bg-muted font-medium" : ""}`}>{d.title}</button></li>)}</For></ul></div>
            </Show>)}</For>}>
          <div role="status" class="text-xs text-muted-foreground">{hits.data ? `${hits.data.hits.length} line${hits.data.hits.length === 1 ? "" : "s"} found` : "Searching…"}</div>
          <ul class="space-y-2" data-testid="docs-hits"><For each={hits.data?.hits ?? []}>{(h) => (
            <li><button type="button" class="w-full rounded-lg px-2 py-1 text-left hover:bg-muted" onClick={() => { open(h.path); setTerm(""); }}>
              <span class="block text-xs font-medium">{h.title} › {h.heading}</span><span class="block text-xs text-muted-foreground">{h.line}</span></button></li>)}</For></ul>
        </Show>
      </nav>
      <Card class="min-w-0"><CardContent class="pt-5">
        <Show when={doc.error}><p role="alert" class="text-sm text-destructive">{errText(doc.error)}</p></Show>
        <div ref={body} class="md-content max-w-none text-sm" onClick={click} innerHTML={html() ?? ""} data-testid="doc-body" />
      </CardContent></Card>
    </div>
  );
}
