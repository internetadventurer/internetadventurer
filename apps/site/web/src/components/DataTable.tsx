import { createMemo, createSignal, For, Show } from "solid-js";
import type { JSX } from "@solidjs/web";
import {
  constructTable, createFilteredRowModel, createSortedRowModel, filterFns, globalFilteringFeature, rowSortingFeature,
  sortFns, tableFeatures, columnFilteringFeature, columnVisibilityFeature,
  type ColumnDef, type RowData, type SortingState,
} from "@tanstack/table-core";
import { renderPhaseReactivity } from "@tanstack/table-core/reactivity";
import { createAtom, batch } from "@tanstack/store";
import { Table, THead, TBody, TR, TH, TD } from "./ui/table";
import { Input } from "./ui/input";
import { cn } from "~/lib/utils";

/*
 * TanStack Table v9 has no Solid 2 adapter yet (@tanstack/solid-table targets Solid 1), so we drive the
 * framework-agnostic core directly: table state lives in Solid 2 signals and the table instance is a memo
 * rebuilt when data, columns, sorting or the filter change. Rendering = plain Solid JSX.
 */
export const features = tableFeatures({
  coreReactivityFeature: renderPhaseReactivity({ createAtom, batch }),
  rowSortingFeature, columnFilteringFeature, globalFilteringFeature, columnVisibilityFeature,
  sortedRowModel: createSortedRowModel(), filteredRowModel: createFilteredRowModel(), sortFns, filterFns,
});
export type Col<T extends RowData = any> = ColumnDef<typeof features, T, any>;

/** Render a header/cell template: string, or function of the table context. */
const render = (tpl: any, ctx: any): JSX.Element => (typeof tpl === "function" ? tpl(ctx) : tpl);

export function DataTable<T extends RowData>(props: { data: T[]; columns: Col<T>[]; search?: boolean; page?: number;
  maxHeight?: number; toolbar?: JSX.Element; initialSort?: SortingState; class?: string; onRowClick?: (row: T) => void }) {
  const [sorting, setSorting] = createSignal<SortingState>(props.initialSort ?? []);
  const [filter, setFilter] = createSignal("");
  const [shown, setShown] = createSignal(props.page ?? 100);
  const table = createMemo(() => constructTable({
    features,
    data: (props.data ?? []) as T[],
    columns: props.columns as any,
    state: { sorting: sorting(), globalFilter: filter() },
    onSortingChange: (u: any) => setSorting(typeof u === "function" ? u(sorting()) : u),
    onGlobalFilterChange: (u: any) => setFilter(typeof u === "function" ? u(filter()) : u),
  } as any));
  const rows = createMemo(() => table().getRowModel().rows);
  return (
    <div class={props.class}>
      <Show when={props.search !== false || props.toolbar}>
        <div class="mb-3 flex flex-wrap items-center gap-2">
          <Show when={props.search !== false}><Input placeholder="Quick search…" value={filter()} onInput={(e) => setFilter(e.currentTarget.value)} class="max-w-60" /></Show>
          {props.toolbar}
          <span class="ml-auto text-xs text-muted-foreground tabular-nums">{rows().length.toLocaleString()} rows</span>
        </div>
      </Show>
      <div class="scrollbar-thin overflow-auto rounded-xl" style={{ "max-height": props.maxHeight ? `${props.maxHeight}px` : undefined }}>
        <Table>
          <THead>
            <For each={table().getHeaderGroups()}>{(hg) => (
              <tr><For each={hg.headers}>{(h) => (
                <TH class={cn(h.column.getCanSort() && "cursor-pointer select-none hover:text-foreground", (h.column.columnDef.meta as any)?.class)}
                  onClick={h.column.getToggleSortingHandler()}>
                  {render(h.column.columnDef.header, h.getContext())}
                  {({ asc: " ↑", desc: " ↓" } as Record<string, string>)[h.column.getIsSorted() as string] ?? ""}
                </TH>
              )}</For></tr>
            )}</For>
          </THead>
          <TBody>
            <For each={rows().slice(0, shown())}>{(r) => (
              <TR class={props.onRowClick ? "cursor-pointer" : undefined} onClick={() => props.onRowClick?.(r.original as T)}>
                <For each={r.getVisibleCells()}>{(cell) => (
                  <TD class={(cell.column.columnDef.meta as any)?.class}>{render(cell.column.columnDef.cell, cell.getContext())}</TD>
                )}</For></TR>
            )}</For>
          </TBody>
        </Table>
        <Show when={!rows().length}><div class="p-6 text-center text-sm text-muted-foreground">Nothing here.</div></Show>
      </div>
      <Show when={rows().length > shown()}>
        <button class="mt-2 w-full rounded-full py-2 text-xs text-muted-foreground hover:bg-muted" onClick={() => setShown(shown() + (props.page ?? 100) * 2)}>
          Show more ({(rows().length - shown()).toLocaleString()} left)
        </button>
      </Show>
    </div>
  );
}
