import { useQuery } from "@tanstack/solid-query";
import { For, Show } from "solid-js";
import { Sparkles } from "@lucide/solid";
import { get } from "~/lib/api";

// ------------------------------------------------------------------------------------- personality ---
/** For Your story: the travel archetype your habits add up to. */
export function Personality() {
  const q = useQuery(() => ({ queryKey: ["personality"], queryFn: () => get("/api/v1/story/personality"), staleTime: 600_000 }));
  return (
    <Show when={q.data?.personality}>{(p) => (
      <section class="poster-band mb-6 rounded-[24px] p-5 text-white md:p-6" data-testid="personality">
        <div class="eyebrow text-mint"><Sparkles class="mr-1 inline h-3.5 w-3.5" />Your travel personality</div>
        <h2 class="font-display mt-1 text-3xl font-semibold">{p().archetype}</h2>
        <p class="mt-1 text-sm text-white/75">{p().summary}</p>
        <div class="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          <For each={p().traits}>{(t: any) => (
            <div><div class="flex justify-between text-xs"><span>{t.label}</span><span>{t.score}</span></div>
              <div class="mt-1 h-1.5 overflow-hidden rounded-full bg-white/15"><div class="h-full rounded-full bg-mint" style={{ width: `${t.score}%` }} /></div></div>)}</For>
        </div>
        <p class="mt-3 text-[11px] text-white/50">{p().note}</p>
      </section>)}</Show>
  );
}

