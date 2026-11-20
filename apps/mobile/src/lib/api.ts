/**
 * The few API calls the app makes, with the same rules as the web client libraries (web/public/sdk/): the bearer
 * token, an Idempotency-Key on every POST so a retried check-in is made once, and problem details turned into errors.
 * Shapes follow the OpenAPI document at /api/external/v1/openapi.json.
 */
import { randomUUID } from "expo-crypto";
import { useCallback } from "react";
import { API } from "./config";
import { useAuth } from "./auth";

export type Place = { id: string; name: string; category?: string | null; city?: string | null; country?: string | null; cc?: string | null; lat?: number; lng?: number; address?: string | null; distance_m?: number };
export type Checkin = { id: string; at: number; at_iso: string; utc_offset_minutes: number; note: string | null; with: string[]; source: string; editable?: boolean; place: Place };
export type CheckinQuery = { q?: string; source?: "internetadventurer" | "foursquare"; from?: string; to?: string; city?: string; before?: number; limit?: number };

export class ApiError extends Error {
  constructor(public status: number, public detail: string, public requestId?: string) { super(detail); }
}

export function useApi() {
  const { token, signOut } = useAuth();
  return useCallback(async <T,>(method: string, path: string, body?: unknown): Promise<T> => {
    const t = await token();
    if (!t) throw new ApiError(401, "Signed out.");
    const headers: Record<string, string> = { accept: "application/json", authorization: `Bearer ${t}` };
    if (body !== undefined) headers["content-type"] = "application/json";
    if (method === "POST") headers["idempotency-key"] = randomUUID();
    for (let attempt = 0; ; attempt++) {
      const r = await fetch(`${API}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
      if (r.ok) return (await r.json()) as T;
      if ((r.status === 429 || r.status >= 500) && method !== "PATCH" && attempt < 2) { await new Promise((ok) => setTimeout(ok, 600 * 2 ** attempt)); continue; }
      const p = await r.json().catch(() => ({} as any));
      if (r.status === 401) await signOut();
      throw new ApiError(r.status, p.detail ?? p.title ?? `Request failed (${r.status})`, p.request_id ?? r.headers.get("x-request-id") ?? undefined);
    }
  }, [token, signOut]);
}

export const qs = (q: Record<string, unknown>) => {
  const e = Object.entries(q).filter(([, v]) => v !== undefined && v !== null && v !== "");
  return e.length ? `?${e.map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`).join("&")}` : "";
};

export const when = (k: Checkin) => {
  // the check-in's own local time, from its UTC offset
  const d = new Date((k.at + k.utc_offset_minutes * 60) * 1000);
  return d.toLocaleString(undefined, { timeZone: "UTC", dateStyle: "medium", timeStyle: "short" });
};
