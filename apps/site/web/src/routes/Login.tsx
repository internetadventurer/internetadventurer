import { Link, useSearch } from "@tanstack/solid-router";
import { Show } from "solid-js";
import { LogIn, ShieldCheck } from "@lucide/solid";
import { FOURSQUARE, useSession } from "~/lib/session";
import { Logo } from "~/components/Logo";

const REASONS: Record<string, string> = {
  denied: "Foursquare sign-in was cancelled.",
  access_denied: "Foursquare sign-in was cancelled.",
  state_mismatch: "That sign-in link expired. Please try again.",
  state_not_found: "That sign-in link expired. Please try again.",
  please_restart_the_process: "That sign-in link expired. Please try again.",
  invalid_code: "Foursquare didn't accept the sign-in. Please try again.",
  oauth_code_verification_failed: "Foursquare didn't accept the sign-in. Please try again.",
  unable_to_get_user_info: "We couldn't finish signing you in. Please try again.",
  token_error: "Foursquare didn't accept the sign-in. Please try again.",
  signin_error: "We couldn't finish signing you in. Please try again.",
  banned_user: "Your beta request wasn't approved. Check your email for the reason.",
  not_configured: "Sign-in isn't set up on this server yet (Foursquare app id and secret).",
};

/** /authentication/login: the one place every "Sign in" link points to. */
export default function Login() {
  const search = useSearch({ strict: false }) as () => Record<string, string>;
  const ses = useSession();
  const error = () => {
    const e = search().error;
    return e ? REASONS[e.split(":")[0]] ?? "Sign-in failed. Please try again." : null;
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
      </>}>
        <p class="mt-3 text-sm text-white/70">You're signed in as <b>{ses.data!.user.name}</b>.</p>
        <Link to="/" class="aurora mt-6 inline-flex items-center gap-2 rounded-full px-6 py-3 text-sm font-semibold">Go to your atlas</Link>
      </Show>
      <p class="mt-6 text-xs text-white/60">By continuing you agree to the <Link to="/terms-of-use" class="text-mint hover:underline">Terms of Use</Link> and{" "}
        <Link to="/privacy-policy" class="text-mint hover:underline">Privacy Policy</Link>.</p>
    </div>
  );
}
