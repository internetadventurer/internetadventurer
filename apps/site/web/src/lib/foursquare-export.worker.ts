/// <reference lib="webworker" />
/** Reads a Foursquare export off the main thread (lib/foursquare-export.ts), so a large zip never freezes the page. */
import { readExport } from "./foursquare-export";

self.onmessage = async (e: MessageEvent<{ files: File[] }>) => {
  try { postMessage(await readExport(e.data.files)); }
  catch (err) { postMessage({ error: err instanceof Error ? err.message : String(err) }); }
};
