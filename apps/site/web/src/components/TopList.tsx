/**
 * @purpose One way to show a ranked list everywhere: the top 10 at a glance, then the top 100, then 100 more at a time up
 *   to the top 2,000, the most any screen shows (the full list is in the member's export).
 * @why Lists used to stop at 3, 5 or 50. People with long histories want to go deep without the page paying for it up
 *   front: the first 10 come with the page, the rest only when asked for (GET /api/v1/top/:kind, features/toplists.ts).
 */
import { createSignal, Show } from "solid-js";
import { Link } from "@tanstack/solid-router";
import { errText, get } from "~/lib/api";
import { DataTable, type Col } from "~/components/DataTable";
import { Button } from "~/components/ui/button";
import { n } from "~/lib/utils";

const TOP_MAX = 2000;

export function TopList(props: { kind: string; initial: any[]; columns: Col[]; label: string; maxHeight?: number }) {
  const [rows, setRows] = createSignal<any[]>(props.initial.slice(0, 10));
  const [more, setMore] = createSignal(props.initial.length >= 10);
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal("");
  const load = async (count: number) => {
    setBusy(true); setError("");
    try {
      const r = await get(`/api/v1/top/${props.kind}`, { offset: rows().length, limit: count });
      setRows([...rows(), ...r.rows]); setMore(Boolean(r.more));
    } catch (e) { setError(errText(e)); } finally { setBusy(false); }
  };
  const next = () => (rows().length < 100 ? 100 - rows().length : 100);
  return (
    <div data-testid={`top-${props.kind}`}>
      <DataTable data={rows()} columns={props.columns} maxHeight={props.maxHeight ?? 560} search={false} />
      <div class="mt-3 flex flex-wrap items-center gap-3 text-sm">
        <Show when={more() && rows().length < TOP_MAX}>
          <Button variant="outline" size="sm" disabled={busy()} onClick={() => load(next())}>
            {busy() ? "Loading…" : rows().length < 100 ? `Show the top 100 ${props.label}` : `Show the next 100 (to ${n(Math.min(TOP_MAX, rows().length + 100))})`}
          </Button>
        </Show>
        <span class="text-muted">Showing {n(rows().length)}{rows().length >= TOP_MAX ? ", the most we show here" : ""}.</span>
        <Show when={rows().length >= TOP_MAX}>
          <Link to="/account" hash="archive" class="text-sky-ink underline">The full list is in your export</Link>
        </Show>
        <Show when={error()}><span role="alert" class="text-danger">{error()}</span></Show>
      </div>
    </div>
  );
}
