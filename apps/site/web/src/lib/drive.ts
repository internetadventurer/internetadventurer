/** Save a file to the member's Google Drive (drive.file scope: the app only ever sees files it created), in the browser,
 * with Google Identity Services. Needs GOOGLE_CLIENT_ID on the server (served by /api/v1/public/config). */
import { get } from "~/lib/api";

let config: Promise<{ google_client_id: string | null; gmaps_exact: boolean }> | undefined;
const publicConfig = () => (config ??= get("/api/v1/public/config"));

let gis: Promise<any> | undefined;
const loadGis = () => (gis ??= new Promise((ok, fail) => {
  const s = document.createElement("script");
  s.src = "https://accounts.google.com/gsi/client"; s.async = true;
  s.onload = () => ok((window as any).google); s.onerror = () => { gis = undefined; fail(new Error("Couldn't load Google sign-in")); };
  document.head.append(s);
}));

let token: { value: string; until: number } | null = null;
async function accessToken(): Promise<string> {
  if (token && token.until > Date.now()) return token.value;
  const { google_client_id } = await publicConfig();
  if (!google_client_id) throw new Error("Google Drive isn't set up on this site yet");
  const google = await loadGis();
  return new Promise((ok, fail) => {
    const client = google.accounts.oauth2.initTokenClient({ client_id: google_client_id, scope: "https://www.googleapis.com/auth/drive.file",
      callback: (r: any) => { if (r.error) return fail(new Error(r.error_description ?? r.error));
        token = { value: r.access_token, until: Date.now() + (Number(r.expires_in ?? 3600) - 60) * 1000 }; ok(r.access_token); },
      error_callback: (e: any) => fail(new Error(e?.message ?? "Google sign-in was closed")) });
    client.requestAccessToken();
  });
}

/** Upload a file to Drive; returns its Drive link. */
export async function saveToDrive(name: string, body: Blob, mime: string): Promise<{ id: string; url: string }> {
  const t = await accessToken();
  const form = new FormData();
  form.append("metadata", new Blob([JSON.stringify({ name, mimeType: mime })], { type: "application/json" }));
  form.append("file", body);
  const r = await fetch("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,webViewLink",
    { method: "POST", headers: { Authorization: `Bearer ${t}` }, body: form });
  if (r.status === 401) token = null;
  if (!r.ok) throw new Error(`Drive said ${r.status}`);
  const j = await r.json();
  return { id: j.id, url: j.webViewLink ?? `https://drive.google.com/file/d/${j.id}/view` };
}
