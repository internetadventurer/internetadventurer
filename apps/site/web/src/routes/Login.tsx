import { Link, useSearch } from "@tanstack/solid-router";
import { createSignal, Show } from "solid-js";
import { useQuery } from "@tanstack/solid-query";
import { LogIn, Mail, ShieldCheck } from "@lucide/solid";
import { FOURSQUARE, useSession } from "~/lib/session";
import { Logo } from "~/components/Logo";

const REASONS: Record<string, string> = {
  denied: "Foursquare sign-in was cancelled.",
  access_denied: "Foursquare sign-in was cancelled.",
  state_mismatch: "That sign-in link expired. Please try again.",
  state_not_found: "That sign-in link expired. Please try again.",
  please_restart_the_process: "That sign-in link expired. Please try again.",
  invalid_code: "Foursquare didn't accept the sign-in. Please try again.",
  // Foursquare refused to issue a token (access_denied): the app isn't open to this account yet (server/routes/swarm.ts)
  foursquare_access_denied: "Foursquare didn't let this account connect yet: new sign-ups are waiting on Foursquare to open access for Internet Adventurer. Please try again in a few days.",
  unable_to_get_user_info: "We couldn't finish signing you in. Please try again.",
  token_error: "Foursquare didn't accept the sign-in. Please try again.",
  signin_error: "We couldn't finish signing you in. Please try again.",
  banned_user: "Your beta request wasn't approved. Check your email for the reason.",
  INVALID_TOKEN: "That sign-in link has expired or was already used. Ask for a new one below.",
  new_user_signup_disabled: "There's no account with that email yet. New explorers join with Foursquare.",
  rate_limited: "Too many sign-in attempts from your connection. Wait a few minutes and try again.",
  not_configured: "Sign-in isn't set up on this server yet (Foursquare app id and secret).",
};

/** /authentication/login: the one place every "Sign in" link points to. */
export default function Login() {
  const search = useSearch({ strict: false }) as () => Record<string, string>;
  const ses = useSession();
  const error = () => {
    const e = search().error;
    if (!e) return null;
    const [code, ...more] = e.split(":"), extra = (search().error_description ?? more.join(":")).replace(/_/g, " ").trim();
    return REASONS[code] ?? `Sign-in failed: ${code.replace(/_/g, " ")}${extra ? ` (${extra})` : ""}. Try again; if it keeps happening, quote this message.`;
  };
  return (
    <div class="night topo mx-auto mt-10 max-w-xl rounded-[24px] p-8 text-center text-white ring-1 ring-white/10">
      <Logo class="mx-auto h-14 w-14" />
      <h1 class="font-display mt-4 text-3xl font-semibold">Sign in</h1>
      <Show when={ses.data?.user} fallback={<>
        <p class="mt-3 text-sm text-white/70">Internet Adventurer reads your own Foursquare / Swarm history to map everywhere you've been.
          New accounts join the beta and are approved by the administrator.</p>
        <Show when={error()}><p role="alert" class="mt-4 rounded-xl bg-white/10 px-4 py-2 text-sm text-glow">{error()}</p></Show>
        <a href={FOURSQUARE} class="aurora mt-6 inline-flex items-center gap-2 rounded-full px-6 py-3 text-sm font-semibold">
          <LogIn class="h-4 w-4" />Continue with Foursquare</a>
        <p class="mt-5 flex items-center justify-center gap-1.5 text-xs text-white/60"><ShieldCheck class="h-3.5 w-3.5" />
          Read access only. We never see your Foursquare password.</p>
        <EmailSignIn forced={search().method === "email"} />
      </>}>
        <p class="mt-3 text-sm text-white/70">You're signed in as <b>{ses.data!.user.name}</b>.</p>
        <Link to="/" class="aurora mt-6 inline-flex items-center gap-2 rounded-full px-6 py-3 text-sm font-semibold">Go to your atlas</Link>
      </Show>
      <p class="mt-6 text-xs text-white/60">By continuing you agree to the <Link to="/terms-of-use" class="text-mint hover:underline">Terms of Use</Link> and{" "}
        <Link to="/privacy-policy" class="text-mint hover:underline">Privacy Policy</Link>.</p>
    </div>
  );
}

/** Sign in with a one-time email link: always at /authentication/login?method=email; shown to everyone when the
 * administrator turns it on or Foursquare is down. Only existing accounts get a link. */
function EmailSignIn(props: { forced: boolean }) {
  const opts = useQuery(() => ({ queryKey: ["auth-options"], queryFn: () => fetch("/api/v1/public/auth-options").then((r) => r.json()), staleTime: 60_000 }));
  const [email, setEmail] = createSignal("");
  const [state, setState] = createSignal<"idle" | "sending" | "sent" | "error">("idle");
  const [msg, setMsg] = createSignal("");
  const send = async (e: Event) => {
    e.preventDefault(); setState("sending");
    const r = await fetch("/api/authentication/sign-in/magic-link", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: email().trim(), callbackURL: "/", errorCallbackURL: "/authentication/login?method=email" }) }).catch(() => null);
    if (r?.ok) { setState("sent"); return; }
    setState("error");
    if (!r) { setMsg(navigator.onLine === false ? "You're offline: connect to the internet, then send the link again." : "Couldn't reach the server to send the link. Check your connection and try again."); return; }
    const j = await r.json().catch(() => null), why = j?.detail ?? j?.message ?? j?.error?.message ?? "";
    setMsg(r.status === 429 ? "Too many requests from your connection. Wait a few minutes and try again."
      : `Couldn't send the link${why ? `: ${why}` : ""} (HTTP ${r.status}${r.headers.get("x-request-id") ? ` · ref ${r.headers.get("x-request-id")!.slice(0, 12)}` : ""}).`);
  };
  return (
    <Show when={props.forced || opts.data?.email}>
      <div class="mt-6 border-t border-white/10 pt-5 text-left" data-testid="email-signin">
        <Show when={opts.data?.foursquare_down}><p class="mb-3 rounded-xl bg-white/10 px-3 py-2 text-xs">Foursquare isn't answering right now. You can still sign in with your email.</p></Show>
        <Show when={state() !== "sent"} fallback={<p role="status" class="text-sm">Check your inbox: we sent a sign-in link to <b>{email()}</b> (if there's an account with that address). It works once and expires in 15 minutes.</p>}>
          <form onSubmit={send} class="flex flex-wrap items-end gap-2">
            <label class="min-w-0 flex-1 text-xs text-white/70">Or sign in with your email
              <input type="email" required autocomplete="email" aria-label="Email address" value={email()} onInput={(e) => setEmail(e.currentTarget.value)}
                class="mt-1 block w-full rounded-full border border-white/20 bg-white/10 px-4 py-2 text-sm text-white placeholder:text-white/40" placeholder="you@example.com" /></label>
            <button type="submit" disabled={state() === "sending"} class="inline-flex items-center gap-2 rounded-full bg-white/15 px-4 py-2 text-sm font-semibold hover:bg-white/25 disabled:opacity-60">
              <Mail class="h-4 w-4" />{state() === "sending" ? "Sending…" : "Email me a link"}</button>
          </form>
          <Show when={state() === "error"}><p role="alert" class="mt-2 text-xs text-glow">{msg()}</p></Show>
        </Show>
      </div>
    </Show>
  );
}
