/**
 * /check-in: three steps, one at a time. The place (near you first, or a new one), a note and who you were with, and who
 * sees it (just you unless you choose; your last choice when you asked us to remember it). The draft survives a reload
 * or a detour. Below, your recent check-ins made here, with where each person you added stands.
 */
import { useQuery, useQueryClient } from "@tanstack/solid-query";
import { Link } from "@tanstack/solid-router";
import { createEffect, createSignal, For, Show } from "solid-js";
import { MapPin } from "@lucide/solid";
import { del, errText, get, post, put } from "~/lib/api";
import { Card, CardContent } from "~/components/ui/card";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { PageHeader } from "~/components/Stat";
import { qk } from "~/features/social/api";
import { describe, JUST_YOU, sameAudience, shareable, type Audience } from "~/features/social/audience";
import { AudiencePicker } from "~/features/social/AudiencePicker";
import { useFederation } from "~/features/social/federation";
import { PlaceFinder, type Picked } from "~/features/places/PlaceFinder";
import { WithPicker, type WithWhom } from "~/features/social/Together";
import { date } from "~/lib/utils";
import { PlaceEditor } from "~/features/places/PlaceEditor";
import type { Draft, Where } from "~/features/places/api";

type Step = "place" | "note" | "audience" | "done";
const STEPS: { id: Exclude<Step, "done">; label: string }[] = [{ id: "place", label: "Place" }, { id: "note", label: "Note and company" }, { id: "audience", label: "Who sees it" }];
const KEY = "ia-checkin-draft";
type Saved = { pick: Picked | null; note: string; audience: Audience | null; here: Where; with?: WithWhom[] };
const load = (): Saved | null => { try { return JSON.parse(sessionStorage.getItem(KEY) ?? "null"); } catch { return null; } };
const keep = (s: Saved) => { try { sessionStorage.setItem(KEY, JSON.stringify(s)); } catch { /* private mode */ } };
const forget = () => { try { sessionStorage.removeItem(KEY); } catch { /* private mode */ } };

export default function CheckInPage() {
  const qc = useQueryClient();
  const fed = useFederation();
  const circlesQ = useQuery(() => ({ queryKey: qk.circles, queryFn: () => get("/api/v1/circles") }));
  const audQ = useQuery(() => ({ queryKey: qk.audience, queryFn: () => get<Audience & { remembered: boolean }>("/api/v1/checkin/audience") }));
  const saved = load();
  const [step, setStep] = createSignal<Step>(saved?.pick ? "note" : "place");
  const [here, setHere] = createSignal<Where>(saved?.here ?? null);
  const [pick, setPick] = createSignal<Picked | null>(saved?.pick ?? null);
  const [editing, setEditing] = createSignal<Draft | null>(null);
  const [note, setNote] = createSignal(saved?.note ?? "");
  const [company, setCompany] = createSignal<WithWhom[]>(saved?.with ?? []);
  const [chosen, setChosen] = createSignal<Audience | null>(saved?.audience ?? null);
  const [remember, setRemember] = createSignal<boolean | null>(null);
  const [busy, setBusy] = createSignal(false), [fail, setFail] = createSignal(""), [done, setDone] = createSignal<any>(null);
  const audience = () => chosen() ?? (audQ.data ? { circles: audQ.data.circles, public: audQ.data.public } : JUST_YOU);
  const remembering = () => remember() ?? Boolean(audQ.data?.remembered);
  const circles = () => shareable((circlesQ.data?.circles ?? []).map((c: any) => ({ id: c.id, name: c.name, kind: c.kind, people: c.members?.length ?? 0 })));
  createEffect(() => [pick(), note(), chosen(), here(), company()] as const, ([p, n, a, h, w]) => { if (step() !== "done") keep({ pick: p, note: n, audience: a, here: h, with: w }); });

  // each step's heading takes focus when it opens, so the next thing read is where you are
  const heads: Record<string, HTMLHeadingElement | undefined> = {};
  createEffect(() => [step(), editing()] as const, ([s]) => { requestAnimationFrame(() => heads[s]?.focus()); });

  const chose = (p: Picked) => { setPick(p); setEditing(null); setStep("note"); };
  const submit = async (e: SubmitEvent) => {
    e.preventDefault();
    const p = pick();
    if (!p) return setStep("place");
    setBusy(true); setFail("");
    try {
      const a = audience();
      const r = await post("/api/v1/checkin", { venue_id: p.venue_id, place_id: p.place_id, note: note().trim(), circles: a.circles,
        public: fed.enabled() && a.public, tz: -new Date().getTimezoneOffset(),
        with: company().map((w) => (w.member_id ? { member_id: w.member_id } : { name: w.name })) });
      if (remembering()) { if (!audQ.data?.remembered || !sameAudience(a, audQ.data)) await put("/api/v1/checkin/audience", a); }
      else if (audQ.data?.remembered) await put("/api/v1/checkin/audience", { forget: true });
      setDone({ ...r, said: describe(a, circles(), fed.enabled()) });
      setStep("done"); forget();
      for (const k of [qk.mine, qk.feed, qk.audience, qk.privacy, ["circle"]]) void qc.invalidateQueries({ queryKey: k as string[] });
    } catch (er) { setFail(errText(er)); } finally { setBusy(false); }
  };
  const again = () => { setPick(null); setNote(""); setCompany([]); setChosen(null); setRemember(null); setDone(null); setStep("place"); };
  const stepIndex = () => STEPS.findIndex((s) => s.id === step());

  return (
    <div class="mx-auto max-w-2xl">
      <PageHeader title={<>Check <span class="vibrant-text">in</span></>} subtitle="It joins your own history. Nobody else sees it unless you choose who." />
      <Show when={step() !== "done"}>
        <ol class="mb-4 flex gap-2 text-xs" aria-label="Steps">
          <For each={STEPS}>{(s, i) => <li aria-current={step() === s.id ? "step" : undefined}
            class={`flex items-center gap-1.5 rounded-full px-3 py-1 ${step() === s.id ? "bg-primary text-primary-foreground" : i() < stepIndex() ? "bg-muted" : "text-muted-foreground ring-1 ring-border"}`}>
            <span aria-hidden="true">{i() + 1}</span>{s.label}</li>}</For>
        </ol>
      </Show>
      <Card data-testid="checkin"><CardContent class="space-y-4 pt-5">
        <section hidden={step() !== "place"} aria-labelledby="ci-place">
          <h2 id="ci-place" ref={(el) => (heads.place = el)} tabindex="-1" class="mb-3 text-base font-semibold">Where are you?</h2>
          <Show when={editing()} fallback={<PlaceFinder here={here()} onHere={setHere} onPick={chose} onEdit={setEditing} />}>
            {(d) => <PlaceEditor draft={d()} here={here()} submit="Add place and continue" onCancel={() => setEditing(null)}
              onSaved={(r) => chose({ venue_id: r.id, name: r.name })} />}
          </Show>
        </section>

        <Show when={pick()}>{(p) => <Show when={step() === "note" || step() === "audience"}>
          <p class="flex flex-wrap items-center gap-1.5 text-sm"><MapPin class="h-4 w-4" /><b>{p().name}</b>
            <Show when={p().sub}><span class="text-muted-foreground">· {p().sub}</span></Show>
            <button type="button" class="ml-1 text-xs text-primary hover:underline" onClick={() => setStep("place")}>Change place</button></p>
        </Show>}</Show>

        <form hidden={step() !== "note"} aria-labelledby="ci-note" class="space-y-3" onSubmit={(e) => { e.preventDefault(); setStep("audience"); }}>
          <h2 id="ci-note" ref={(el) => (heads.note = el)} tabindex="-1" class="text-base font-semibold">Anything to remember?</h2>
          <div><label for="ci-note-text" class="mb-1 block text-xs font-medium">Note <span class="font-normal text-muted-foreground">(optional)</span></label>
            <Input id="ci-note-text" value={note()} maxlength={280} onInput={(e) => setNote(e.currentTarget.value)} placeholder="Boats at sunset" enterkeyhint="next" /></div>
          <WithPicker value={company()} onChange={setCompany} />
          <div class="flex gap-2"><Button type="submit">Next</Button><Button type="button" variant="ghost" onClick={() => setStep("place")}>Back</Button></div>
        </form>

        <form hidden={step() !== "audience"} aria-labelledby="ci-aud" class="space-y-4" onSubmit={submit}>
          <h2 id="ci-aud" ref={(el) => (heads.audience = el)} tabindex="-1" class="text-base font-semibold">Who sees it?</h2>
          <AudiencePicker circles={circles()} value={audience()} onChange={setChosen} fedOn={fed.enabled()}
            remember={remembering()} onRemember={setRemember} />
          <div class="flex gap-2">
            <Button type="submit" disabled={busy()}>{busy() ? "Checking in…" : "Check in"}</Button>
            <Button type="button" variant="ghost" onClick={() => setStep("note")}>Back</Button>
          </div>
          <Show when={fail()}><p role="alert" class="text-sm text-bad">{fail()}</p></Show>
        </form>

        <Show when={step() === "done" && done()}>{(r) => <section aria-labelledby="ci-done" class="space-y-3">
          <h2 id="ci-done" ref={(el) => (heads.done = el)} tabindex="-1" class="text-base font-semibold">You're checked in</h2>
          <p role="status" class="rounded-xl bg-muted px-3 py-2 text-sm">Checked in at {r().place.name}{r().said === "Just you" ? ", just for you" : `, shared with ${r().said}`}{r().federated ? ` (sent to ${r().federated} on other servers)` : ""}.
            {r().with?.pending ? ` ${r().with.pending} ${r().with.pending === 1 ? "person was" : "people were"} asked to confirm they were there.` : ""}</p>
          <div class="flex flex-wrap gap-2">
            <Button type="button" onClick={again}>Check in again</Button>
            <Link to="/my-places/$id" params={{ id: r().place.id }} class="inline-flex h-9 items-center rounded-full px-4 text-sm ring-1 ring-border hover:bg-muted">See or edit the place</Link>
            <Link to="/circles" class="inline-flex h-9 items-center rounded-full px-4 text-sm hover:bg-muted">Your circles</Link>
          </div>
        </section>}</Show>
      </CardContent></Card>
      <RecentMine />
    </div>
  );
}

const STATE: Record<string, string> = { pending: "asked", approved: "with you", "not added": "not added" };

/** Your recent check-ins made here: who saw each, and who you were with (and where each stands). */
function RecentMine() {
  const q = useQuery(() => ({ queryKey: qk.mine, queryFn: () => get<{ checkins: any[] }>("/api/v1/checkin/mine") }));
  const qc = useQueryClient();
  const [msg, setMsg] = createSignal("");
  const takeOff = async (t: any) => {
    try { await del(`/api/v1/checkin/with-you/${t.id}`); setMsg(`${t.name} is off that check-in.`); void qc.invalidateQueries({ queryKey: qk.mine }); }
    catch (e) { setMsg(errText(e)); }
  };
  return (
    <Show when={q.data?.checkins?.length}>
      <Card class="mt-6" data-testid="checkin-mine"><CardContent class="pt-5 text-sm">
        <h2 class="mb-2 text-base font-semibold">Your recent check-ins here</h2>
        <ul class="divide-y"><For each={q.data!.checkins}>{(c: any) => (
          <li class="py-2"><b>{c.name}</b>{c.city ? `, ${c.city}` : ""} <span class="text-xs text-muted-foreground">· {date(c.at, 16).replace("T", " ")}
            · {c.public ? "public" : c.circles?.length ? c.circles.join(", ") : "just you"}</span>
            <Show when={c.with?.length}>
              <ul class="mt-1 flex flex-wrap gap-1.5 text-xs" aria-label="With">
                <For each={c.with}>{(t: any) => <li class="inline-flex items-center gap-1 rounded-full bg-muted py-0.5 pl-2.5 pr-1">{t.name}
                  <span class="text-muted-foreground">· {t.member ? STATE[t.state] ?? t.state : "name"}</span>
                  <button type="button" class="rounded-full p-0.5 hover:bg-background" aria-label={`Take ${t.name} off this check-in`} onClick={() => takeOff(t)}>×</button></li>}</For>
              </ul>
            </Show></li>)}</For></ul>
        <Show when={msg()}><p role="status" class="mt-2 text-xs text-muted-foreground">{msg()}</p></Show>
      </CardContent></Card>
    </Show>
  );
}
