/**
 * The app's own clutter, the same on any cloud: expired sessions and sign-in links, old logs and meters, finished game
 * rooms, open-data facts and cached links nobody needs (Postgres, through the clear-out rules in storage-audit.ts).
 */
import * as audit from "../../features/storage-audit.js";
import { finding, type Finding, type Provider } from "../types.js";

export const app: Provider = {
  id: "app", label: "App data (Postgres)", scope: "app",
  async status() { return { id: "app", label: this.label, scope: "app", ready: true, why: "always on" }; },
  async plan(): Promise<Finding[]> {
    return (await audit.rowItems()).map((i) => ({ ...finding("app", i.id, i.label, i.what, [{ ref: i.id, label: `${i.count.toLocaleString()} rows`, bytes: i.bytes }], i.count) }));
  },
  async apply(f) {
    const done = (await audit.optimize([f.kind]))[f.kind] ?? 0;
    return { done, failed: 0, errors: [] };
  },
};
