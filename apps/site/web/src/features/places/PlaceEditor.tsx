/**
 * The inline place editor, for a new place (blank, or started from a search result) and for correcting one of yours.
 * Checked when you leave a field and when you save, each problem beside its field; Save is only disabled while saving.
 * A place's address isn't yours, so autofill is off: the browser would offer your own home address.
 */
import { createSignal, For, Show } from "solid-js";
import { LocateFixed, MapPin } from "@lucide/solid";
import { errText } from "~/lib/api";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { FROM, places, type Draft, type Where } from "./api";
import { PinMap } from "./PinMap";

type Field = "name" | "where" | "cc" | "url";
const WEB = /^(https?:\/\/)?[^\s/.]+(\.[^\s/.]+)+(\/\S*)?$/i;
function problems(d: Draft): Partial<Record<Field, string>> {
  const p: Partial<Record<Field, string>> = {};
  if (!d.name?.trim()) p.name = "Give the place a name.";
  if (d.lat == null || d.lng == null) p.where = "Put the place on the map: tap the map, or use your location.";
  if (d.cc && !/^[A-Za-z]{2}$/.test(d.cc.trim())) p.cc = "The country is a two-letter code, like US or FR.";
  if (d.url && !WEB.test(d.url.trim())) p.url = "The website isn't a web address.";
  return p;
}
const area = "w-full rounded-2xl border bg-card px-3.5 py-2 text-sm outline-none transition focus:border-primary/50 focus:ring-4 focus:ring-ring";
let uid = 0;

export function PlaceEditor(props: { draft: Draft; id?: string; here?: Where; submit?: string; onSaved: (r: { id: string; name: string }) => void; onCancel?: () => void }) {
  const n = ++uid, fid = (f: string) => `pe${n}-${f}`;
  const [d, setD] = createSignal<Draft>({ ...props.draft });
  const [touched, setTouched] = createSignal<Set<Field>>(new Set());
  const [shownErr, setShownErr] = createSignal<Partial<Record<Field, string>>>({});
  const [busy, setBusy] = createSignal(false), [fail, setFail] = createSignal(""), [said, setSaid] = createSignal("");
  const [cats, setCats] = createSignal<{ id: string; name: string }[]>([]), [filled, setFilled] = createSignal("");
  const set = (k: keyof Draft, v: any) => setD({ ...d(), [k]: v === "" ? null : v });
  const check = (only?: Field) => {
    const all = problems(d());
    const keep = only ? new Set([...touched(), only]) : new Set<Field>(["name", "where", "cc", "url"]);
    setTouched(keep);
    const now = Object.fromEntries(Object.entries(all).filter(([k]) => keep.has(k as Field)));
    setShownErr(now);
    if (only && now[only]) setTimeout(() => setSaid(now[only]!), 300);   // one polite announcement, after focus moves on
    return all;
  };
  const err = (f: Field) => shownErr()[f];
  const attrs = (f: Field) => ({ "aria-invalid": err(f) ? "true" as const : "false" as const, "aria-describedby": err(f) ? fid(`${f}-err`) : undefined,
    // leaving for Save: let the submit check everything at once, or the message appearing here would move Save from under the pointer
    onBlur: (e: FocusEvent) => { if ((e.relatedTarget as HTMLElement | null)?.getAttribute("type") !== "submit") check(f); } });
  const move = (lat: number, lng: number) => { setD({ ...d(), lat, lng }); setFilled(""); if (touched().has("where")) check("where"); };
  const locate = () => navigator.geolocation?.getCurrentPosition((p) => move(Math.round(p.coords.latitude * 1e6) / 1e6, Math.round(p.coords.longitude * 1e6) / 1e6),
    () => setFail("Location wasn't shared. Tap the map where the place is."), { enableHighAccuracy: true, timeout: 10_000 });
  const fillFromPin = async () => {
    const x = d();
    if (x.lat == null || x.lng == null) return;
    try {
      const r = await places.reverse(x.lat, x.lng);
      if (!r.place) return setFilled("OpenStreetMap has no address there.");
      setD({ ...d(), address: r.place.address ?? d().address, city: r.place.city ?? d().city, postal_code: r.place.postal_code ?? d().postal_code, cc: r.place.cc ?? d().cc });
      setFilled(`Address filled from OpenStreetMap (${r.credit ?? "ODbL"}). Check it.`);
    } catch (e) { setFilled(errText(e)); }
  };
  const loadCats = async () => { if (!cats().length) try { setCats((await places.categories()).categories); } catch { /* typing still works */ } };
  const onCategory = (v: string) => { const c = cats().find((x) => x.name.toLowerCase() === v.trim().toLowerCase()); setD({ ...d(), category: v || null, category_id: c?.id ?? null }); };
  const save = async (e: SubmitEvent) => {
    e.preventDefault();
    setFail("");
    const p = check();
    const first = (["name", "where", "cc", "url"] as Field[]).find((f) => p[f]);
    // after this change has reached the page (updates are batched), so nothing re-rendered takes focus back
    if (first) { requestAnimationFrame(() => document.getElementById(fid(first === "where" ? "lat" : first))?.focus()); return; }
    setBusy(true);
    try {
      const x = d(), body = { ...x, name: x.name.trim(), cc: x.cc?.trim().toUpperCase() ?? null, url: x.url?.trim() || null };
      if (props.id) { const r: any = await places.edit(props.id, body); props.onSaved({ id: props.id, name: r.place?.name ?? body.name }); }
      else { const r = await places.create(body); props.onSaved({ id: r.id, name: body.name }); }
    } catch (er) { setFail(errText(er)); } finally { setBusy(false); }
  };
  const label = "mb-1 block text-xs font-medium";
  const Err = (p: { f: Field }) => <Show when={err(p.f)}><p id={fid(`${p.f}-err`)} class="mt-1 text-xs text-bad">{err(p.f)}</p></Show>;

  return (
    <form class="space-y-3 text-sm" onSubmit={save} novalidate data-testid="place-editor" aria-labelledby={fid("title")}>
      <h3 id={fid("title")} tabindex="-1" class="font-semibold">{props.id ? "Edit this place" : "A new place"}</h3>
      <Show when={!props.id}><p class="text-xs text-muted-foreground">{FROM[d().source ?? "here"]}</p></Show>
      <div><label for={fid("name")} class={label}>Name</label>
        <Input id={fid("name")} value={d().name ?? ""} maxlength={120} autocomplete="off" required onInput={(e) => set("name", e.currentTarget.value)} {...attrs("name")} /><Err f="name" /></div>
      <div><label for={fid("category")} class={label}>Category <span class="font-normal text-muted-foreground">(optional)</span></label>
        <Input id={fid("category")} list={fid("cats")} value={d().category ?? ""} maxlength={80} autocomplete="off" onFocus={loadCats} onInput={(e) => onCategory(e.currentTarget.value)} />
        <datalist id={fid("cats")}><For each={cats()}>{(c) => <option value={c.name} />}</For></datalist></div>

      <fieldset class="space-y-2">
        <legend class={label}>Where it is</legend>
        <PinMap lat={d().lat} lng={d().lng} onMove={move} />
        <div class="flex flex-wrap items-end gap-2">
          <div><label for={fid("lat")} class="mb-1 block text-[11px] text-muted-foreground">Latitude</label>
            <Input id={fid("lat")} class="w-32" inputmode="decimal" value={d().lat ?? ""} autocomplete="off" {...attrs("where")}
              onChange={(e) => { const v = Number(e.currentTarget.value); setD({ ...d(), lat: e.currentTarget.value && Number.isFinite(v) ? v : null }); }} /></div>
          <div><label for={fid("lng")} class="mb-1 block text-[11px] text-muted-foreground">Longitude</label>
            <Input id={fid("lng")} class="w-32" inputmode="decimal" value={d().lng ?? ""} autocomplete="off" {...attrs("where")}
              onChange={(e) => { const v = Number(e.currentTarget.value); setD({ ...d(), lng: e.currentTarget.value && Number.isFinite(v) ? v : null }); }} /></div>
          <Button type="button" size="sm" variant="outline" onClick={locate}><LocateFixed class="h-3.5 w-3.5" />Where I am</Button>
          <Show when={d().lat != null && d().source !== "google"}>
            <Button type="button" size="sm" variant="outline" onClick={fillFromPin}><MapPin class="h-3.5 w-3.5" />Fill in the address from the pin</Button></Show>
        </div>
        <Err f="where" />
        <Show when={filled()}><p class="text-xs text-muted-foreground">{filled()}</p></Show>
      </fieldset>

      <div><label for={fid("address")} class={label}>Address <span class="font-normal text-muted-foreground">(optional)</span></label>
        <textarea id={fid("address")} rows="2" class={area} maxlength={200} autocomplete="off" value={d().address ?? ""} onInput={(e) => set("address", e.currentTarget.value)} /></div>
      <div class="grid gap-3 sm:grid-cols-3">
        <div><label for={fid("city")} class={label}>City <span class="font-normal text-muted-foreground">(optional)</span></label>
          <Input id={fid("city")} value={d().city ?? ""} maxlength={80} autocomplete="off" onInput={(e) => set("city", e.currentTarget.value)} /></div>
        <div><label for={fid("postal")} class={label}>Postcode <span class="font-normal text-muted-foreground">(optional)</span></label>
          <Input id={fid("postal")} value={d().postal_code ?? ""} maxlength={20} autocomplete="off" onInput={(e) => set("postal_code", e.currentTarget.value)} /></div>
        <div><label for={fid("cc")} class={label}>Country code <span class="font-normal text-muted-foreground">(optional)</span></label>
          <Input id={fid("cc")} value={d().cc ?? ""} maxlength={8} autocomplete="off" autocapitalize="characters" spellcheck={false} placeholder="US"
            onInput={(e) => set("cc", e.currentTarget.value)} {...attrs("cc")} /><Err f="cc" /></div>
      </div>
      <div><label for={fid("url")} class={label}>Website <span class="font-normal text-muted-foreground">(optional)</span></label>
        <Input id={fid("url")} type="text" inputmode="url" value={d().url ?? ""} maxlength={300} autocomplete="off" autocapitalize="none" spellcheck={false}
          placeholder="example.com" onInput={(e) => set("url", e.currentTarget.value)} {...attrs("url")} /><Err f="url" /></div>

      <div class="flex flex-wrap items-center gap-2">
        <Button type="submit" disabled={busy()}>{busy() ? "Saving…" : props.submit ?? (props.id ? "Save changes" : "Add place")}</Button>
        <Show when={props.onCancel}><Button type="button" variant="ghost" onClick={() => props.onCancel!()}>Cancel</Button></Show>
      </div>
      <Show when={fail()}><p role="alert" class="text-xs text-bad">{fail()}</p></Show>
      <p class="sr-only" aria-live="polite">{said()}</p>
    </form>
  );
}
