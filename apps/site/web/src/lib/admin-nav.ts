/** The admin's sections, grouped by the job at hand. One list drives the sidebar's sub-menu, the mobile tabs and each page's header. */
import { useQuery } from "@tanstack/solid-query";
import { get } from "./api";
import { Activity, Archive, BookOpen, Code2, Cog, Coins, Database, FilePen, Gauge, LayoutDashboard, Library, ListChecks, Shield, Target, Users } from "@lucide/solid";

export type AdminSection = { id: string; label: string; icon: typeof Activity; what: string };
export const ADMIN_GROUPS: { label: string; sections: AdminSection[] }[] = [
  { label: "Start", sections: [
    { id: "overview", label: "Overview", icon: LayoutDashboard, what: "Who's waiting, how the site is doing, what it costs, and what needs attention." },
    { id: "setup", label: "Setup", icon: ListChecks, what: "The getting-started checklist, and a health check after that." },
    { id: "docs", label: "Docs", icon: BookOpen, what: "Every guide and runbook: deploying, running, troubleshooting, the architecture, the API and the product docs. Search them all." }] },
  { label: "People", sections: [
    { id: "members", label: "Members", icon: Users, what: "Approve, deny and help explorers." },
    { id: "analytics", label: "Analytics", icon: Activity, what: "Anonymous page views, flows, errors and slow routes." },
    { id: "kpis", label: "KPIs", icon: Target, what: "The product's measures: archive, editorial, audience and quality, the privacy incident log, and accuracy checks." },
    { id: "developers", label: "Developers", icon: Code2, what: "Every app on the platform: the review queue, approve, reject, suspend, the allowlist, limits, the gallery and API usage." }] },
  { label: "Run", sections: [
    { id: "operations", label: "Operations", icon: Gauge, what: "Builds, the sync fleet, search engines, research, the map and CLI tokens." },
    { id: "data", label: "Data", icon: Database, what: "How fresh every dataset is, and refreshing it." },
    { id: "sources", label: "Sources", icon: Library, what: "Every restricted source and use case: its level, the reason for each change, purge, and members' suggestions to review." },
    { id: "costs", label: "Costs", icon: Coins, what: "Spend by provider, the forecast, low-cost modes and storage savings." }] },
  { label: "Protect", sections: [
    { id: "security", label: "Security", icon: Shield, what: "Sign-in protection, rate limits and the Content-Security-Policy." },
    { id: "backups", label: "Backups", icon: Archive, what: "Backups, restore, the media archive and both storage buckets." }] },
  { label: "Configure", sections: [
    { id: "content", label: "Content", icon: FilePen, what: "Pages, emails, public files, images and data files: edit, compare versions, restore or reset to the default." },
    { id: "settings", label: "Settings", icon: Cog, what: "Every setting, and the environment's keys by name." }] },
];
export const ADMIN_SECTIONS = ADMIN_GROUPS.flatMap((g) => g.sections);
export const adminPath = (id: string) => (id === "overview" ? "/administration" : `/administration/${id}`);
/** The section a path is in (/administration → overview). */
export const adminSectionOf = (path: string) => {
  const m = path.match(/^\/administration(?:\/([^/]+))?/);
  return m ? ADMIN_SECTIONS.find((s) => s.id === (m[1] ?? "overview")) ?? ADMIN_SECTIONS[0] : null;
};

/** What waits for the administrator, by section (members asking to join, apps asking for review): the badges on Admin's menu. */
export const useAdminQueue = (on: () => boolean) =>
  useQuery(() => ({ queryKey: ["admin-queue"], queryFn: () => get<Record<string, number>>("/api/v1/admin/queue"), enabled: on(), staleTime: 60_000, refetchInterval: 120_000 }));
