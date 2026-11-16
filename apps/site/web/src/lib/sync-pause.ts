/** Sync pause helpers, kept apart from the sync panel so the app shell can use them without loading it. */
/** "14:05 (in 23 min)" in the viewer's own time zone. */
export const resumes = (until: number) => {
  const mins = Math.max(1, Math.round((until * 1000 - Date.now()) / 60_000));
  const at = new Date(until * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  return `${at} (in ${mins < 90 ? `${mins} min` : `${Math.round(mins / 60)} h`})`;
};
/** A pause from the snapshot that's still in force (a stale one whose window passed is just "resuming"). */
export const activePause = (p: any) => (p && p.until * 1000 > Date.now() ? p : null);
