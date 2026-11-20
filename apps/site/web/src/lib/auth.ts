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
  currentSession: () => call<{ session: AuthSession; user?: { twoFactorEnabled?: boolean } } | null>("/get-session"),
  listAccounts: () => call<{ providerId: string }[]>("/list-accounts"),
  listSessions: () => call<AuthSession[]>("/list-sessions"),
  revokeSession: (token: string) => call<{ status: boolean }>("/revoke-session", { token }),
  revokeOtherSessions: () => call<{ status: boolean }>("/revoke-other-sessions", {}),
  deleteAccount: () => call<{ success: boolean }>("/delete-user", {}),
  signOut: () => call<{ success: boolean }>("/sign-out", {}),
};

/**
 * Passkeys (Better Auth passkey plugin): the browser's WebAuthn prompt via @simplewebauthn/browser, with the options
 * and the check done by the server. A passkey sign-in never asks for a two-step code.
 */
export type Passkey = { id: string; name?: string | null; createdAt: string; deviceType: string; backedUp: boolean };
export const passkeyApi = {
  list: () => call<Passkey[]>("/passkey/list-user-passkeys"),
  remove: (id: string) => call<{ status: boolean }>("/passkey/delete-passkey", { id }),
  async add(name?: string) {
    const { startRegistration } = await import("@simplewebauthn/browser");
    const q = name ? `?name=${encodeURIComponent(name)}` : "";
    const optionsJSON = await call<Parameters<typeof startRegistration>[0]["optionsJSON"]>(`/passkey/generate-register-options${q}`);
    const response = await startRegistration({ optionsJSON });
    return call<Passkey>("/passkey/verify-registration", { response, name });
  },
  /** Sign in with a passkey; `autofill` offers it from the email field's suggestions instead of a prompt. */
  async signIn(autofill = false) {
    const { startAuthentication } = await import("@simplewebauthn/browser");
    const optionsJSON = await call<Parameters<typeof startAuthentication>[0]["optionsJSON"]>("/passkey/generate-authenticate-options");
    const response = await startAuthentication({ optionsJSON, useBrowserAutofill: autofill });
    return call<{ session: unknown }>("/passkey/verify-authentication", { response });
  },
};

/**
 * Two-step sign-in (Better Auth two-factor plugin): an authenticator app and one-time backup codes. Members without a
 * password turn it on without one; members with a password confirm with it.
 */
export const twoStepApi = {
  enable: (password?: string) =>
    call<{ totpURI: string; backupCodes: string[] }>("/two-factor/enable", { ...(password ? { password } : {}), issuer: "Internet Adventurer" }),
  verifyTotp: (code: string, trustDevice = false) => call<{ token?: string }>("/two-factor/verify-totp", { code, trustDevice }),
  verifyBackupCode: (code: string, trustDevice = false) => call<{ token?: string }>("/two-factor/verify-backup-code", { code, trustDevice }),
  disable: (password?: string) => call<{ status: boolean }>("/two-factor/disable", password ? { password } : {}),
  newBackupCodes: (password?: string) => call<{ backupCodes: string[] }>("/two-factor/generate-backup-codes", password ? { password } : {}),
};
