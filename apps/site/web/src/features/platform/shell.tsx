/**
 * The platform section's frame: every page under /platform has the site's width, the same header, one sub-navigation
 * (Overview, Documentation with its pages, Gallery, Guidelines) and the Dashboard button, so a developer is always one
 * click from their apps.
 */
import type { JSX } from "@solidjs/web";
import { For, Show } from "solid-js";
import { Link, useLocation } from "@tanstack/solid-router";
import { LayoutDashboard } from "@lucide/solid";
import { PageHeader } from "~/components/Stat";
import { cn } from "~/lib/utils";

/** The app guidelines and developer terms developers accept to ask for review (server: extapi.ts GUIDELINES_VERSION). */
export const GUIDELINES_VERSION = "2026-11-20";

export const P = {
  home: "/platform", docs: "/platform/documentation", quickstart: "/platform/documentation/quickstart",
  libraries: "/platform/documentation/libraries", reference: "/platform/documentation/reference", examples: "/platform/documentation/examples", webhooks: "/platform/documentation/webhooks",
  gallery: "/platform/gallery", guidelines: "/platform/guidelines", dashboard: "/platform/dashboard", newApp: "/platform/dashboard/new",
  app: (id: string) => `/platform/dashboard/apps/${id}`,
} as const;

const NAV: { to: string; label: string; exact?: boolean }[] = [
  { to: P.home, label: "Overview", exact: true },
  { to: P.docs, label: "Getting started", exact: true },
  { to: P.quickstart, label: "Quick start" },
  { to: P.libraries, label: "Libraries" },
  { to: P.reference, label: "API reference" },
  { to: P.examples, label: "Examples" },
  { to: P.webhooks, label: "Webhooks" },
  { to: P.gallery, label: "Gallery" },
  { to: P.guidelines, label: "Guidelines" },
];

/** The Dashboard button, the same everywhere in the section. */
function DashboardButton(props: { class?: string }) {
  return (
    <Link to={P.dashboard as any} data-testid="open-dashboard"
      class={cn("inline-flex h-10 items-center gap-2 rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground hover:brightness-110", props.class)}>
      <LayoutDashboard class="h-4 w-4" aria-hidden="true" />Dashboard</Link>
  );
}

function PlatformNav() {
  const loc = useLocation();
  const on = (n: (typeof NAV)[number]) => (n.exact ? loc().pathname === n.to : loc().pathname.startsWith(n.to));
  return (
    <nav aria-label="Platform" class="-mt-2 mb-6 flex items-center gap-1.5 overflow-x-auto pb-1" data-testid="platform-nav">
      <For each={NAV}>{(n) => (
        <Link to={n.to as any} aria-current={on(n) ? "page" : undefined}
          class={cn("whitespace-nowrap rounded-full px-3.5 py-1.5 text-sm ring-1 transition", on(n) ? "bg-ice font-semibold text-primary ring-primary/40" : "ring-border hover:bg-muted")}>{n.label}</Link>)}</For>
    </nav>
  );
}

/** A page in the section: the site's full width, the poster header with breadcrumbs, the sub-navigation, then the page. */
export function PlatformPage(props: { title: JSX.Element; subtitle?: JSX.Element; crumbs?: { to: string; label: string }[]; actions?: JSX.Element;
  testid?: string; children: JSX.Element; nav?: boolean; wide?: boolean }) {
  return (
    <div class="space-y-8" data-testid={props.testid}>
      <PageHeader title={props.title} subtitle={props.subtitle}
        crumbs={<nav aria-label="Breadcrumb" class="flex flex-wrap items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.18em]">
          <Link to={P.home as any} class="text-open-bright hover:underline">Platform</Link>
          <For each={props.crumbs ?? []}>{(c) => <><span aria-hidden="true">/</span><Link to={c.to as any} class="hover:underline">{c.label}</Link></>}</For>
        </nav>}
        actions={<>{props.actions}<DashboardButton /></>} />
      <Show when={props.nav !== false}><PlatformNav /></Show>
      {props.children}
    </div>
  );
}

/** A documentation section with an anchor and a heading, the same rhythm on every docs page. */
export function DocSection(props: { id: string; title: string; lead?: JSX.Element; children: JSX.Element }) {
  return (
    <section id={props.id} aria-labelledby={`${props.id}-h`} class="scroll-mt-24 space-y-3">
      <h2 id={`${props.id}-h`} class="font-display text-2xl font-semibold tracking-tight">{props.title}</h2>
      <Show when={props.lead}><p class="text-[15px] leading-relaxed text-muted-foreground">{props.lead}</p></Show>
      {props.children}
    </section>
  );
}
