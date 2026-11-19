/**
 * /contact: write to us. Name, an address to answer, a topic and the message, sent by email to help@ (Admin › Settings ›
 * Email) with you as the reply-to. Nothing is kept on the site. Each problem shows beside its field and the first one
 * takes focus; the hidden "website" field catches simple bots.
 */
import { useQuery } from "@tanstack/solid-query";
import { createEffect, createSignal, For, Show } from "solid-js";
import { Send } from "@lucide/solid";
import { errText, get, post } from "~/lib/api";
import { useSession } from "~/lib/session";
import { Card, CardContent } from "~/components/ui/card";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { PageHeader } from "~/components/Stat";

const HELP = "help@internetadventurer.com";
type Field = "name" | "email" | "message";
const check: Record<Field, (v: string) => string> = {
  name: (v) => (v.trim() ? "" : "Tell us your name."),
  email: (v) => (/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(v.trim()) ? "" : "An email address we can answer, like you@example.com."),
  message: (v) => (v.trim().length >= 10 ? "" : "Write a little more, so we can help."),
};

export default function Contact() {
  const ses = useSession();
  const topics = useQuery(() => ({ queryKey: ["contact-topics"], queryFn: () => get<{ topics: string[] }>("/api/v1/public/contact"), staleTime: 3600_000 }));
  const [v, setV] = createSignal<Record<string, string>>({ name: "", email: "", topic: "", message: "", website: "" });
  const [errs, setErrs] = createSignal<Partial<Record<Field, string>>>({});
  const [busy, setBusy] = createSignal(false), [fail, setFail] = createSignal(""), [sent, setSent] = createSignal(false);
  const els: Partial<Record<Field, HTMLElement>> = {};
  // a member's own name and address, to save typing
  createEffect(() => ses.data?.user, (u: any) => { if (u) setV((x) => ({ ...x, name: x.name || u.name || "", email: x.email || u.email || "" })); });
  const set = (k: string, val: string) => setV((x) => ({ ...x, [k]: val }));
  const blur = (k: Field, e: FocusEvent) => {
    // leaving for the Send button: the submit checks everything, and a message appearing now would move the button
    if ((e.relatedTarget as HTMLElement | null)?.getAttribute("type") === "submit") return;
    setErrs((x) => ({ ...x, [k]: check[k](v()[k]) }));
  };
  const submit = async (e: SubmitEvent) => {
    e.preventDefault();
    const found = Object.fromEntries((Object.keys(check) as Field[]).map((k) => [k, check[k](v()[k])])) as Record<Field, string>;
    setErrs(found);
    const first = (["name", "email", "message"] as Field[]).find((k) => found[k]);
    if (first) { requestAnimationFrame(() => els[first]?.focus()); return; }
    setBusy(true); setFail("");
    try { await post("/api/v1/public/contact", { ...v(), topic: v().topic || topics.data?.topics[0] }); setSent(true); }
    catch (er) { setFail(errText(er, { ref: false })); } finally { setBusy(false); }
  };
  const field = (k: Field) => ({ "aria-invalid": errs()[k] ? ("true" as const) : undefined, "aria-describedby": errs()[k] ? `ct-${k}-err` : undefined });
  const err = (k: Field) => <Show when={errs()[k]}><p id={`ct-${k}-err`} class="mt-1 text-xs text-bad">{errs()[k]}</p></Show>;
  return (
    <div class="mx-auto max-w-xl">
      <PageHeader title={<>Contact <span class="vibrant-text">us</span></>}
        subtitle={<>A question, a problem, a fact that's wrong: write to us here, or email <a class="text-primary hover:underline" href={`mailto:${HELP}`}>{HELP}</a>.</>} />
      <Card><CardContent class="pt-5 text-sm" data-testid="contact">
        <Show when={!sent()} fallback={<p role="status" class="rounded-xl bg-muted px-3 py-2">Thanks, it's on its way. We'll answer at {v().email}, usually within a few days.</p>}>
          <form class="space-y-4" novalidate onSubmit={submit}>
            <div><label for="ct-name" class="mb-1 block text-xs font-medium">Your name</label>
              <Input id="ct-name" ref={(el) => (els.name = el)} autocomplete="name" maxlength={80} value={v().name} onInput={(e) => set("name", e.currentTarget.value)} onBlur={(e) => blur("name", e)} {...field("name")} />{err("name")}</div>
            <div><label for="ct-email" class="mb-1 block text-xs font-medium">Email address to answer</label>
              <Input id="ct-email" ref={(el) => (els.email = el)} type="email" autocomplete="email" maxlength={200} value={v().email} onInput={(e) => set("email", e.currentTarget.value)} onBlur={(e) => blur("email", e)} {...field("email")} />{err("email")}</div>
            <div><label for="ct-topic" class="mb-1 block text-xs font-medium">What it's about</label>
              <select id="ct-topic" class="h-9 w-full rounded-lg border bg-background px-2" value={v().topic || topics.data?.topics[0] || ""} onChange={(e) => set("topic", e.currentTarget.value)}>
                <For each={topics.data?.topics ?? []}>{(t) => <option value={t}>{t}</option>}</For>
              </select></div>
            <div><label for="ct-message" class="mb-1 block text-xs font-medium">Message</label>
              <textarea id="ct-message" ref={(el) => (els.message = el)} rows={6} maxlength={5000} class="w-full rounded-lg border bg-background px-3 py-2" value={v().message}
                onInput={(e) => set("message", e.currentTarget.value)} onBlur={(e) => blur("message", e)} {...field("message")} />{err("message")}</div>
            {/* people never see this; simple bots fill it in */}
            <div class="hidden" aria-hidden="true"><label for="ct-website">Website</label>
              <input id="ct-website" tabindex="-1" autocomplete="off" value={v().website} onInput={(e) => set("website", e.currentTarget.value)} /></div>
            <Button type="submit" disabled={busy()}><Send class="h-4 w-4" />{busy() ? "Sending…" : "Send"}</Button>
            <Show when={fail()}><p role="alert" class="text-sm text-bad">{fail()}</p></Show>
            <p class="text-xs text-muted-foreground">It's emailed to us with your address as the reply-to; the site keeps nothing. For privacy requests you can also write to privacy@internetadventurer.com. See the <a href="/privacy-policy" class="text-primary hover:underline">Privacy Policy</a>.</p>
          </form>
        </Show>
      </CardContent></Card>
    </div>
  );
}
