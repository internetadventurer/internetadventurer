/**
 * Server state for check-ins, circles, federation and privacy: one set of query keys, and one mutation helper that
 * refreshes everything a change touches (a circle change refreshes the circles list, that circle and the privacy
 * center together), so no page shows a stale audience.
 */
import { useMutation, useQueryClient } from "@tanstack/solid-query";
import { createSignal } from "solid-js";
import { errText } from "~/lib/api";

export const qk = {
  circles: ["circles"] as const,
  circle: (id: string) => ["circle", id] as const,
  audience: ["checkin-audience"] as const,
  feed: ["circle-feed"] as const,
  mine: ["checkin-mine"] as const,
  federation: ["federation"] as const,
  privacy: ["privacy"] as const,
  place: (id: string) => ["my-place", id] as const,
  categories: ["place-categories"] as const,
};

/** What each kind of change makes stale. */
const INVALIDATES = {
  circle: [qk.circles, ["circle"], qk.privacy, qk.audience],
  people: [qk.circles, ["circle"], qk.privacy],
  checkin: [qk.mine, qk.feed, ["circle"], qk.privacy, qk.audience],
  federation: [qk.federation, qk.circles, ["circle"], qk.privacy],
  place: [["my-place"], qk.mine],
  privacy: [qk.privacy],
  journeys: [["my-journeys"], ["my-journey"], ["editorial"]],
} as const;
export type Touches = keyof typeof INVALIDATES;

/**
 * Run a change, say what happened (a polite status line) or what went wrong (an alert), and refresh what it touched.
 *   const a = act("circle"); a.run(() => patch(...), "Renamed.");  then a.note() / a.err() in the page
 */
export function act(touches: Touches) {
  const qc = useQueryClient();
  const [note, setNote] = createSignal(""), [err, setErr] = createSignal("");
  const m = useMutation(() => ({
    mutationFn: async (x: { fn: () => Promise<any>; ok?: string | ((r: any) => string) }) => ({ r: await x.fn(), ok: x.ok }),
    onSuccess: ({ r, ok }) => {
      setErr(""); setNote(typeof ok === "function" ? ok(r) : ok ?? "");
      for (const key of INVALIDATES[touches]) void qc.invalidateQueries({ queryKey: key as unknown as string[] });
    },
    onError: (e) => { setNote(""); setErr(errText(e)); },
  }));
  return {
    run: (fn: () => Promise<any>, ok?: string | ((r: any) => string)) => m.mutate({ fn, ok }),
    pending: () => m.isPending, note, err, clear: () => { setNote(""); setErr(""); },
  };
}
