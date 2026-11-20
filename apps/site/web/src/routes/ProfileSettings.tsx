/**
 * /profile: your username, your about section, and who sees each part of your profile page. Every part can be public,
 * signed-in members, chosen circles (or every circle), or only you; parts that a circle setting also governs show which
 * circles that setting lets through. Preview any audience on the page itself. Server: features/profile.ts.
 */
import { useQuery, useQueryClient } from "@tanstack/solid-query";
import { Link } from "@tanstack/solid-router";
import { createSignal, For, Show } from "solid-js";
import { errText, get, put } from "~/lib/api";
import { Card, CardContent, CardHeader } from "~/components/ui/card";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { AudienceRings } from "~/components/ui/audience";
import { PageHeader } from "~/components/Stat";

const LABEL: Record<string, string> = { public: "Public", members: "Members", circles: "Circles", me: "Only me" };
const label = "mb-1 block text-xs font-medium";

export default function ProfileSettings() {
  const q = useQuery(() => ({ queryKey: ["profile-settings"], queryFn: () => get<any>("/api/v1/profile") }));
  return (
    <div class="mx-auto max-w-3xl space-y-6" data-testid="profile-settings">
      <PageHeader title="Your profile" subtitle="Choose your username and who sees each part of your page. Circles never see more than their own settings allow." />
      <Show when={q.data} fallback={<p class="text-sm text-muted-foreground">{q.error ? errText(q.error) : "Loading…"}</p>}>
        {(d) => <Editor d={d()} />}
      </Show>
    </div>
  );
}

function Editor(props: { d: any }) {
  const qc = useQueryClient();
  const [msg, setMsg] = createSignal(""), [err, setErr] = createSignal("");
  const run = async (f: () => Promise<any>, ok: string) => {
    setErr(""); setMsg("");
    try { qc.setQueryData(["profile-settings"], await f()); qc.invalidateQueries({ queryKey: ["profile"] }); setMsg(ok); return true; }
    catch (e) { setErr(errText(e, { ref: false })); return false; }
  };
  const d = () => props.d;
  const [handle, setHandle] = createSignal(props.d.handle ?? "");
  const [bio, setBio] = createSignal(props.d.bio ?? ""), [city, setCity] = createSignal(props.d.home_city ?? "");
  const [links, setLinks] = createSignal<{ label: string; url: string }[]>(props.d.links ?? []);
  const [blocks, setBlocks] = createSignal<Record<string, { audience: string; circles: string[] | null }>>(
    Object.fromEntries(props.d.blocks.map((b: any) => [b.key, { audience: b.audience, circles: b.circles }])));
  const setBlock = (k: string, v: { audience: string; circles: string[] | null }) => setBlocks((x) => ({ ...x, [k]: v }));
  const groups = () => [...new Set(d().blocks.map((b: any) => b.group))] as string[];
  const circleName = (id: string) => d().circles.find((c: any) => c.id === id)?.name ?? "a circle";
  return (
    <div class="space-y-6">
      <Show when={msg()}><p role="status" class="text-sm text-muted-foreground">{msg()}</p></Show>
      <Show when={err()}><p role="alert" class="text-sm text-bad">{err()}</p></Show>
      <Card><CardHeader title="Username" subtitle="Your page's address. Your old one keeps redirecting, and stays yours for a year. You can change it once a day."
        action={<Show when={d().handle}><Link to="/u/$handle" params={{ handle: d().handle }} class="text-sm text-primary hover:underline" data-testid="profile-open">See your page</Link></Show>} />
        <CardContent>
          <form class="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); run(() => put("/api/v1/profile/handle", { handle: handle() }), "Username saved."); }}>
            <div class="min-w-0 flex-1"><label for="p-handle" class={label}>{location.host}/u/</label>
              <Input id="p-handle" value={handle()} maxlength={30} autocomplete="username" spellcheck={false} onInput={(e) => setHandle(e.currentTarget.value.toLowerCase())} /></div>
            <Button type="submit" size="sm" disabled={!handle() || handle() === d().handle} data-testid="profile-handle-save">Save username</Button>
          </form>
        </CardContent></Card>

      <Card><CardHeader title="About" subtitle="Your name and photo come from your account." />
        <CardContent>
          <form class="space-y-3 text-sm" onSubmit={(e) => { e.preventDefault(); run(() => put("/api/v1/profile", { bio: bio(), home_city: city(), links: links().filter((l) => l.url.trim()) }), "Saved."); }}>
            <div><label for="p-bio" class={label}>Bio</label>
              <textarea id="p-bio" class="w-full rounded-lg border bg-background px-3 py-2 text-sm" rows={3} maxlength={500} value={bio()} onInput={(e) => setBio(e.currentTarget.value)} /></div>
            <div><label for="p-city" class={label}>Home city</label><Input id="p-city" value={city()} maxlength={80} onInput={(e) => setCity(e.currentTarget.value)} /></div>
            <fieldset class="space-y-2"><legend class="mb-1 text-xs font-medium">Links (https)</legend>
              <For each={links()}>{(l, i) => (
                <div class="flex gap-2">
                  <Input aria-label={`Link ${i() + 1} label`} value={l.label} maxlength={40} placeholder="Label" class="w-32" onInput={(e) => setLinks((x) => x.map((y, j) => (j === i() ? { ...y, label: e.currentTarget.value } : y)))} />
                  <Input aria-label={`Link ${i() + 1} address`} type="url" value={l.url} placeholder="https://" onInput={(e) => setLinks((x) => x.map((y, j) => (j === i() ? { ...y, url: e.currentTarget.value } : y)))} />
                  <Button type="button" size="sm" variant="ghost" onClick={() => setLinks((x) => x.filter((_, j) => j !== i()))}>Remove</Button>
                </div>)}</For>
              <Show when={links().length < 6}><Button type="button" size="sm" variant="outline" onClick={() => setLinks((x) => [...x, { label: "", url: "" }])}>Add a link</Button></Show>
            </fieldset>
            <Button type="submit" size="sm" data-testid="profile-about-save">Save</Button>
          </form>
        </CardContent></Card>

      <Card><CardHeader title="Who sees what" subtitle="Each part of your page has its own audience. Circles see a part only as far as that circle's own settings allow." />
        <CardContent>
          <form class="space-y-5 text-sm" onSubmit={(e) => { e.preventDefault(); run(() => put("/api/v1/profile", { blocks: blocks() }), "Saved. Preview it with View as on your page."); }}>
            <For each={groups()}>{(g) => (
              <fieldset class="space-y-3"><legend class="font-display text-base font-semibold">{g}</legend>
                <For each={d().blocks.filter((b: any) => b.group === g)}>{(b: any) => {
                  const s = () => blocks()[b.key];
                  return (
                    <div class="rounded-xl border p-3" data-testid={`profile-block-${b.key}`}>
                      <div class="flex flex-wrap items-center gap-2">
                        <span class="min-w-0 flex-1"><b>{b.label}</b><span class="block text-xs text-muted-foreground">{b.about}</span></span>
                        <div class="flex flex-wrap gap-1" role="radiogroup" aria-label={`Who sees ${b.label}`}>
                          <For each={d().audiences as string[]}>{(a) => (
                            <button type="button" role="radio" aria-checked={s().audience === a ? "true" : "false"}
                              class={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs ring-1 ${s().audience === a ? "bg-ice font-semibold text-primary ring-primary/40" : "ring-border hover:bg-muted"}`}
                              onClick={() => setBlock(b.key, { audience: a, circles: a === "circles" ? s().circles : null })}><AudienceRings audience={a} />{LABEL[a]}</button>)}</For>
                        </div>
                      </div>
                      <Show when={s().audience === "circles"}>
                        <div class="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs">
                          <label class="flex items-center gap-1.5"><input type="checkbox" checked={s().circles == null} onChange={(e) => setBlock(b.key, { audience: "circles", circles: e.currentTarget.checked ? null : [] })} />Every circle</label>
                          <For each={d().circles}>{(c: any) => (
                            <label class="flex items-center gap-1.5"><input type="checkbox" disabled={s().circles == null} checked={s().circles == null || s().circles!.includes(c.id)}
                              onChange={(e) => setBlock(b.key, { audience: "circles", circles: e.currentTarget.checked ? [...(s().circles ?? []), c.id] : (s().circles ?? []).filter((x) => x !== c.id) })} />{c.name}</label>)}</For>
                        </div>
                        <Show when={b.cap_note}>
                          <p class="mt-1 text-xs text-muted-foreground">Only {b.cap_note}: {b.circles_allowing.length ? b.circles_allowing.map(circleName).join(", ") : "none right now"}.
                            {" "}<Link to="/circles" class="text-primary hover:underline">Circle settings</Link></p>
                        </Show>
                      </Show>
                    </div>
                  );
                }}</For>
              </fieldset>)}</For>
            <p class="text-xs text-muted-foreground">Privacy zones and private homes never show, whoever is looking. Making your travel totals public lists you on the community board.</p>
            <Button type="submit" data-testid="profile-blocks-save">Save who sees what</Button>
          </form>
        </CardContent></Card>
    </div>
  );
}
