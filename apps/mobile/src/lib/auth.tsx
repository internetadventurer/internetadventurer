/**
 * Signing in: OAuth 2.1 with PKCE in the system browser (expo-auth-session), so the app never sees the member's
 * password. Tokens live in the device's keychain or keystore (expo-secure-store). An access token lasts an hour; it is
 * refreshed a minute before it runs out, and the refresh token rotates each time (the server ends the grant if an old
 * one is presented again). Signing out revokes the refresh token and forgets both.
 */
import * as AuthSession from "expo-auth-session";
import * as SecureStore from "expo-secure-store";
import * as WebBrowser from "expo-web-browser";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { CLIENT_ID, DISCOVERY, SCOPES } from "./config";

WebBrowser.maybeCompleteAuthSession();

type Tokens = { access: string; refresh?: string; expiresAt: number };
type Auth = {
  ready: boolean; signedIn: boolean; error: string | null; configured: boolean;
  signIn: () => Promise<void>; signOut: () => Promise<void>;
  /** A valid access token, refreshed first when it's about to run out; null when signed out. */
  token: () => Promise<string | null>;
};

const KEY = "ia.tokens";
const Ctx = createContext<Auth | null>(null);
export const redirectUri = AuthSession.makeRedirectUri({ native: "com.internetadventurer.app:/oauth", path: "oauth" });

const fromResponse = (t: AuthSession.TokenResponse, old?: Tokens): Tokens => ({
  access: t.accessToken, refresh: t.refreshToken ?? old?.refresh, expiresAt: Date.now() + (t.expiresIn ?? 3600) * 1000,
});

export function AuthProvider(props: { children: ReactNode }) {
  const [tokens, setTokens] = useState<Tokens | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const current = useRef<Tokens | null>(null);
  const refreshing = useRef<Promise<Tokens | null> | null>(null);

  const save = useCallback(async (t: Tokens | null) => {
    current.current = t;
    setTokens(t);
    if (t) await SecureStore.setItemAsync(KEY, JSON.stringify(t));
    else await SecureStore.deleteItemAsync(KEY);
  }, []);

  useEffect(() => {
    SecureStore.getItemAsync(KEY).then((raw) => { if (raw) { const t = JSON.parse(raw) as Tokens; current.current = t; setTokens(t); } })
      .catch(() => null).finally(() => setReady(true));
  }, []);

  const [request, , promptAsync] = AuthSession.useAuthRequest(
    { clientId: CLIENT_ID, scopes: SCOPES, redirectUri, usePKCE: true, responseType: AuthSession.ResponseType.Code }, DISCOVERY);

  const signIn = useCallback(async () => {
    setError(null);
    if (!request) return;
    const res = await promptAsync();
    if (res.type !== "success") { if (res.type === "error") setError(res.params.error_description ?? res.error?.message ?? "Sign-in didn't finish."); return; }
    try {
      const t = await AuthSession.exchangeCodeAsync({ clientId: CLIENT_ID, code: res.params.code, redirectUri, extraParams: { code_verifier: request.codeVerifier ?? "" } }, DISCOVERY);
      await save(fromResponse(t));
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  }, [request, promptAsync, save]);

  const signOut = useCallback(async () => {
    const t = current.current;
    if (t?.refresh) await AuthSession.revokeAsync({ clientId: CLIENT_ID, token: t.refresh, tokenTypeHint: AuthSession.TokenTypeHint.RefreshToken }, DISCOVERY).catch(() => false);
    await save(null);
  }, [save]);

  const token = useCallback(async () => {
    const t = current.current;
    if (!t) return null;
    if (t.expiresAt - Date.now() > 60_000) return t.access;
    if (!t.refresh) { await save(null); return null; }
    // one refresh at a time: the refresh token rotates, so two at once would end the grant
    refreshing.current ??= AuthSession.refreshAsync({ clientId: CLIENT_ID, refreshToken: t.refresh }, DISCOVERY)
      .then(async (r) => { const n = fromResponse(r, t); await save(n); return n; })
      .catch(async () => { await save(null); return null; })
      .finally(() => { refreshing.current = null; });
    return (await refreshing.current)?.access ?? null;
  }, [save]);

  const value = useMemo<Auth>(() => ({ ready, signedIn: Boolean(tokens), error, configured: Boolean(CLIENT_ID), signIn, signOut, token }),
    [ready, tokens, error, signIn, signOut, token]);
  return <Ctx.Provider value={value}>{props.children}</Ctx.Provider>;
}

export function useAuth(): Auth {
  const a = useContext(Ctx);
  if (!a) throw new Error("useAuth outside AuthProvider");
  return a;
}
