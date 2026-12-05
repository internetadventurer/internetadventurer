<img src="assets/banner-account-guide.svg" alt="Accounts &amp; privacy: Your account, your data and your choices, in plain words." width="100%" />

Everything on your Account page, and the policies behind it, in plain words. The [privacy policy](https://internetadventurer.com/privacy-policy)
is the formal version; if the two ever disagree, the policy wins.

## What we keep, and where it comes from
- **From Foursquare, with your permission:** your checkins, lists, saved places, tips and photo references. Foursquare owns
  this data; we keep a working copy so the site can show it to you, and refresh it from Foursquare.
- **From your Foursquare export:** Account › Import your Foursquare export takes the zip Foursquare sends when you ask
  for your data. It's read in your browser; only your check-ins and liked places are sent, never photos or contact
  details. Check-ins you already have aren't doubled, and you can remove the import later.
- **What we work out:** countries, cities, trips, homes, scores and stats. Trips and homes are only ever shown to you.
- **Open place facts:** neighborhoods and landmarks for the *places* you've been, from OpenStreetMap, Overture Maps and
  Foursquare Open Source Places. We look them up by the place's coordinates, never by who visited.
- **Photos:** shown from Foursquare. The administrator's photos (and yours, if you ask) are also
  archived so they outlive Foursquare's servers. Only you can see your archived photos.

## Your explorer page (private until you opt in)
- New members start private. Turn on your public page on the Account page to appear on the leaderboards: your display
  name, photo, home city and **totals** (countries, cities, checkins, scores, trips per year).
- **Explorer level and badges** are a separate opt-in: when on, the community counts your level and your public page
  shows your level and earned badges, never the numbers behind them. Your own progress is always on the Progress page.
- Never public: individual checkins, times, shouts, homes, where your trips went, or who you were with.
- **Public views show cities and up.** The public and all signed-in members never see a place: your Places list goes
  only to circles that see places (or only you), your latest location shows its city, and a check-in you share publicly
  (also on the fediverse) names its city and country, not the place. Homes and privacy zones never leave your account.
- Switch either off at any time; you disappear from public pages, boards and levels within minutes.
- Sharing one trip journal makes an unlisted link anyone with it can read; stop sharing and it stops working at once.

## Who sees what: the privacy center
- **Privacy center** (Community › Privacy center) shows everything that decides who sees what of yours on one page:
  your public page, each circle and what it sees, who new check-ins go to, privacy zones, links you've shared (revoke
  any of them there), and other servers.
- **Check-ins you make here** go to nobody unless you choose circles. "Use this for my next check-ins too" remembers
  the choice; forget it from the privacy center.
- **Check-ins with friends:** add people from your circles (or type a name for someone without an account) when you check
  in. Each member is asked first unless they chose to be added automatically; once they say yes it joins their history too,
  and your audience sees they were there. When someone adds you, answer in the privacy center, where you also choose, overall
  and per circle, to be asked, added automatically, or never added. "Remove me" takes it out of your history and your name off it.
- **Apps that can read or check in:** in Developers you can make an app and a credential so one of your own apps can read
  your places, check-ins, lists and trips, or check in for you. You choose what it may do and how precisely; it never shows
  anything inside a privacy zone, and stops the moment you revoke it. Other people's apps reach you only after we've
  reviewed them, and only once you allow them on the consent screen, which links to each app's privacy policy and terms.
- **Connected apps:** Account › Connected apps (and the privacy center) lists every app you allowed, what it may do,
  and its policies. Disconnect ends its access at once, and the app is told so it can delete what it kept for you.
- **Places you add or correct** are yours: corrections stay through every sync and nobody else sees them. "Suggest
  this fix" only opens OpenStreetMap or Foursquare; we send nothing.

## Publishing a journey (only if you choose)
- Turn one of your trips into a public journey from Trips › "Publish as a journey". You choose what it shows: the places
  day by day, the route, your photos, your notes, and dates by day or only by month. Times, who you were with, your home
  and anything inside your privacy zones are never shown.
- The preview is exactly what readers will see. Nothing is public until an editor (the administrator, or a member they
  named) approves it; they can ask for changes or decline, with a note to you.
- "Suggest a story" (when AI is available) drafts your story from the journey's public copy and your own words only. It
  changes nothing until you use it.
- Published journeys appear on their country's and city's pages and may be featured on the homepage or in the newsletter.
  Editors can correct a published journey's text, with a dated note readers see. Unpublish at any time: the page then says
  it was taken down.

## The newsletter (off unless you subscribe)
- New journeys from our explorers, now and then, read by an editor before each issue goes out.
- Subscribe on the newsletter page (and confirm from your inbox) or from your Account page. We keep only your address and
  whether you confirmed. Every issue has a one-click unsubscribe.

## What we count on public pages
- Per day and never who: page views, journeys read to the end, map use, the website a visit came from (domain only), and
  whether a visitor's browser was here in the last 30 days (the browser keeps that date itself; only "returning" or "new" is sent).
- Nothing is counted when your browser sends Do Not Track or Global Privacy Control, and signed-in members' visits aren't
  counted as returning or new.

## Signing in
- **Email and password:** your own Internet Adventurer account; your password is stored only as a one-way hash.
- **Magic link:** a one-time sign-in link to the email on your account.
- **Passkeys:** add one from Account › Security and sign in with Face ID, Touch ID, Windows Hello or a security key,
  with no password. A passkey is already two steps (your device plus your face, finger or PIN), so it skips the code.
- **Two-step sign-in (optional):** turn it on in Account › Security and scan the code with an authenticator app. After a
  password or emailed link, you'll then enter a 6-digit code. Save the 10 backup codes somewhere safe: each works once
  if you lose your phone. You can tick "trust this device" to skip the code there for 30 days.
- **Import sources aren't sign-ins:** connect a check-in app such as Swarm, Strava or a photo library from
  Account › Connections, after you're in. We never see their passwords.
- **Devices:** see every signed-in device and sign any of them out.

## Taking your data with you
- **Exports:** CSV, JSON, GeoJSON and KML from each view; a ZIP of your photos; a full archive; a PDF overview of your
  life in places; save straight to Google Drive. The full archive is a complete copy of your own Foursquare data:
  your profile, checkins, venues, lists, tips, friends, mayorships, photo library, trips, companions and stickers,
  each exactly as Foursquare sent it.
- **Backups to your own storage:** in Account, add a bucket you own on any S3-compatible service (AWS S3, Cloudflare
  R2, Backblaze B2, MinIO) and a key that can write to it. We check the key with a test write before saving it, keep it
  encrypted, and never show it again. Back up now, or every day or week. Each backup is the full archive, in its own
  dated folder, with `latest.json` pointing at the newest complete one. Remove the bucket and we forget the key at
  once; the backups already in it stay yours.
- **Live updates to your site:** in Account, add up to three https endpoints of your own. When you check in here,
  remove a check-in, a sync brings in new ones, or points join your trail, we send a short signed message (what changed
  and when, the Standard Webhooks way) so your site can update itself; it reads the details with an API key you make.
  The home page's "Bring every source" shows whether one is connected.
- **Offline copy:** save your data on this device and browse with no connection. It's removed when you sign out, and
  when a different account signs in on the same device.
- Data you've exported is yours, and stays yours if you leave.

## Write features (off unless you turn them on)
- With them on, the app can save places and publish your chosen best-of lists to your own Foursquare account, only
  when you ask.

## Leaving
- **Delete my account** on the Account page (or email us). Your Foursquare token is revoked and deleted at once.
- Your data and stats leave the live site **within 30 days**.
- **Backups** may hold your account for at most 30 days; after that you're removed from every backup, along with any
  archived photos. A deleted account is never brought back by a restore.
- Accounts inactive for 12 months may be deleted the same way.
- The administrator's account is the one that can't be deleted from the site.

## Questions
Email the address on the privacy policy page; we answer within 30 days.
