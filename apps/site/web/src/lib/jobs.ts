/**
 * Background ZIP jobs (full backup, photo ZIPs) run in a Web Worker, one at a time. The job's state is a module-level
 * signal, so its progress stays visible (Layout shows it) while the member keeps using the app.
 */
import { createSignal } from "solid-js";
import type { Job, Msg } from "./backup.worker";

export type JobState = { label: string; phase: string; done: number; total: number; status: "running" | "done" | "error";
  message?: string };

const [job, setJob] = createSignal<JobState | null>(null);
export { job };
let worker: Worker | null = null;

const save = (blob: Blob, name: string) => {
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
};

/** Start a job unless one is already running; resolves when the ZIP has been handed to the browser. */
export function startJob(label: string, spec: Job): Promise<void> {
  if (job()?.status === "running") return Promise.reject(new Error("Another download is still being prepared."));
  setJob({ label, phase: "Starting", done: 0, total: 0, status: "running" });
  worker = new Worker(new URL("./backup.worker.ts", import.meta.url), { type: "module" });
  return new Promise((resolve, reject) => {
    worker!.onmessage = (e: MessageEvent<Msg>) => {
      const m = e.data;
      if (m.type === "progress") setJob((j) => j && { ...j, phase: m.phase, done: m.done, total: m.total });
      else if (m.type === "done") {
        save(m.blob, m.name);
        setJob((j) => j && { ...j, status: "done", message: m.failed ? `${m.failed} photos couldn't be fetched` : "Download ready" });
        worker?.terminate(); worker = null; resolve();
      } else {
        setJob((j) => j && { ...j, status: "error", message: m.message });
        worker?.terminate(); worker = null; reject(new Error(m.message));
      }
    };
    worker!.onerror = (e) => { setJob((j) => j && { ...j, status: "error", message: e.message }); worker?.terminate(); worker = null; reject(e); };
    worker!.postMessage(spec);
  });
}

export function cancelJob() {
  worker?.terminate(); worker = null;
  setJob(null);
}
export const dismissJob = () => { if (job()?.status !== "running") setJob(null); };
