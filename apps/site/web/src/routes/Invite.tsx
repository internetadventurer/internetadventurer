/** /invite/$token: an invite link someone shared. Shows who sent it; members accept, visitors sign in or join first. */
import { useMutation, useQuery } from "@tanstack/solid-query";
import { Link, useParams } from "@tanstack/solid-router";
import { Show } from "solid-js";
import { errText, get, post } from "~/lib/api";
import { LOGIN, SIGNUP, approved, useSession } from "~/lib/session";
import { Card, CardContent } from "~/components/ui/card";
import { Button } from "~/components/ui/button";
import { Skeleton } from "~/components/ui/skeleton";

export default function Invite() {
  const params = useParams({ strict: false }) as () => { token: string };
  const ses = useSession();
  const q = useQuery(() => ({ queryKey: ["invite", params().token], queryFn: () => get(`/api/v1/public/invite/${encodeURIComponent(params().token)}`) }));
  const accept = useMutation(() => ({ mutationFn: () => post(`/api/v1/invite/${encodeURIComponent(params().token)}`, {}) }));
  const back = () => `?next=${encodeURIComponent(`/invite/${params().token}`)}`;
  return (
    <div class="mx-auto max-w-lg py-10">
      <Show when={q.data} fallback={<Skeleton class="h-48" />}>
        <Card data-testid="invite"><CardContent class="space-y-4 py-8 text-center">
          <Show when={q.data.valid} fallback={<p>This invite link has expired or has already been used. Ask for a new one.</p>}>
            <Show when={!accept.data} fallback={<><p class="text-lg font-semibold">You're connected with {accept.data.with.name}.</p>
              <p class="text-sm text-muted-foreground">Choose how much they see of your travels in your circles.</p>
              <Link to="/circles" class="text-primary hover:underline">Open your circles →</Link></>}>
              <p class="text-lg"><b>{q.data.from.name}</b> invited you to connect on Internet Adventurer.</p>
              <p class="text-sm text-muted-foreground">You'll each choose how much the other sees: nothing, countries, cities or exact places. You can change it or disconnect any time.</p>
              <Show when={ses.data?.user} fallback={<div class="flex justify-center gap-2">
                <a href={`${LOGIN}${back()}`} class="rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground">Sign in to accept</a>
                <a href={`${SIGNUP}${back()}`} class="rounded-full border px-4 py-2 text-sm font-semibold">Create an account</a></div>}>
                <Show when={approved(ses.data)} fallback={<p class="text-sm">Your account is waiting for approval; open this link again once it's approved.</p>}>
                  <Button onClick={() => accept.mutate()} disabled={accept.isPending}>Accept and connect</Button>
                </Show>
              </Show>
              <Show when={accept.error}><p role="alert" class="text-sm text-bad">{errText(accept.error)}</p></Show>
            </Show>
          </Show>
        </CardContent></Card>
      </Show>
    </div>
  );
}
