import { ImportsCard } from "~/components/Imports";
import { PhotoLibrariesCard } from "~/components/PhotoLibraries";
import { SavedListsCard } from "~/components/SavedLists";
import { StravaCard } from "~/components/Strava";
import { HeldOutCard } from "~/components/HeldOut";
import { OwnBackupCard } from "~/components/OwnBackup";
import { errText } from "../lib/api";
import { useMutation, useQuery, useQueryClient } from "@tanstack/solid-query";
import { historyUrl, userUrl } from "~/lib/fsq";
import { Link, useRouter } from "@tanstack/solid-router";
import { createSignal, For, onSettled, Show } from "solid-js";
import { clearOffline } from "~/components/Layout";
import { Activity, Camera, Download, Globe2, KeyRound, ListPlus, Lock, Mail, Monitor, ShieldCheck, Trash2, UserRound } from "@lucide/solid";
import { renderSVG } from "uqr";
import { AuthError, authApi, passkeyApi, twoStepApi } from "~/lib/auth";
import { job, startJob } from "~/lib/jobs";
import { del, get, put } from "~/lib/api";
import { LOGIN, useSession } from "~/lib/session";
import { ListPublisher, SELF, SyncProgress } from "~/components/SyncPanel";
import { Card, CardContent, CardHeader } from "~/components/ui/card";
import { Button } from "~/components/ui/button";
import { Badge } from "~/components/ui/badge";
import { Input } from "~/components/ui/input";
import { ConnectedApps } from "~/components/ConnectedApps";
import { Suggestions } from "~/components/Suggestions";
import { PageHeader } from "~/components/Stat";

export function Toggle(props: { on: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button role="switch" aria-checked={props.on ? "true" : "false"} aria-label={props.label} disabled={props.disabled}
      onClick={() => props.onChange(!props.on)}
      class={`relative h-6 w-11 shrink-0 rounded-full transition ${props.on ? "bg-primary" : "bg-muted-foreground/30"}`}>
      <span class={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${props.on ? "left-[22px]" : "left-0.5"}`} />
    </button>
  );
}

/** Account page. Profile, email, sessions and deletion go through Better Auth (/api/authentication/*); the administrator can't be deleted. */
export default function Account() {
  const ses = useSession();
  // arriving from the "your archive" email: go straight to the download
  onSettled(() => { if (location.search.includes("archive=1")) setTimeout(() => document.getElementById("archive")?.scrollIntoView({ behavior: "smooth" }), 600); });
  const qc = useQueryClient();
  const u = () => ses.data?.user;
  const settings = useMutation(() => ({ mutationFn: (b: Parameters<typeof authApi.updateProfile>[0]) => authApi.updateProfile(b),
    onSettled: () => qc.invalidateQueries({ queryKey: ["session"] }) }));
  const [confirmDelete, setConfirmDelete] = createSignal(false);
  const del = useMutation(() => ({ mutationFn: () => authApi.deleteAccount(), onSuccess: () => { location.href = "/"; } }));
  const delError = () => del.error instanceof AuthError && del.error.code === "SESSION_EXPIRED"
    ? "For safety, deleting needs a recent sign-in. Sign in again, then delete." : del.error ? errText(del.error) : "";
  const busy = () => job()?.status === "running";
  const exp = useMutation(() => ({ mutationFn: (photos: boolean) => startJob(photos ? "Full backup with photos" : "Data backup", { kind: "backup", photos }) }));
  return (
    <Show when={u()} fallback={<Card class="p-6">Sign in to manage your account. <a href={LOGIN} class="font-medium text-primary">Sign in →</a></Card>}>
      <PageHeader title="Account" subtitle={<>Signed in as <b>{u().name}</b> · @{u().handle}</>}
        actions={<Show when={u().fsq_id}><a href={userUrl(u().fsq_id)} target="_blank" rel="noopener" class="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium ring-1 ring-border hover:bg-muted">Your Foursquare profile ↗</a>
          <a href={historyUrl(u().fsq_id)} target="_blank" rel="noopener" class="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium ring-1 ring-border hover:bg-muted">Your checkin history ↗</a></Show>} />
      <div class="grid gap-4 lg:grid-cols-2">
        <Card><CardHeader title="You" subtitle="Your account and its status" />
          <CardContent class="space-y-3 text-sm">
            <div class="flex items-center gap-3">
              <Show when={u().photo}><img src={u().photo} alt="" class="h-12 w-12 rounded-full" referrerpolicy="no-referrer" /></Show>
              <div><div class="font-semibold">{u().name}</div><div class="text-muted-foreground">{u().home_city ?? ""}</div></div>
              <Badge variant={u().status === "approved" ? "ok" : "warn"} class="ml-auto">{u().status === "approved" ? (u().is_owner ? "owner" : "approved") : "pending approval"}</Badge>
            </div>
            <Show when={u().status !== "approved"}><p class="text-muted-foreground">{u().status === "rejected"
              ? `Beta access wasn't approved${u().status_reason ? `: ${u().status_reason}` : "."}`
              : "Your beta access is waiting for approval. You can still export or delete your account below."}</p></Show>
          </CardContent></Card>
        <ConnectionsCard />
        <DevicesCard />
        {/* members only (the API answers pending accounts 403); anyone can still subscribe on the newsletter page */}
        <Show when={u().status === "approved"}><NewsletterCard /></Show>
        <ImportsCard />
        <PhotoLibrariesCard />
        <SavedListsCard />
        <StravaCard />
        <HeldOutCard />

        <ProfileCard user={u()} />
        <EmailCard user={u()} />
        <SecurityCard />
        <SessionsCard />

        <Card><CardHeader title="Privacy" subtitle="You choose what the community sees" />
          <CardContent class="space-y-5 text-sm">
            <div class="flex gap-4" data-testid="account-profile-link">
              <div><div class="flex items-center gap-1.5 font-semibold">{u().public ? <Globe2 class="h-4 w-4" /> : <Lock class="h-4 w-4" />}Your profile page</div>
                <p class="mt-1 text-muted-foreground">Choose your username and who sees each part of your page: the public, members, chosen circles or only you.
                  Public travel totals also list you on the community board. Never your individual check-ins unless you share them.</p>
                <Link to="/profile" class="mt-2 inline-block font-medium text-primary hover:underline">Edit your profile and its privacy</Link></div>
            </div>
            <div class="flex gap-4">
              <Toggle on={!!u().allow_writes} label="Foursquare writes" onChange={(v) => settings.mutate({ allowWrites: v })} />
              <div><div class="font-semibold">Save & publish on my Foursquare account</div>
                <p class="mt-1 text-muted-foreground">Off by default. When on, the sync may add best-of places to your Saved list, and publishes only the "Best of" lists you choose below. Turning it off stops all writes immediately.</p></div>
            </div>
            <p class="text-xs text-muted-foreground">See the <Link to="/privacy-policy" class="text-primary">Privacy Policy</Link> and{" "}
              <Link to="/terms-of-use" class="text-primary">Terms of Use</Link>.</p>
          </CardContent></Card>

        <Show when={u().status === "approved"}><div id="connected-apps"><ConnectedApps testid="account-connected-apps" /></div><Suggestions /></Show>

        <Show when={u().status === "approved"}>
          <Card><CardHeader title={<><Activity class="mr-1.5 inline h-4 w-4" />Sync & progress</>} subtitle="Your Foursquare history, kept up to date while this site is open and daily" />
            <CardContent><SyncProgress target={SELF} /></CardContent></Card>
          <Card><CardHeader title={<><ListPlus class="mr-1.5 inline h-4 w-4" />Best-of lists on Foursquare</>} subtitle="Publish curated lists to your own account" />
            <CardContent><ListPublisher target={SELF} writes={!!u().allow_writes} /></CardContent></Card>
        </Show>

        <Show when={u().status === "approved"}><PhotoHistory /></Show>

        <Card id="archive" data-testid="my-archive"><CardHeader title="Your archive: download your permanent record" subtitle="Everything you've synced, yours to keep forever, even if any app goes away" />
          <CardContent class="space-y-3 text-sm">
            <p class="text-muted-foreground">Every synced table as JSON Lines (including the raw Foursquare responses: checkins, lists, friends,
              tips, mayorships, photo library), your stats, friends and habits, trips, and your checkins and saved places as GeoJSON and
              KML for maps, plus a plain-JSON <b>record/</b> folder (checkins, places, lists, passport, collections, stickers, every year),
              the community roll-up, everything else of yours (contributions, circles, trips, devices), and a PDF of your life in places. With photos, every photo is included as the original file.
              It's built in the background: keep using the site while it runs (progress shows in the corner); keep this tab open until it downloads.</p>
            <div class="flex flex-wrap items-center gap-3">
              <Button disabled={busy()} onClick={() => exp.mutate(true)}><Download class="h-4 w-4" />Full backup with photos</Button>
              <Button variant="outline" disabled={busy()} onClick={() => exp.mutate(false)}><Download class="h-4 w-4" />Data only (smaller)</Button>
              <a href="/api/v1/account/life.pdf" class="inline-flex h-9 items-center gap-2 rounded-full px-4 text-sm ring-1 ring-border hover:bg-muted"><Download class="h-4 w-4" />Your life in places (PDF)</a>
              <a href="/api/v1/public/archive/community.json" download="internetadventurer-community.json" class="inline-flex h-9 items-center gap-2 rounded-full px-4 text-sm ring-1 ring-border hover:bg-muted"><Download class="h-4 w-4" />Community roll-up (JSON)</a>
              <Show when={exp.isError}><span class="text-bad">Backup failed: {errText(exp.error)}</span></Show>
            </div>
          </CardContent></Card>

        <OwnBackupCard />

        <Show when={u().status === "approved"}><OfflineSave /></Show>

        <Show when={u().is_owner}>
          <Card><CardHeader title={<><ShieldCheck class="mr-1.5 inline h-4 w-4" />Administrator</>} subtitle="You were the first to sign in" />
            <CardContent class="space-y-3 text-sm">
              <p class="text-muted-foreground">You approve or deny beta access, and the administrator account can't be deleted.</p>
              <Link to="/administration" class="inline-flex items-center rounded-full bg-primary px-4 py-2 font-medium text-primary-foreground">Open Admin →</Link>
            </CardContent></Card>
        </Show>

        <Show when={!u().is_owner}><Card class="border-bad/30"><CardHeader title="Delete account" subtitle="Removes your account, synced data and public stats" />
          <CardContent class="space-y-3 text-sm">
            <p class="text-muted-foreground">This can't be undone. If you connected Foursquare, you can also revoke its access in your Foursquare settings.</p>
            <Show when={confirmDelete()} fallback={<Button variant="outline" onClick={() => setConfirmDelete(true)}><Trash2 class="h-4 w-4" />Delete my account</Button>}>
              <div class="flex gap-2"><Button class="bg-bad text-primary-foreground" disabled={del.isPending} onClick={() => del.mutate()}>Yes, delete everything</Button>
                <Button variant="outline" onClick={() => setConfirmDelete(false)}>Cancel</Button></div>
            </Show>
            <Show when={delError()}><p role="alert" class="text-bad">{delError()} <Show when={del.error instanceof AuthError && del.error.code === "SESSION_EXPIRED"}>
              <a href={LOGIN} class="font-medium text-primary">Sign in again →</a></Show></p></Show>
          </CardContent></Card></Show>
      </div>
    </Show>
  );
}

function PhotoHistory() {
  const q = useQuery(() => ({ queryKey: ["photo-years"], queryFn: () => get("/api/v1/photos") }));
  const [note, setNote] = createSignal("");
  const dl = (year: number) => {
    setNote("");
    startJob(`Photos ${year}`, { kind: "photos", scope: { year }, name: `internetadventurer-photos-${year}` })
      .catch((e: any) => setNote(String(e?.message ?? e).slice(0, 120)));
  };
  return (
    <Card><CardHeader title={<><Camera class="mr-1.5 inline h-4 w-4" />Photo history</>} subtitle="The photos on your checkins, one ZIP per year" />
      <CardContent class="space-y-3 text-sm">
        <Show when={q.data} fallback={<p class="text-muted-foreground">Loading…</p>}>
          <Show when={q.data.total} fallback={<p class="text-muted-foreground">No photos on your checkins yet.</p>}>
            <p class="text-muted-foreground">{q.data.total.toLocaleString()} photos. Each ZIP has the original files named by date and place, plus an index.csv.
              Single trips can be downloaded from their journal on the Trips page.</p>
            <div class="flex flex-wrap gap-2">
              <For each={q.data.years}>{(y: any) => (
                <Button size="sm" variant="outline" disabled={job()?.status === "running"} onClick={() => dl(y.year)}>
                  <Download class="h-4 w-4" />{`${y.year} (${y.photos})`}</Button>
              )}</For>
            </div>
          </Show>
        </Show>
        <Show when={note()}><p role="status" class="text-muted-foreground">{note()}</p></Show>
      </CardContent></Card>
  );
}

/** Name and home city: filled from Foursquare at first sign-in, then yours to edit. */
function ProfileCard(props: { user: any }) {
  const qc = useQueryClient();
  const [name, setName] = createSignal(props.user.name ?? "");
  const [city, setCity] = createSignal(props.user.home_city ?? "");
  const save = useMutation(() => ({ mutationFn: () => authApi.updateProfile({ name: name(), homeCity: city() || null }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["session"] }) }));
  const dirty = () => name().trim() !== (props.user.name ?? "") || (city().trim() || null) !== (props.user.home_city ?? null);
  return (
    <Card><CardHeader title={<><UserRound class="mr-1.5 inline h-4 w-4" />Profile</>} subtitle="Shown on your public profile and leaderboards" />
      <CardContent>
        <form class="space-y-3 text-sm" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
          <label class="block"><span class="font-medium">Display name</span>
            <Input class="mt-1" value={name()} maxlength={80} required onInput={(e) => setName(e.currentTarget.value)} /></label>
          <label class="block"><span class="font-medium">Home city</span>
            <Input class="mt-1" value={city()} maxlength={120} placeholder="e.g. Lisbon, Portugal" onInput={(e) => setCity(e.currentTarget.value)} /></label>
          <div class="flex items-center gap-3">
            <Button type="submit" disabled={!dirty() || save.isPending}>{save.isPending ? "Saving…" : "Save profile"}</Button>
            <Show when={save.isSuccess && !dirty()}><span role="status" class="text-muted-foreground">Saved.</span></Show>
            <Show when={save.isError}><span role="alert" class="text-bad">{errText(save.error)}</span></Show>
          </div>
        </form>
      </CardContent></Card>
  );
}

/** Email: Foursquare's address at first sign-in; a change takes effect once the link sent to the new address is opened. */
function EmailCard(props: { user: any }) {
  const [next, setNext] = createSignal("");
  const change = useMutation(() => ({ mutationFn: () => authApi.changeEmail(next().trim()) }));
  const verified = () => new URLSearchParams(location.search).get("email") === "verified";
  return (
    <Card><CardHeader title={<><Mail class="mr-1.5 inline h-4 w-4" />Email</>} subtitle="Used only for beta notices and account emails" />
      <CardContent class="space-y-3 text-sm">
        <div class="flex items-center gap-2">
          <span class="font-medium">{props.user.email ?? "No email on file"}</span>
          <Show when={props.user.email}><Badge variant={props.user.email_verified ? "ok" : "warn"}>{props.user.email_verified ? "verified" : "from Foursquare"}</Badge></Show>
        </div>
        <Show when={verified()}><p role="status" class="text-ok">Your new email address is confirmed.</p></Show>
        <Show when={!change.isSuccess} fallback={<p role="status" class="text-muted-foreground">Check <b>{next()}</b> for a confirmation link (valid for an hour). Your email changes once you open it.</p>}>
          <form class="flex gap-2" onSubmit={(e) => { e.preventDefault(); change.mutate(); }}>
            <Input type="email" required placeholder="new@example.com" value={next()} onInput={(e) => setNext(e.currentTarget.value)} aria-label="New email address" />
            <Button type="submit" variant="outline" disabled={change.isPending || !next().includes("@")}>{change.isPending ? "Sending…" : "Change"}</Button>
          </form>
        </Show>
        <Show when={change.isError}><p role="alert" class="text-bad">{errText(change.error)}</p></Show>
      </CardContent></Card>
  );
}

const device = (ua?: string | null) => {
  if (!ua) return "Unknown device";
  const os = /iPhone|iPad/.test(ua) ? "iOS" : /Android/.test(ua) ? "Android" : /Mac OS X/.test(ua) ? "macOS" : /Windows/.test(ua) ? "Windows" : /Linux/.test(ua) ? "Linux" : "";
  const br = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "Browser";
  return os ? `${br} on ${os}` : br;
};

/** Where you're signed in, with sign-out per device. */
/** Passkeys and two-step sign-in, both optional. A passkey never asks for a code; with two-step on, a password, an
 * email link or Foursquare asks for the authenticator app's code next. */
function SecurityCard() {
  const qc = useQueryClient();
  const state = useQuery(() => ({ queryKey: ["auth-security"], queryFn: async () => {
    const [pk, accts, cur] = await Promise.all([passkeyApi.list(), authApi.listAccounts(), authApi.currentSession()]);
    return { passkeys: pk, hasPassword: accts.some((a) => a.providerId === "credential"),
      twoStep: Boolean((cur as any)?.user?.twoFactorEnabled) };
  } }));
  const refresh = () => qc.invalidateQueries({ queryKey: ["auth-security"] });
  const [msg, setMsg] = createSignal(""), [busy, setBusy] = createSignal(false);
  const [stage, setStage] = createSignal<"idle" | "scan" | "codes">("idle");
  const [uri, setUri] = createSignal(""), [codes, setCodes] = createSignal<string[]>([]);
  const [code, setCode] = createSignal(""), [password, setPassword] = createSignal("");
  const act = async (fn: () => Promise<void>) => {
    setBusy(true); setMsg("");
    try { await fn(); } catch (e: any) { setMsg(e?.name === "NotAllowedError" ? "No passkey was created." : e?.message ?? String(e)); } finally { setBusy(false); }
  };
  const pw = () => (state.data?.hasPassword ? password() : undefined);
  const secret = () => { try { return new URL(uri()).searchParams.get("secret") ?? ""; } catch { return ""; } };
  const addPasskey = () => act(async () => {
    const name = prompt("Name this passkey", /iPhone|iPad/.test(navigator.userAgent) ? "iPhone" : "This computer");
    if (name === null) return;
    await passkeyApi.add(name || undefined); setMsg("Passkey added."); await refresh();
  });
  const removePasskey = (id: string) => act(async () => {
    if (!confirm("Delete this passkey?")) return;
    await passkeyApi.remove(id); setMsg("Passkey deleted."); await refresh();
  });
  const start = () => act(async () => {
    const r = await twoStepApi.enable(pw()); setUri(r.totpURI); setCodes(r.backupCodes); setCode(""); setStage("scan");
  });
  const confirmCode = () => act(async () => { await twoStepApi.verifyTotp(code()); setStage("codes"); await refresh(); });
  const turnOff = () => act(async () => {
    if (!confirm("Turn off two-step sign-in? A password or an email link will sign you in on their own again.")) return;
    await twoStepApi.disable(pw()); setPassword(""); setMsg("Two-step sign-in is off."); await refresh();
  });
  const newCodes = () => act(async () => {
    if (!confirm("Make new backup codes? The old ones stop working.")) return;
    setCodes((await twoStepApi.newBackupCodes(pw())).backupCodes); setStage("codes");
  });
  const download = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([`Internet Adventurer backup codes\nEach one works once, in place of an authenticator code.\n\n${codes().join("\n")}\n`], { type: "text/plain" }));
    a.download = "internet-adventurer-backup-codes.txt"; a.click(); URL.revokeObjectURL(a.href);
  };
  const passwordField = () => (
    <Show when={state.data?.hasPassword}>
      <label class="block text-sm font-medium">Your password
        <Input type="password" autocomplete="current-password" value={password()} onInput={(e: any) => setPassword(e.currentTarget.value)} class="mt-1" /></label>
    </Show>
  );
  return (
    <Card data-testid="security"><CardHeader title={<><KeyRound class="mr-1.5 inline h-4 w-4" />Passkeys and two-step sign-in</>} subtitle="Optional ways to keep your account safe" />
      <CardContent class="space-y-5 text-sm">
        <Show when={msg()}><p role="status" class="rounded-xl bg-muted px-3 py-2">{msg()}</p></Show>
        <section aria-labelledby="pk-h" class="space-y-2">
          <h3 id="pk-h" class="font-semibold">Passkeys</h3>
          <p class="text-muted-foreground">Sign in with Face ID, Touch ID, Windows Hello or a security key. The fastest way in, and it can't be phished.</p>
          <ul class="divide-y">
            <For each={state.data?.passkeys ?? []}>{(p) => (
              <li class="flex items-center gap-3 py-2">
                <div class="min-w-0 flex-1"><div class="font-medium">{p.name || "Passkey"}</div>
                  <div class="text-xs text-muted-foreground">{p.deviceType === "multiDevice" ? "Synced" : "This device only"} · added {new Date(p.createdAt).toLocaleDateString()}</div></div>
                <Button size="sm" variant="outline" disabled={busy()} onClick={() => removePasskey(p.id)}>Delete</Button>
              </li>
            )}</For>
          </ul>
          <Button size="sm" disabled={busy()} onClick={addPasskey}>Add a passkey</Button>
        </section>
        <section aria-labelledby="ts-h" class="space-y-2 border-t pt-4">
          <h3 id="ts-h" class="font-semibold">Two-step sign-in <Show when={state.data?.twoStep && stage() === "idle"}><Badge variant="ok">On</Badge></Show></h3>
          <p class="text-muted-foreground">With it on, signing in with your password or an email link also asks for a code from your authenticator app. Passkeys never ask: they already prove it's you and your device.</p>
          <Show when={stage() === "idle" && state.data && !state.data.twoStep}>
            {passwordField()}
            <Button size="sm" disabled={busy() || (!!state.data?.hasPassword && !password())} onClick={start}>Set up an authenticator app</Button>
          </Show>
          <Show when={stage() === "scan"}>
            <p>Scan this with your authenticator app (1Password, Bitwarden, Google Authenticator and others work).</p>
            <div role="img" aria-label="QR code for your authenticator app" class="w-48 rounded-xl border bg-white p-2" innerHTML={renderSVG(uri(), { border: 1 })} />
            <p class="text-xs text-muted-foreground">Can't scan? Enter this key instead: <code data-testid="totp-key" class="break-all">{secret()}</code></p>
            <label class="block text-sm font-medium">Then enter the 6-digit code it shows
              <Input inputmode="numeric" autocomplete="one-time-code" value={code()} onInput={(e: any) => setCode(e.currentTarget.value.replace(/\D/g, "").slice(0, 6))} class="mt-1" /></label>
            <div class="flex flex-wrap gap-2">
              <Button size="sm" disabled={busy() || code().length !== 6} onClick={confirmCode}>Turn on two-step sign-in</Button>
              <Button size="sm" variant="outline" onClick={() => setStage("idle")}>Cancel</Button>
            </div>
          </Show>
          <Show when={stage() === "codes"}>
            <p><b>Two-step sign-in is on.</b> Save these backup codes somewhere safe, like your password manager. Each one signs you in once if you lose your phone. They won't be shown again.</p>
            <ul aria-label="Backup codes" class="grid grid-cols-2 gap-2 font-mono sm:grid-cols-5">
              <For each={codes()}>{(c) => <li class="rounded-lg bg-muted px-2 py-1 text-center">{c}</li>}</For>
            </ul>
            <div class="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={() => navigator.clipboard?.writeText(codes().join("\n"))}>Copy codes</Button>
              <Button size="sm" variant="outline" onClick={download}>Download codes</Button>
              <Button size="sm" onClick={() => setStage("idle")}>I've saved them</Button>
            </div>
          </Show>
          <Show when={stage() === "idle" && state.data?.twoStep}>
            {passwordField()}
            <div class="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" disabled={busy() || (!!state.data?.hasPassword && !password())} onClick={newCodes}>Make new backup codes</Button>
              <Button size="sm" variant="outline" disabled={busy() || (!!state.data?.hasPassword && !password())} onClick={turnOff}>Turn off</Button>
            </div>
          </Show>
        </section>
      </CardContent></Card>
  );
}

function SessionsCard() {
  const qc = useQueryClient();
  const list = useQuery(() => ({ queryKey: ["auth-sessions"], queryFn: async () => {
    const [all, cur] = await Promise.all([authApi.listSessions(), authApi.currentSession()]);
    return all.map((x) => ({ ...x, current: x.token === cur?.session.token }))
      .sort((a, b) => Number(b.current) - Number(a.current) || +new Date(b.updatedAt) - +new Date(a.updatedAt));
  } }));
  const refresh = () => qc.invalidateQueries({ queryKey: ["auth-sessions"] });
  const revoke = useMutation(() => ({ mutationFn: (token: string) => authApi.revokeSession(token), onSettled: refresh }));
  const others = useMutation(() => ({ mutationFn: () => authApi.revokeOtherSessions(), onSettled: refresh }));
  return (
    <Card><CardHeader title={<><Monitor class="mr-1.5 inline h-4 w-4" />Signed-in devices</>} subtitle="Sign out anywhere you don't recognise" />
      <CardContent class="space-y-3 text-sm">
        <Show when={list.data} fallback={<p class="text-muted-foreground">Loading…</p>}>
          <ul class="divide-y">
            <For each={list.data}>{(x) => (
              <li class="flex items-center gap-3 py-2">
                <div class="min-w-0 flex-1">
                  <div class="font-medium">{device(x.userAgent)} <Show when={x.current}><Badge variant="ok">this device</Badge></Show></div>
                  <div class="text-xs text-muted-foreground">Signed in {new Date(x.createdAt).toLocaleDateString()} · last active {new Date(x.updatedAt).toLocaleDateString()}</div>
                </div>
                <Show when={!x.current}><Button size="sm" variant="outline" disabled={revoke.isPending} onClick={() => revoke.mutate(x.token)}>Sign out</Button></Show>
              </li>
            )}</For>
          </ul>
          <Show when={list.data!.length > 1}>
            <Button size="sm" variant="outline" disabled={others.isPending} onClick={() => others.mutate()}>Sign out all other devices</Button>
          </Show>
        </Show>
      </CardContent></Card>
  );
}

/** Keep a copy of your pages and data on this device, so the app opens and browses with no connection. */
const OFFLINE_DATA = ["/api/v1/session", "/api/v1/status", "/api/v1/overview", "/api/v1/story", "/api/v1/story/personality", "/api/v1/trips", "/api/v1/passport",
  "/api/v1/wrapped", "/api/v1/timemachine", "/api/v1/bingo", "/api/v1/collections", "/api/v1/stickers", "/api/v1/journeys", "/api/v1/friends", "/api/v1/lists",
  "/api/v1/atlas", "/api/v1/best", "/api/v1/places/breakdown", "/api/v1/public/home", "/api/v1/community", "/api/v1/plans", "/api/v1/tours/mine"];
const OFFLINE_PAGES = ["/", "/story", "/trips", "/passport", "/year", "/time-machine", "/checkins", "/friends", "/habits", "/explore", "/best", "/atlas",
  "/wonders", "/tastes", "/journeys", "/tours", "/plans", "/lists", "/bingo", "/labs", "/community", "/account"];
function OfflineSave() {
  const router = useRouter();
  const [state, setState] = createSignal<{ done: number; total: number; failed: number } | null>(null);
  const supported = typeof navigator !== "undefined" && "serviceWorker" in navigator && typeof caches !== "undefined";
  const save = async () => {
    const total = OFFLINE_DATA.length + OFFLINE_PAGES.length; let done = 0, failed = 0;
    setState({ done, total, failed });
    await navigator.serviceWorker.ready.catch(() => null);
    for (const path of OFFLINE_PAGES) { try { await router.preloadRoute({ to: path } as any); } catch { failed++; } setState({ done: ++done, total, failed }); }
    for (const url of OFFLINE_DATA) { try { const r = await fetch(url); if (!r.ok) failed++; } catch { failed++; } setState({ done: ++done, total, failed }); }
    try { localStorage.setItem("ia-offline-at", new Date().toISOString()); } catch { /* private mode */ }
  };
  const saved = () => { try { return localStorage.getItem("ia-offline-at"); } catch { return null; } };
  return (
    <Card data-testid="offline"><CardHeader title="Use it offline" subtitle="Browse your atlas with no connection: on a plane, abroad, or if the site is ever down" />
      <CardContent class="space-y-3 text-sm">
        <p class="text-muted-foreground">Saves every page and your data in this browser (it stays up to date as you browse). Signing out removes it.
          {saved() ? ` Last saved ${new Date(saved()!).toLocaleString()}.` : ""}</p>
        <Show when={supported} fallback={<p class="text-muted-foreground">This browser can't keep an offline copy.</p>}>
          <div class="flex flex-wrap items-center gap-3">
            <Button variant="outline" onClick={save} disabled={Boolean(state() && state()!.done < state()!.total)}><Download class="h-4 w-4" />Save for offline</Button>
            <Show when={state()}>{(st) => <span role="status" class="text-xs text-muted-foreground">{st().done < st().total ? `Saving ${st().done}/${st().total}…` : `Saved${st().failed ? ` (${st().failed} not available)` : ""}.`}</span>}</Show>
            <button class="text-xs underline" onClick={async () => { await clearOffline(); try { localStorage.removeItem("ia-offline-at"); } catch { /* */ } setState(null); }}>Remove the offline copy</button>
          </div>
        </Show>
      </CardContent></Card>
  );
}

/** Account › Connections: where your history is imported from. Foursquare is connected with your permission and imports
 * your checkins, lists and photos; more sources arrive with the location platform. */
function ConnectionsCard() {
  const q = useQuery(() => ({ queryKey: ["connections"], queryFn: () => get("/api/v1/account/connections") }));
  const [busy, setBusy] = createSignal(false), [err, setErr] = createSignal("");
  const connectTo = async (provider: string) => {
    setBusy(true); setErr("");
    const r = await fetch("/api/authentication/link-social", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ provider, callbackURL: `/account?connected=${provider}`, errorCallbackURL: "/account?connected=failed" }) }).catch(() => null);
    const j = await r?.json().catch(() => null);
    if (r?.ok && j?.url) { location.href = j.url; return; }
    setBusy(false); setErr(j?.message ?? "Couldn't start the connection. Try again in a moment.");
  };
  const connect = () => connectTo("foursquare");
  return (
    <Card data-testid="connections"><CardHeader title="Connections" subtitle="Import your history from the places you've kept it" />
      <CardContent class="space-y-3 text-sm">
        <Show when={q.data}>{(d) => <For each={d().sources}>{(s: any) => (
          <div class="flex flex-wrap items-center gap-3 rounded-xl border p-3">
            <div class="min-w-0 flex-1"><div class="font-semibold">{s.name}</div><div class="text-xs text-muted-foreground">{s.what}</div></div>
            <Show when={s.connected} fallback={<Button disabled={busy()} onClick={connect}>{busy() ? "Opening…" : "Connect to import"}</Button>}>
              <Badge variant="ok">Connected</Badge></Show>
          </div>)}</For>}</Show>
        <p class="text-xs text-muted-foreground">Coming next: Google Timeline, GPX, KML, GeoJSON and your photo library.</p>
        <Show when={q.data?.contribute}>{(k) => (
          <div class="space-y-2 border-t pt-3" data-testid="contribute">
            <div class="flex items-center gap-2 font-semibold">Contribute to open data<Show when={k().tier}><Badge variant="ok">Contributor</Badge></Show></div>
            <p class="text-xs text-muted-foreground">Link the accounts you edit with. We never see your password, only your public username and edit count.</p>
            <For each={k().accounts}>{(a: any) => (
              <div class="flex flex-wrap items-center gap-3 rounded-xl border p-3">
                <div class="min-w-0 flex-1"><div class="font-semibold">{a.name}</div>
                  <div class="text-xs text-muted-foreground">{a.connected ? <><a href={a.profile ?? "#"} target="_blank" rel="noopener" class="text-primary hover:underline">{a.username}</a> · {a.since ?? 0} {a.unit} since joining ({a.total ?? 0} in total)</> : a.ready ? `Link to count your ${a.unit}` : "Not available yet"}</div></div>
                <Show when={!a.connected && a.ready}><Button variant="outline" disabled={busy()} onClick={() => connectTo(a.id)}>Link account</Button></Show>
                <Show when={a.connected}><Badge variant="ok">Linked</Badge></Show>
              </div>)}</For>
            <Show when={k().badges.length}><div class="flex flex-wrap gap-1.5"><For each={k().badges}>{(b: any) => <span title={b.rule} class="rounded-full bg-ok-soft px-2.5 py-1 text-xs font-medium text-ok-fg">{b.name}</span>}</For></div></Show>
            <p class="text-xs"><Link to="/open/impact" class="text-primary hover:underline">See the community's impact →</Link></p>
          </div>)}</Show>
        <Show when={err()}><p role="alert" class="text-bad">{err()}</p></Show>
      </CardContent></Card>
  );
}

const SETUP: Record<string, { name: string; how: (url: string, token: string) => string }> = {
  owntracks: { name: "OwnTracks", how: (u, t) => `Mode: HTTP · URL: ${u} · Authentication: on, any username, password: ${t}` },
  overland: { name: "Overland", how: (u, t) => `Receiver endpoint: ${u}?token=${t}` },
  gpslogger: { name: "GPSLogger", how: (u, t) => `Custom URL: ${u}?token=${t}&lat=%LAT&lon=%LON&timestamp=%TIMESTAMP&acc=%ACC&alt=%ALT&spd=%SPD` },
  traccar: { name: "Traccar Client", how: (u, t) => `Server URL: ${u} · Device identifier: ${t}` },
  homeassistant: { name: "Home Assistant", how: (u, t) => `rest_command: POST ${u} with header X-API-Key: ${t} and JSON {latitude, longitude, gps_accuracy, timestamp}` },
  points: { name: "Our own format (API)", how: (u, t) => `POST ${u} with Authorization: Bearer ${t} and JSON {points: [{t, lat, lng}]}` },
};

/** Account › Devices: phones and GPS trackers that send your location, each with its own revocable token, and the
 * privacy zones (home, work) whose surroundings stay hidden everywhere. Raw points are never public. */
/** The newsletter with the account's own address: subscribe (confirmed at once when the address is verified) or leave. */
function NewsletterCard() {
  const q = useQuery(() => ({ queryKey: ["newsletter-me"], queryFn: () => get<{ state: string; email: string | null }>("/api/v1/newsletter") }));
  const [msg, setMsg] = createSignal("");
  const change = async (on: boolean) => {
    try { const r: any = on ? await put("/api/v1/newsletter") : await del("/api/v1/newsletter");
      setMsg(on ? (r.sent_confirmation ? "Check your inbox to confirm." : "Subscribed.") : "Unsubscribed."); void q.refetch(); }
    catch (e) { setMsg(errText(e)); }
  };
  return (
    <Card data-testid="newsletter-account"><CardHeader title={<><Mail class="mr-1.5 inline h-4 w-4" />Newsletter</>} subtitle="New journeys from our explorers, now and then. Off unless you turn it on." />
      <CardContent class="space-y-2 text-sm">
        <Show when={q.data}>{(d) => <>
          <p>{d().state === "confirmed" ? `Subscribed at ${d().email}.` : d().state === "pending" ? "Waiting for you to confirm from your inbox." : "Not subscribed."}</p>
          <Show when={d().state === "confirmed" || d().state === "pending"} fallback={<Button size="sm" disabled={!d().email} onClick={() => change(true)}>Subscribe</Button>}>
            <Button size="sm" variant="outline" onClick={() => change(false)}>Unsubscribe</Button></Show>
          <Show when={!d().email}><p class="text-xs text-muted-foreground">Add an email address above first.</p></Show>
        </>}</Show>
        <Show when={msg()}><p role="status" class="text-xs">{msg()}</p></Show>
      </CardContent></Card>
  );
}

function DevicesCard() {
  const qc = useQueryClient();
  const devs = useQuery(() => ({ queryKey: ["devices"], queryFn: () => get("/api/v1/devices") }));
  const zones = useQuery(() => ({ queryKey: ["zones"], queryFn: () => get("/api/v1/privacy-zones") }));
  const [kind, setKind] = createSignal("owntracks"), [name, setName] = createSignal("");
  const [fresh, setFresh] = createSignal<{ kind: string; token: string } | null>(null), [err, setErr] = createSignal("");
  const [zone, setZone] = createSignal({ name: "Home", lat: "", lng: "", radius_m: "500" });
  const send = async (method: string, path: string, body?: unknown) => {
    setErr("");
    const r = await fetch(path, { method, credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.detail ?? j.message ?? `HTTP ${r.status}`);
    return j;
  };
  const add = async (e: Event) => {
    e.preventDefault();
    try { const d = await send("POST", "/api/v1/devices", { kind: kind(), name: name() || SETUP[kind()].name }); setFresh({ kind: d.kind, token: d.token }); setName(""); qc.invalidateQueries({ queryKey: ["devices"] }); }
    catch (x: any) { setErr(x.message); }
  };
  const revoke = async (id: string) => { try { await send("DELETE", `/api/v1/devices/${id}`); qc.invalidateQueries({ queryKey: ["devices"] }); } catch (x: any) { setErr(x.message); } };
  const addZone = async (e: Event) => {
    e.preventDefault();
    try { await send("POST", "/api/v1/privacy-zones", { name: zone().name, lat: Number(zone().lat), lng: Number(zone().lng), radius_m: Number(zone().radius_m) });
      setZone({ name: zone().name === "Home" ? "Work" : "Private place", lat: "", lng: "", radius_m: "500" }); qc.invalidateQueries({ queryKey: ["zones"] }); }
    catch (x: any) { setErr(x.message); }
  };
  const removeZone = async (id: string) => { await send("DELETE", `/api/v1/privacy-zones/${id}`).catch(() => {}); qc.invalidateQueries({ queryKey: ["zones"] }); };
  const url = (k: string) => `${location.origin}/api/v1/ingest/${k}`;
  const live = () => (devs.data?.devices ?? []).filter((d: any) => !d.revoked_at);
  return (
    <Card data-testid="devices"><CardHeader title="Devices" subtitle="Phones and GPS trackers that record where you go. Your exact trail is never public." />
      <CardContent class="space-y-3 text-sm">
        <For each={live()}>{(d: any) => (
          <div class="flex flex-wrap items-center gap-3 rounded-xl border p-3">
            <div class="min-w-0 flex-1"><div class="font-semibold">{d.name}</div>
              <div class="text-xs text-muted-foreground">{SETUP[d.kind]?.name ?? d.kind} · {Number(d.points ?? 0).toLocaleString()} points{d.last_seen_at ? ` · last seen ${new Date(d.last_seen_at * 1000).toLocaleString()}` : " · waiting for its first point"}</div></div>
            <Button variant="outline" size="sm" onClick={() => revoke(d.id)}>Revoke</Button>
          </div>)}</For>
        <form onSubmit={add} class="flex flex-wrap items-end gap-2">
          <label class="text-xs font-medium">Tracker<select aria-label="Tracker app" class="mt-1 block rounded-xl border bg-background px-3 py-2 text-sm" value={kind()} onChange={(e) => setKind(e.currentTarget.value)}>
            <For each={Object.entries(SETUP)}>{([k, v]) => <option value={k}>{v.name}</option>}</For></select></label>
          <label class="min-w-40 flex-1 text-xs font-medium">Name<Input aria-label="Device name" placeholder="My phone" value={name()} onInput={(e: any) => setName(e.currentTarget.value)} class="mt-1" /></label>
          <Button type="submit">Add device</Button>
        </form>
        <Show when={fresh()}>{(f) => (
          <div role="status" class="space-y-1 rounded-xl bg-ok-soft p-3 text-xs text-ok-fg" data-testid="device-token">
            <div class="font-semibold">Copy this now; it won't be shown again.</div>
            <code class="block break-all">{SETUP[f().kind].how(url(f().kind), f().token)}</code>
          </div>)}</Show>
        <div class="border-t pt-3">
          <div class="font-semibold">Privacy zones</div>
          <p class="text-xs text-muted-foreground">Points near these places are hidden from your maps, replays, shares and exports. Add home and work first; 500 m is a good start.</p>
          <ul class="mt-2 space-y-1"><For each={zones.data?.zones ?? []}>{(z: any) => (
            <li class="flex items-center gap-2"><span class="flex-1">{z.name} · {z.radius_m} m</span><button type="button" class="text-xs text-bad hover:underline" onClick={() => removeZone(z.id)}>Remove</button></li>)}</For></ul>
          <form onSubmit={addZone} class="mt-2 flex flex-wrap items-end gap-2" data-testid="zone-form">
            <Input aria-label="Zone name" value={zone().name} onInput={(e: any) => setZone({ ...zone(), name: e.currentTarget.value })} class="w-28" />
            <Input aria-label="Latitude" placeholder="Latitude" inputmode="decimal" value={zone().lat} onInput={(e: any) => setZone({ ...zone(), lat: e.currentTarget.value })} class="w-28" />
            <Input aria-label="Longitude" placeholder="Longitude" inputmode="decimal" value={zone().lng} onInput={(e: any) => setZone({ ...zone(), lng: e.currentTarget.value })} class="w-28" />
            <Input aria-label="Radius in metres" value={zone().radius_m} onInput={(e: any) => setZone({ ...zone(), radius_m: e.currentTarget.value })} class="w-20" />
            <Button type="submit" variant="outline">Add zone</Button>
          </form>
        </div>
        <Show when={err()}><p role="alert" class="text-bad">{err()}</p></Show>
      </CardContent></Card>
  );
}

