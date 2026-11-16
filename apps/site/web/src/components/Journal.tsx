import { For, Show } from "solid-js";
import { Aperture, Camera, Users } from "@lucide/solid";

/** A trip journal: intro, then each day's write-up with its checkins, shouts, companions and photos.
 *  `photoUrl` decides where photos load from (the member's own proxy, or a shared link's). */
export function Journal(props: { journal: any; photoUrl: (id: string, thumb?: boolean) => string }) {
  const j = () => props.journal;
  return (
    <article class="space-y-6">
      <p class="text-[15px] leading-relaxed">{j().intro}</p>
      <Show when={j().people?.length}>
        <p class="flex items-center gap-2 text-sm text-muted-foreground"><Users class="h-4 w-4" />With {j().people.join(", ")}</p>
      </Show>
      <For each={j().days}>{(d: any) => (
        <section class="rounded-2xl border bg-card p-5">
          <h3 class="font-display text-lg font-semibold">Day {d.day} · {d.weekday} {d.date}</h3>
          <p class="mt-1 text-sm text-muted-foreground">{d.text}</p>
          <ol class="mt-4 space-y-3">
            <For each={d.entries}>{(e: any) => (
              <li class="flex gap-3 text-sm">
                <span class="w-12 shrink-0 tabular-nums text-muted-foreground">{e.time}</span>
                <div class="min-w-0 flex-1">
                  <div><b>{e.venue}</b><Show when={e.landmark}><span class="ml-1.5 rounded-full bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary">{e.landmark}</span></Show><Show when={e.category || e.city || e.neighborhood}><span class="text-muted-foreground"> · {[e.category, e.neighborhood, e.city].filter(Boolean).join(" · ")}</span></Show></div>
                  <Show when={e.shout}><p class="mt-0.5 italic">“{e.shout}”</p></Show>
                  <Show when={e.with?.length}><p class="mt-0.5 text-xs text-muted-foreground">with {e.with.join(", ")}</p></Show>
                  <Show when={e.photos?.length}>
                    <div class="mt-2 flex flex-wrap gap-2">
                      <For each={e.photos}>{(p: any) => (
                        <a href={props.photoUrl(p.id)} target="_blank" rel="noopener">
                          <img src={props.photoUrl(p.id, true)} alt={`Photo at ${e.venue ?? "a stop"}${e.neighborhood ? `, ${e.neighborhood}` : ""}`} loading="lazy"
                            class="h-28 w-28 rounded-lg object-cover ring-1 ring-border" />
                        </a>
                      )}</For>
                    </div>
                  </Show>
                </div>
              </li>
            )}</For>
          </ol>
          <Show when={d.instagram?.length}>
            <div class="mt-4 border-t pt-3" data-testid="journal-instagram">
              <p class="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground"><Aperture class="h-3.5 w-3.5" />Your Instagram</p>
              <div class="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <For each={d.instagram}>{(p: any) => (
                  <figure class="min-w-0 text-xs">
                    <Show when={p.picture} fallback={<div class="flex h-28 items-center justify-center rounded-lg bg-muted text-muted-foreground">{p.media_type === "VIDEO" ? "Video" : "Post"}</div>}>
                      <a href={p.permalink ?? props.photoUrl(`ig-${p.id}`)} target="_blank" rel="noopener">
                        <img src={props.photoUrl(`ig-${p.id}`, true)} alt={p.caption ? `Instagram: ${p.caption.slice(0, 80)}` : `Instagram post${p.venue ? ` at ${p.venue}` : ""}`}
                          loading="lazy" class="aspect-square w-full rounded-lg object-cover ring-1 ring-border" />
                      </a>
                    </Show>
                    <figcaption class="mt-1 text-muted-foreground"><span class="tabular-nums">{p.time}</span>{p.venue ? ` · ${p.venue}` : ""}
                      <Show when={p.caption}><span class="mt-0.5 line-clamp-2 block text-foreground">{p.caption}</span></Show></figcaption>
                  </figure>
                )}</For>
              </div>
            </div>
          </Show>
        </section>
      )}</For>
      <Show when={j().photos}><p class="flex items-center gap-1.5 text-xs text-muted-foreground"><Camera class="h-3.5 w-3.5" />
        Photos are shown from Foursquare.</p></Show>
      <Show when={j().instagram}><p class="flex items-center gap-1.5 text-xs text-muted-foreground"><Aperture class="h-3.5 w-3.5" />
        Your Instagram posts are shown only to you, never on a shared journal.</p></Show>
    </article>
  );
}
