/**
 * Better Auth endpoints the SPA uses to manage the signed-in profile (served at /api/authentication/*).
 * Errors come back as { code, message }; `AuthError.code` lets pages react (e.g. SESSION_EXPIRED).
 */
export class AuthError extends Error {
  code: string;
  constructor(code: string, message: string) { super(message); this.code = code; }
}

async function call<T>(path: string, body?: unknown, method = body === undefined ? "GET" : "POST"): Promise<T> {
  const r = await fetch(`/api/authentication${path}`, { method, credentials: "same-origin",
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body) });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new AuthError(data.code ?? String(r.status), data.message ?? `Request failed (${r.status})`);
  return data as T;
}

type AuthSession = { id: string; token: string; createdAt: string; updatedAt: string; expiresAt: string;
  ipAddress?: string | null; userAgent?: string | null };

export const authApi = {
  updateProfile: (b: { name?: string; homeCity?: string | null; isPublic?: boolean; showLevel?: boolean; allowWrites?: boolean }) =>
    call<{ status: boolean }>("/update-user", b),
  changeEmail: (newEmail: string) => call<{ status: boolean }>("/change-email", { newEmail, callbackURL: "/account?email=verified" }),
  currentSession: () => call<{ session: AuthSession } | null>("/get-session"),
  listSessions: () => call<AuthSession[]>("/list-sessions"),
  revokeSession: (token: string) => call<{ status: boolean }>("/revoke-session", { token }),
  revokeOtherSessions: () => call<{ status: boolean }>("/revoke-other-sessions", {}),
  deleteAccount: () => call<{ success: boolean }>("/delete-user", {}),
  signOut: () => call<{ success: boolean }>("/sign-out", {}),
};
