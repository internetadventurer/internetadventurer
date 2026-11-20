/**
 * /authentication/login, /authentication/signup and /authentication/reset: our own accounts. Sign in with email and
 * password, create an account (a confirmation email follows), get a one-time email link, or reset a forgotten
 * password. Foursquare is no longer a way in: once signed in, connect it from Account › Connections to import.
 * Members with a passkey sign in with it in one step; members with two-step sign-in on enter their authenticator
 * app's code (or a backup code) after a password or an email link (the link lands here with ?two-step=1).
 */
import { Link, useSearch } from "@tanstack/solid-router";
import { createSignal, Match, onSettled, Show, Switch } from "solid-js";
import { KeyRound, Mail, ShieldCheck } from "@lucide/solid";
import { passkeyApi, twoStepApi } from "~/lib/auth";
import { useSession } from "~/lib/session";
import { Logo } from "~/components/Logo";

type Mode = "signin" | "signup" | "link" | "forgot" | "reset" | "two-step";
const REASONS: Record<string, string> = {
  state_mismatch: "That link expired. Please try again.", state_not_found: "That link expired. Please try again.",
  please_restart_the_process: "That link expired. Please try again.",
  banned_user: "Your beta request wasn't approved. Check your email for the reason.",
  INVALID_TOKEN: "That link has expired or was already used. Ask for a new one below.",
  invalid_token: "That link has expired or was already used. Ask for a new one below.",
  new_user_signup_disabled: "There's no account with that email yet. Create one below.",
  rate_limited: "Too many attempts from your connection. Wait a few minutes and try again.",
  unable_to_link_account: "We couldn't connect Foursquare to your account. Try again from your Account page.",
  foursquare_access_denied: "Foursquare didn't let this account connect yet. Please try again in a few days.",
};

async function post(path: string, body: unknown) {
  const r = await fetch(`/api/authentication${path}`, { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body) }).catch(() => null);
  if (!r) throw new Error(navigator.onLine === false ? "You're offline. Connect, then try again." : "Couldn't reach the server. Check your connection and try again.");
  const j = await r.json().catch(() => ({}));
  if (r.status === 429) throw new Error("Too many attempts from your connection. Wait a few minutes and try again.");
  if (!r.ok) throw Object.assign(new Error(j?.message ?? j?.detail ?? `Something went wrong (HTTP ${r.status}).`), { code: j?.code, status: r.status });
  return j;
}

const field = "mt-1 block w-full rounded-xl border bg-background px-3.5 py-2.5 text-sm outline-none transition focus:border-primary focus:ring-4 focus:ring-ring";
const primary = "inline-flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground transition hover:opacity-90 disabled:opacity-60";

export default function Login(props: { mode?: Mode }) {
  const search = useSearch({ strict: false }) as () => Record<string, string>;
  const ses = useSession();
  const [mode, setMode] = createSignal<Mode>(props.mode ?? (search()["two-step"] ? "two-step" : search().token ? "reset" : (search().mode as Mode) || (search().method === "email" ? "link" : "signin")));
  const [code, setCode] = createSignal(""), [useBackup, setUseBackup] = createSignal(false), [trust, setTrust] = createSignal(true);
  const [name, setName] = createSignal(""), [email, setEmail] = createSignal(""), [password, setPassword] = createSignal("");
  const [busy, setBusy] = createSignal(false), [err, setErr] = createSignal(""), [done, setDone] = createSignal("");
  const linkError = () => { const e = search().error; return e ? REASONS[e.split(":")[0]] ?? `Sign-in failed: ${e.replace(/_/g, " ")}. Try again.` : ""; };
  // where to land after signing in: only a path on this site (an invite link sends people back to it)
  const next = () => { const n = search().next ?? ""; return /^\/(?!\/)[\w\-./?=&%]*$/.test(n) ? n : "/"; };
  const go = (m: Mode) => { setMode(m); setErr(""); setDone(""); };
  const run = async (e: Event, fn: () => Promise<void>) => {
    e.preventDefault(); setBusy(true); setErr(""); setDone("");
    try { await fn(); } catch (x: any) { setErr(x.message); } finally { setBusy(false); }
  };
  const signIn = (e: Event) => run(e, async () => {
    try {
      const j = await post("/sign-in/email", { email: email().trim(), password: password(), callbackURL: next() });
      if (j?.twoFactorRedirect) { setMode("two-step"); return; }
    }
    catch (x: any) {
      if (x.status === 403) throw new Error("Confirm your email first: open the link we sent you (or create your account again to get a new one).");
      throw new Error(x.status === 401 ? "That email and password don't match. Try again, or reset your password." : x.message);
    }
    location.href = next();
  });
  const withPasskey = (e: Event) => run(e, async () => {
    try { await passkeyApi.signIn(); }
    catch (x: any) { throw new Error(x?.name === "NotAllowedError" ? "No passkey was used. Try again, or sign in with your email." : x.message); }
    location.href = next();
  });
  // passkeys offered right in the email field's suggestions, where the browser supports it
  onSettled(() => {
    const P = (globalThis as any).PublicKeyCredential;
    if (mode() === "signin" && P?.isConditionalMediationAvailable)
      P.isConditionalMediationAvailable().then((ok: boolean) => ok && passkeyApi.signIn(true).then(() => { location.href = next(); }).catch(() => {}));
  });
  const secondStep = (e: Event) => run(e, async () => {
    try {
      if (useBackup()) await twoStepApi.verifyBackupCode(code().trim(), trust());
      else await twoStepApi.verifyTotp(code(), trust());
    } catch (x: any) { throw new Error(x?.code === "INVALID_TWO_FACTOR_COOKIE" ? "That sign-in timed out. Start again." : "That code didn't work. Check it and try again."); }
    location.href = next();
  });
  const signUp = (e: Event) => run(e, async () => {
    await post("/sign-up/email", { name: name().trim(), email: email().trim(), password: password(), callbackURL: next() === "/" ? "/?welcome=1" : next() });
    setDone(`Check your inbox: we sent a confirmation link to ${email().trim()}. Open it to finish creating your account.`);
  });
  const magic = (e: Event) => run(e, async () => {
    await post("/sign-in/magic-link", { email: email().trim(), callbackURL: next(), errorCallbackURL: "/authentication/login?method=email" });
    setDone(`If there's an account for ${email().trim()}, a sign-in link is on its way. It works once and expires in 15 minutes.`);
  });
  const forgot = (e: Event) => run(e, async () => {
    await post("/request-password-reset", { email: email().trim(), redirectTo: "/authentication/reset" });
    setDone(`If there's an account for ${email().trim()}, a reset link is on its way. It expires in an hour.`);
  });
  const reset = (e: Event) => run(e, async () => {
    await post("/reset-password", { token: search().token, newPassword: password() });
    setDone("Your password is changed. Sign in with it now."); setMode("signin");
  });
  const title = () => ({ signin: "Welcome back", signup: "Create your free account", link: "Sign in with an email link", forgot: "Reset your password", reset: "Choose a new password", "two-step": "One more step" })[mode()];
  return (
    <div class="mx-auto mt-8 max-w-md" data-testid="auth">
      <div class="rounded-2xl border bg-card p-7 shadow-[0_1px_2px_rgb(0_0_0/0.04),0_12px_32px_-18px_rgb(15_23_42/0.25)]">
        <Logo class="h-10 w-10" />
        <h1 class="mt-4 text-2xl font-semibold tracking-tight">{title()}</h1>
        <Show when={ses.data?.user} fallback={<>
          <p class="mt-1 text-sm text-muted-foreground">
            <Switch>
              <Match when={mode() === "signup"}>Bring your history from anywhere, see it as one map, and join the community when you choose. Free.</Match>
              <Match when={mode() === "signin"}>Sign in to your atlas.</Match>
              <Match when={mode() === "two-step"}>{useBackup() ? "Enter one of your backup codes. Each one works once." : "Enter the 6-digit code from your authenticator app."}</Match>
              <Match when={true}>We'll email you a link.</Match>
            </Switch></p>
          <Show when={linkError()}><p role="alert" class="mt-4 rounded-xl bg-bad/10 px-3 py-2 text-sm text-bad">{linkError()}</p></Show>
          <Show when={done()}><p role="status" class="mt-4 rounded-xl bg-ok-soft px-3 py-2 text-sm text-ok-fg">{done()}</p></Show>
          <Show when={err()}><p role="alert" class="mt-4 rounded-xl bg-bad/10 px-3 py-2 text-sm text-bad">{err()}</p></Show>
          <Switch>
            <Match when={mode() === "two-step"}>
              <form onSubmit={secondStep} class="mt-5 space-y-3" data-testid="two-step">
                <label class="block text-sm font-medium">{useBackup() ? "Backup code" : "Code"}
                  <input required autocomplete="one-time-code" inputmode={useBackup() ? "text" : "numeric"} value={code()}
                    onInput={(e) => setCode(useBackup() ? e.currentTarget.value : e.currentTarget.value.replace(/\D/g, "").slice(0, 6))} class={`${field} ${useBackup() ? "" : "text-center tracking-[0.4em] tabular-nums"}`} /></label>
                <label class="flex items-center gap-2 text-sm"><input type="checkbox" checked={trust()} onChange={(e) => setTrust(e.currentTarget.checked)} />Don't ask again on this device for 30 days</label>
                <button type="submit" disabled={busy() || (useBackup() ? code().trim().length < 6 : code().length !== 6)} class={primary}>{busy() ? "Checking…" : "Sign in"}</button>
              </form>
              <div class="mt-4 flex flex-wrap justify-between gap-2 text-sm">
                <button type="button" class="text-primary hover:underline" onClick={() => { setUseBackup(!useBackup()); setCode(""); }}>{useBackup() ? "Use my authenticator app" : "Use a backup code"}</button>
                <button type="button" class="text-primary hover:underline" onClick={() => go("signin")}>Start over</button>
              </div>
            </Match>
            <Match when={mode() === "signin"}>
              <button type="button" disabled={busy()} onClick={withPasskey} class={`${primary} mt-5`}><KeyRound class="h-4 w-4" />Sign in with a passkey</button>
              <p class="mt-4 text-center text-xs text-muted-foreground">or with your email and password</p>
              <form onSubmit={signIn} class="mt-3 space-y-3">
                <label class="block text-sm font-medium">Email<input type="email" required autocomplete="email webauthn" value={email()} onInput={(e) => setEmail(e.currentTarget.value)} class={field} /></label>
                <label class="block text-sm font-medium">Password<input type="password" required autocomplete="current-password" value={password()} onInput={(e) => setPassword(e.currentTarget.value)} class={field} /></label>
                <button type="submit" disabled={busy()} class={primary}>{busy() ? "Signing in…" : "Sign in"}</button>
              </form>
              <div class="mt-4 flex flex-wrap justify-between gap-2 text-sm">
                <button type="button" class="text-primary hover:underline" onClick={() => go("forgot")}>Forgot password?</button>
                <button type="button" class="inline-flex items-center gap-1 text-primary hover:underline" onClick={() => go("link")}><Mail class="h-3.5 w-3.5" />Email me a link</button>
              </div>
              <p class="mt-6 border-t pt-4 text-sm text-muted-foreground">New here? <button type="button" class="font-semibold text-primary hover:underline" onClick={() => go("signup")}>Create a free account</button></p>
            </Match>
            <Match when={mode() === "signup"}>
              <form onSubmit={signUp} class="mt-5 space-y-3">
                <label class="block text-sm font-medium">Your name<input required autocomplete="name" maxlength={60} value={name()} onInput={(e) => setName(e.currentTarget.value)} class={field} /></label>
                <label class="block text-sm font-medium">Email<input type="email" required autocomplete="email" value={email()} onInput={(e) => setEmail(e.currentTarget.value)} class={field} /></label>
                <label class="block text-sm font-medium">Password<input type="password" required minlength={10} autocomplete="new-password" value={password()} onInput={(e) => setPassword(e.currentTarget.value)} class={field} />
                  <span class="mt-1 block text-xs font-normal text-muted-foreground">At least 10 characters.</span></label>
                <button type="submit" disabled={busy()} class={primary}>{busy() ? "Creating…" : "Create account"}</button>
              </form>
              <p class="mt-4 text-xs text-muted-foreground">You start private. Import your history from any app or file once you're in; nothing is public until you choose.</p>
              <p class="mt-6 border-t pt-4 text-sm text-muted-foreground">Already have an account? <button type="button" class="font-semibold text-primary hover:underline" onClick={() => go("signin")}>Sign in</button></p>
            </Match>
            <Match when={mode() === "link" || mode() === "forgot"}>
              <form onSubmit={mode() === "link" ? magic : forgot} class="mt-5 space-y-3" data-testid={mode() === "link" ? "email-signin" : "forgot"}>
                <label class="block text-sm font-medium">Email<input type="email" required autocomplete="email" aria-label="Email address" value={email()} onInput={(e) => setEmail(e.currentTarget.value)} class={field} /></label>
                <button type="submit" disabled={busy()} class={primary}>{busy() ? "Sending…" : mode() === "link" ? "Email me a link" : "Send a reset link"}</button>
              </form>
              <p class="mt-6 border-t pt-4 text-sm"><button type="button" class="text-primary hover:underline" onClick={() => go("signin")}>Back to sign in</button></p>
            </Match>
            <Match when={mode() === "reset"}>
              <form onSubmit={reset} class="mt-5 space-y-3">
                <label class="block text-sm font-medium">New password<input type="password" required minlength={10} autocomplete="new-password" value={password()} onInput={(e) => setPassword(e.currentTarget.value)} class={field} /></label>
                <button type="submit" disabled={busy()} class={primary}>{busy() ? "Saving…" : "Set password"}</button>
              </form>
            </Match>
          </Switch>
        </>}>
          <p class="mt-2 text-sm text-muted-foreground">You're signed in as <b>{ses.data!.user.name}</b>.</p>
          <Link to="/" class={`${primary} mt-5`}>Go to your atlas</Link>
        </Show>
      </div>
      <p class="mt-4 flex items-center justify-center gap-1.5 text-xs text-muted-foreground"><ShieldCheck class="h-3.5 w-3.5" />
        By continuing you agree to the <Link to="/terms-of-use" class="text-primary hover:underline">Terms</Link> and <Link to="/privacy-policy" class="text-primary hover:underline">Privacy Policy</Link>.</p>
    </div>
  );
}

/** @public loaded by name from the router */
export const SignUp = () => <Login mode="signup" />;
/** @public loaded by name from the router */
export const ResetPassword = () => <Login mode="reset" />;
