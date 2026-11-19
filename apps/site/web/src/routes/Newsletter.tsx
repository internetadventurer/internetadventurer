/**
 * /newsletter: sign up for new journeys by email, and the page the emailed links open. A link only opens this page;
 * pressing its button confirms or unsubscribes (mail scanners follow links, only a person presses buttons).
 */
import { useSearch } from "@tanstack/solid-router";
import { createSignal, Match, Show, Switch } from "solid-js";
import { Mail } from "@lucide/solid";
import { errText, post } from "~/lib/api";
import { Card, CardContent } from "~/components/ui/card";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { PageHeader } from "~/components/Stat";

export default function Newsletter() {
  const search = useSearch({ strict: false }) as () => { confirm?: string; unsubscribe?: string };
  const [email, setEmail] = createSignal(""), [said, setSaid] = createSignal(""), [err, setErr] = createSignal(""), [busy, setBusy] = createSignal(false);
  const go = async (fn: () => Promise<any>, ok: string) => {
    setBusy(true); setErr("");
    try { await fn(); setSaid(ok); } catch (e) { setErr(errText(e, { ref: false })); } finally { setBusy(false); }
  };
  return (
    <div class="mx-auto max-w-xl">
      <PageHeader title={<>The <span class="vibrant-text">newsletter</span></>}
        subtitle="New journeys from our explorers, now and then. Every issue is read by an editor first, and every issue has a one-click unsubscribe." />
      <Card><CardContent class="space-y-4 pt-5 text-sm" data-testid="newsletter">
        <Switch fallback={
          <form class="space-y-3" onSubmit={(e) => { e.preventDefault(); void go(() => post("/api/v1/public/newsletter", { email: email() }), "Check your inbox: press the button in our email to confirm. Nothing else is sent until you do."); }}>
            <label for="nl-email" class="block text-xs font-medium">Your email address</label>
            <div class="flex flex-wrap gap-2">
              <Input id="nl-email" type="email" autocomplete="email" required value={email()} onInput={(e) => setEmail(e.currentTarget.value)} class="max-w-72" />
              <Button type="submit" disabled={busy()}><Mail class="h-4 w-4" />Subscribe</Button>
            </div>
            <p class="text-xs text-muted-foreground">We keep your address and whether you confirmed, nothing else, and never share it. See the <a href="/privacy-policy" class="text-primary hover:underline">Privacy Policy</a>.</p>
          </form>}>
          <Match when={search().confirm}>
            <p>Confirm that you want Internet Adventurer's newsletter at this address.</p>
            <Button disabled={busy() || Boolean(said())} onClick={() => go(() => post("/api/v1/public/newsletter/confirm", { token: search().confirm }), "You're subscribed. Thank you!")}>Confirm my subscription</Button>
          </Match>
          <Match when={search().unsubscribe}>
            <p>Stop getting Internet Adventurer's newsletter?</p>
            <Button variant="outline" disabled={busy() || Boolean(said())} onClick={() => go(() => post("/api/v1/public/newsletter/unsubscribe", { token: search().unsubscribe }), "You're unsubscribed. We won't write again.")}>Unsubscribe</Button>
          </Match>
        </Switch>
        <Show when={said()}><p role="status" class="rounded-xl bg-muted px-3 py-2">{said()}</p></Show>
        <Show when={err()}><p role="alert" class="rounded-xl bg-bad/10 px-3 py-2 text-bad">{err()}</p></Show>
      </CardContent></Card>
    </div>
  );
}
