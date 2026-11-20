/**
 * /oauth/authorize: the consent screen. An app sends a member here (OAuth 2.1, PKCE S256); they see who made it, what
 * it asks to do, untick anything they'd rather not give, choose exact places or cities only, and allow or don't. Either
 * way they go back to the app's registered address. Server: features/oauth.ts (describe, decide).
 */
import { useQuery } from "@tanstack/solid-query";
import { createSignal, For, Show } from "solid-js";
import { BadgeCheck, ShieldCheck } from "@lucide/solid";
import { errText, get, post } from "~/lib/api";
import { useSession } from "~/lib/session";
import { Card, CardContent } from "~/components/ui/card";
import { Button } from "~/components/ui/button";

const HELP: Record<string, string> = {
  places: "See the places you've checked in at",
  visits: "See how often and when you visited them",
  lists: "See your lists",
  checkins: "See your check-in history",
  trips: "See your trips",
  stats: "See your travel statistics",
  location: "See your location trail",
  checkin: "Check in for you",
  "location.write": "Add points to your location trail",
  "lists.write": "Create and edit your lists",
  "trips.write": "Rename your trips",
  proposals: "Suggest changes to your places and check-ins, which you accept or decline",
  circles: "See your circles and who is in them",
  privacy: "See, add and remove your privacy zones",
  journeys: "See your journeys and where each stands",
};

export default function OAuthConsent() {
  const ses = useSession();
  // re-encoded, so the sign-in page accepts it as where to come back to
  const qs = () => new URLSearchParams(location.search).toString();
  const q = useQuery(() => ({ queryKey: ["oauth-describe", qs()], enabled: Boolean(ses.data?.user), retry: false,
    queryFn: () => get<any>(`/api/v1/oauth/authorize?${qs()}`) }));
  const [chosen, setChosen] = createSignal<string[] | null>(null), [precision, setPrecision] = createSignal<string | null>(null);
  const [busy, setBusy] = createSignal(false), [err, setErr] = createSignal("");
  const scopes = () => chosen() ?? q.data?.scopes ?? [];
  const decide = async (approve: boolean) => {
    setBusy(true); setErr("");
    try {
      const r = await post<{ redirect: string }>(`/api/v1/oauth/authorize?${qs()}`, { approve, scopes: scopes(), precision: precision() ?? q.data?.precision });
      location.href = r.redirect;
    } catch (e) { setErr(errText(e, { ref: false })); setBusy(false); }
  };
  return (
    <div class="mx-auto max-w-md py-6" data-testid="oauth-consent">
      <Show when={!ses.isLoading} fallback={<p class="text-sm text-muted-foreground">Loading…</p>}>
        <Show when={ses.data?.user} fallback={
          <Card><CardContent class="space-y-3 pt-5 text-sm"><p>An app wants to connect to your Internet Adventurer account. Sign in first, then you'll choose what it may do.</p>
            <a class="inline-flex h-10 items-center rounded-full bg-primary px-5 font-semibold text-primary-foreground" href={`/authentication/login?next=${encodeURIComponent(`/oauth/authorize?${qs()}`)}`}>Sign in</a></CardContent></Card>}>
          <Show when={q.data} fallback={<Card><CardContent class="pt-5 text-sm"><p role={q.error ? "alert" : undefined}>{q.error ? errText(q.error, { ref: false }) : "Loading…"}</p></CardContent></Card>}>
            {(d) => (
              <Card><CardContent class="space-y-5 pt-6">
                <div class="flex items-center gap-3">
                  <Show when={d().app.logo_url} fallback={<span class="grid h-12 w-12 place-items-center rounded-xl bg-primary/15 font-display text-xl font-semibold text-primary" aria-hidden="true">{d().app.name.slice(0, 1)}</span>}>
                    <img src={d().app.logo_url} alt="" width="48" height="48" class="h-12 w-12 rounded-xl object-cover" /></Show>
                  <div>
                    <h1 class="flex items-center gap-1 font-display text-xl font-semibold">{d().app.name}<Show when={d().app.verified}><BadgeCheck class="h-5 w-5 text-primary" aria-label="Verified" /></Show></h1>
                    <p class="text-xs text-muted-foreground">{d().app.category ? `${d().app.category} · ` : ""}by {d().app.owner}{d().app.website ? ` · ${new URL(d().app.website).host}` : ""}</p>
                  </div>
                </div>
                <p class="text-sm">wants to connect to your account{d().already ? " again" : ""}.</p>
                <Show when={d().app.description}><p class="rounded-xl bg-muted p-3 text-sm">{d().app.description}</p></Show>
                <Show when={d().app.privacy_url || d().app.terms_url}>
                  <p class="flex flex-wrap gap-3 text-xs" data-testid="consent-policies">
                    <Show when={d().app.privacy_url}><a href={d().app.privacy_url} target="_blank" rel="noopener" class="text-primary hover:underline">{d().app.name}'s privacy policy</a></Show>
                    <Show when={d().app.terms_url}><a href={d().app.terms_url} target="_blank" rel="noopener" class="text-primary hover:underline">Terms of service</a></Show></p></Show>
                <Show when={d().app.in_development}><p class="text-xs text-warn">This app is still in development, so only its developer can connect it.</p></Show>
                <fieldset class="space-y-1.5"><legend class="mb-1 text-sm font-medium">It may</legend>
                  <For each={d().scopes as string[]}>{(s) => (
                    <label class="flex items-start gap-2 text-sm"><input type="checkbox" class="mt-1" checked={scopes().includes(s)} data-testid={`consent-${s}`}
                      onChange={(e) => setChosen((scopes()).filter((x: string) => x !== s).concat(e.currentTarget.checked ? [s] : []))} />
                      <span>{HELP[s] ?? s}</span></label>)}</For>
                </fieldset>
                <label class="flex flex-wrap items-center gap-2 text-sm"><span class="font-medium">How precisely</span>
                  <select class="h-10 rounded-xl border border-muted-foreground/40 bg-card px-3 text-sm" value={precision() ?? d().precision} onChange={(e) => setPrecision(e.currentTarget.value)}>
                    <option value="exact">Exact places</option><option value="city">Cities only</option></select></label>
                <p class="flex gap-2 text-xs text-muted-foreground"><ShieldCheck class="h-4 w-4 shrink-0" aria-hidden="true" />
                  Never your privacy zones, your home, or anything you hid. You can disconnect it any time from your account. You'll go back to {d().redirect_host}.</p>
                <Show when={err()}><p role="alert" class="text-sm text-bad">{err()}</p></Show>
                <div class="flex gap-2">
                  <Button class="flex-1" disabled={busy() || !scopes().length} onClick={() => decide(true)} data-testid="consent-allow">Allow</Button>
                  <Button class="flex-1" variant="outline" disabled={busy()} onClick={() => decide(false)} data-testid="consent-deny">Don't allow</Button>
                </div>
              </CardContent></Card>)}
          </Show>
        </Show>
      </Show>
    </div>
  );
}
