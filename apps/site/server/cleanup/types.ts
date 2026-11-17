/**
 * The clean-up's vocabulary, shared by every provider. A provider is one place where stale things pile up (the app's
 * own data, the object store, the hosting platform, the database platform, CI); each one only knows how to find and
 * remove its own clutter, so moving to another cloud means swapping a provider, never touching the runner.
 */

/** How hard to clean. Normal keeps comfortable history; aggressive (low-cost and minimal modes) keeps the bare minimum. */
export type Policy = {
  aggressive: boolean;
  mode: string;
  deployments: { keep: number; previewDays: number; failedDays: number };
  backups: { keep: Record<string, number> | null; manualMaxAgeDays: number | null };
  cacheDays: number;          // offline-mode copies under cache/ not rewritten for this long
  rollupDays: number;         // daily community roll-ups (the 1st of each month always stays)
  multipartDays: number;      // unfinished multipart uploads
  ci: { runDays: number; keepRunsPerWorkflow: number; artifactDays: number; cacheDays: number };
  branchDays: number;         // database branches other than the main one
};

/** One thing to remove (or a batch of rows, for database rules). */
export type Target = { ref: string; label: string; at?: number | null; bytes?: number };
/** A kind of clutter one provider found, with everything it would remove. */
export type Finding = { provider: string; kind: string; label: string; why: string; targets: Target[]; count: number; bytes: number };
export type Outcome = { done: number; failed: number; errors: string[] };

type Scope = "app" | "storage" | "platform" | "database" | "ci";
type Status = { id: string; label: string; scope: Scope; ready: boolean; why: string };

export interface Provider {
  id: string;
  label: string;
  scope: Scope;
  /** Whether it applies here and has what it needs (a key, a platform), and if not, what to set. */
  status(): Promise<Status>;
  /** Everything stale under this policy. Must not change anything. */
  plan(p: Policy): Promise<Finding[]>;
  /** Remove one finding's targets, stopping at the deadline (ms since epoch); the next run picks up the rest. */
  apply(f: Finding, p: Policy, deadline: number): Promise<Outcome>;
}

export const DAY = 86_400;
export const nowS = () => Math.floor(Date.now() / 1000);
/** Build a finding from targets (count and bytes summed). */
export const finding = (provider: string, kind: string, label: string, why: string, targets: Target[], count?: number): Finding =>
  ({ provider, kind, label, why, targets, count: count ?? targets.length, bytes: targets.reduce((a, t) => a + (t.bytes ?? 0), 0) });
/** Run fn over items until the deadline, counting successes and keeping the first few errors. */
export async function each<T>(items: T[], deadline: number, fn: (t: T) => Promise<unknown>): Promise<Outcome> {
  const out: Outcome = { done: 0, failed: 0, errors: [] };
  for (const t of items) {
    if (Date.now() > deadline) break;
    try { await fn(t); out.done++; } catch (e: any) { out.failed++; if (out.errors.length < 5) out.errors.push(String(e?.message ?? e).slice(0, 200)); }
  }
  return out;
}
