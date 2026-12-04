import { Link } from "@tanstack/solid-router";
import { CONTACT, LegalPage } from "~/components/Legal";
import { External } from "~/components/Links";

export default function Privacy() {
  return (
    <LegalPage
      page="privacy"
      title="Privacy Policy"
      intro={<>
        <b>The short version:</b> we keep your own location history, with your permission, <b>only</b> to show it back to you.
        <b>Check-ins you import stay owned by the app they came from.</b> We never sell them, never advertise, never use them
        commercially and never share them except as described here. Your profile is <b>private by default</b>; you choose if it
        goes public, and you can switch back at any time. Delete your account and we delete your data.
      </>}
      sections={[
        { id: "who", h: "Who we are", body: <>
          <p>Internet Adventurer (internetadventurer.com) is a free, strictly non-commercial personal project of Dustin Whittle, who runs it and is the data controller. No company is behind it. It is
            independent of and not affiliated with Foursquare Labs, Inc. Contact: <a class="text-primary" href={`mailto:${CONTACT}`}>{CONTACT}</a>.</p>
        </> },
        { id: "collect", h: "What we collect", body: <>
          <p><b>From Foursquare, only after you authorize us:</b> your Foursquare user ID, name, handle, profile photo reference, home
            city and the email address on your Foursquare account; your checkins (venue, time, shout, and any photo references attached to them); and your lists and saved places. We keep each Foursquare response in full (your full profile included) so your
            archive is a complete copy of your own Foursquare data, which you can download at any time. Photos
            stay hosted by Foursquare and we store references to them, with two exceptions: sticker images, and the photos of the site
            administrator (and of members who ask to be included), which we archive in our backup storage so they outlive Foursquare's
            servers. Archived photos are only ever shown to their owner.</p>
          <p><b>Open place facts:</b> to label your photos with a landmark or neighborhood and to let you search by them, we look up the
            <b>places</b> you've been (their Foursquare id and map coordinates, never who visited them or when) in open datasets:
            OpenStreetMap (Nominatim), Overture Maps and Foursquare Open Source Places. These facts describe places, not people, and are
            shared across the site.</p>
          <p><b>Access token:</b> the OAuth token Foursquare issues so we can read your data. It is encrypted at rest and never shown in
            the browser. We never receive your Foursquare password.</p>
          <p><b>Your profile and sign-ins:</b> the display name, home city and email address you keep on your Account page (name and
            home city start as your Foursquare ones; a new email address takes effect only after you confirm it from that inbox), and
            for each signed-in device the browser it reported, its IP address and when it was last used, so you can see and sign out
            your devices.</p>
          <p><b>Derived data:</b> statistics we compute from the above (countries, regions, cities, distances, streaks and scores), and
            your inferred trips: where home was over time and the stretches you spent away, with any names or edits you add. Trips and
            homes are private to you.</p>
          <p><b>Other imports:</b> check-ins, workouts, GPS points and photos you import from files, GPS trackers, Strava or your
            photo library. Raw GPS points are always private to you.</p>
          <p><b>Sign-in:</b> a one-way hash of your password, your passkeys, and your two-step sign-in secret, stored encrypted.</p>
          <p><b>Contributing:</b> the expertise you say you have (only reviewers see it; public counts start at 5), the facts you
            suggest with their sources, and any OpenStreetMap or Wikimedia account you link, with your edit counts.</p>
          <p><b>Settings:</b> your public/private choice, whether write features are on, and which best-of lists you chose to
            publish.</p>
          <p><b>Technical:</b> a session cookie to keep you signed in, a short-lived security cookie during login, a signed cookie that
            keeps you signed in if the database is briefly unavailable (it holds only your account id and expires after 30 days), and basic
            server logs (with secrets redacted, each request tagged with a random reference so an error you report can be found) kept
            for operating and securing the Service. We use no advertising or third-party tracking cookies.</p>
          <p><b>Offline copies:</b> so the site keeps working if the database goes down, the pages the server sends you are also
            saved in our own storage (your pages for you only, public pages for everyone) and replaced as they change. They hold
            nothing beyond what those pages already showed you, and are removed with your account.</p>
          <p><b>Security reports:</b> if your browser blocks something on our pages under our security policy, it may send us a
            report of the page and the blocked address. We keep a sample for 30 days to fix problems, with your IP address but nothing else about you.</p>
          <p><b>Performance metrics:</b> Vercel Speed Insights measures page-load performance (Core Web Vitals such as load and
            response times) with your page path, browser and device type. It uses no cookies and is not used to identify you. It is off
            when your browser sends Do Not Track or Global Privacy Control.</p>
          <p><b>Page counts:</b> to see which screens are used and how people move between them, the site counts page views and
            page-to-page steps per day, by page type (for example "an explorer page", never which one) and whether the viewer was
            signed in. No IP address, account, cookie or device identifier is stored with these counts. They are off when your browser
            sends Do Not Track or Global Privacy Control.</p>
          <p><b>Apps and credentials:</b> if you make an app and a credential in Developers, whoever holds that credential can do what
            you allowed (read your places, visit dates, check-ins, lists, trips or totals at the precision you chose, or check in for
            you) until you revoke it. We store only a one-way hash of the credential, when it was last used and how many requests it
            made this hour. Places inside your privacy zones are never returned. The open data API needs no account and gets no
            personal data.</p>
          <p><b>Messages you send us:</b> the contact page emails your name, the address you give, the topic and your message to
            our inbox (help@internetadventurer.com) through Resend, with your address as the reply-to so we can answer. The site
            itself keeps none of it; to limit abuse it counts messages per hour against a one-way hash of your network address.</p>
          <p><b>Reader counts:</b> on public pages we also count, per day, how often a journey is read to its end, a map is opened,
            moved or a pin clicked, and which website a visit came from (its domain only, such as "news.example"). For visitors who
            aren't signed in, your browser keeps the date of your last visit (in its own storage, for 30 days) so we can count how many
            visits are returning ones; only "returning" or "new" is sent, never the date or anything that identifies you. None of this
            is sent when your browser sends Do Not Track or Global Privacy Control.</p>
        </> },
        { id: "use", h: "How we use it", body: <>
          <ul class="list-disc space-y-1 pl-5">
            <li>To show you your own travel insights: maps, charts, trips and trip journals, lists, exports and scores. Photos on your
              check-ins are passed through from the app they came from. We keep copies only of sticker images, the administrator's
              photos, and the photos of members who ask us to.</li>
            <li>If your profile is public: to show your name, photo, home city and summary stats on your public profile
              (internetadventurer.com/users/&lt;handle&gt;), the community leaderboards and the community globe (never your individual
              checkins, times or current location).</li>
            <li>To email you about your account: whether your beta access was approved or declined (with the reason), and
              essential service notices.</li>
            <li>Our newsletter, only if you subscribe and then confirm from your inbox: new journeys from our explorers, now and then.
              We keep your email address, whether you confirmed and when, and nothing else; we never share the list. Every issue has a
              one-click unsubscribe, and you can also leave from your Account page. No other marketing email.</li>
            <li>Games: your scores, streaks and race results. Public explorers appear by name on the game boards and in "live now";
              private explorers show as "An explorer". Players in a race room see each other's names. Anyone can play without an
              account; those plays aren't kept.</li>
            <li>Sign-in links: if you ask for one, we email a one-time link to the address on your account.</li>
            <li>Security: to stop abuse we log rate-limit hits, failed sign-ins and blocks with the IP address and the page involved,
              kept for 30 days.</li>
            <li>If you turn on write features: to save places or publish lists to your own Foursquare account, as you direct.</li>
            <li>To operate, secure and debug the Service.</li>
          </ul>
          <p>We do not sell, rent, license or monetize data, and we do not use it for advertising, profiling or marketing.</p>
        </> },
        { id: "public", h: "Public profiles", body: <>
          <p>New profiles are <b>private</b>. If you turn on your public page, anyone can see your display name, photo, home city
            and totals (countries, cities, check-ins and scores). Individual
            checkins, timestamps, shouts and your current or recent location are never made public.</p>
          <p>A public profile also shows how many trips you took and how many days you were away, per year; never where, when or with whom.</p>
          <p>You can switch to private on your Account page at any time, and your profile then disappears from public pages and leaderboards.</p>
          <p><b>Shared journals:</b> if you share a trip journal, anyone with its link can read it: the places, dates, your shouts,
            your photos from that trip and the <b>first names</b> of people you tagged. Your home is never shown. Stop sharing at any time
            and the link stops working immediately.</p>
          <p><b>Check-ins with friends:</b> a member can add you to a check-in they make here only if you're connected and in one of
            their circles. By default you're asked first; you can choose to be added automatically, or not at all, overall or for each of
            your circles, in the privacy center. Until you say yes nothing changes for you and nobody sees your name on it. Once you do,
            the check-in (place, time and who added you) is copied into your own history, and the people that check-in was shared with
            see your name on it. Remove yourself at any time: the copy leaves your history and your name comes off. A name typed for
            someone without an account is shown as typed to the check-in's audience.</p>
          <p><b>Published journeys:</b> if you submit one of your trips as a journey and an editor approves it, it is public: its title,
            your summary and story, your first name, and the days, cities, places, notes and photos you chose to show, with dates by day
            or by month as you chose. Never times, who you were with, your home, or anything inside your privacy zones. Editors (the
            administrator and members they name) read it before it is published and may correct its text later, with a dated note
            readers see. You can unpublish it at any time; its page then says it was taken down, and it leaves search engines' sitemap
            within minutes.</p>
        </> },
        { id: "share", h: "Who we share it with", body: <>
          <p>We share data only with service providers that run the Service on our behalf, under their own security and privacy
            commitments:</p>
          <ul class="list-disc space-y-1 pl-5">
            <li><b><External href="https://foursquare.com/legal/privacy">Foursquare</External></b>: the data source; we call its APIs on your behalf.</li>
            <li><b><External href="https://vercel.com/legal/privacy-policy">Vercel</External></b>: website hosting, compute, background job queues and caching, and anonymous performance metrics (Speed Insights).</li>
            <li><b><External href="https://neon.tech/privacy-policy">Neon</External></b>: the Postgres database where your data and stats are stored (United States).</li>
            <li><b><External href="https://resend.com/legal/privacy-policy">Resend</External></b>: sends account emails, sign-in links and, if you subscribe, the newsletter (your name and email address, and the message).</li>
            <li><b><External href="https://www.anthropic.com/legal/privacy">Anthropic</External></b>: only when you ask for an AI draft (a trip plan's first agenda, or a
              journey's story), or AI labels for your photos: the stops, or the journey's public copy and your own words for it, or the photos'
              small thumbnails (nothing else: no names, places or dates) are sent to write the draft or label the scene. Nothing else of yours.</li>
            <li><b><External href="https://www.cloudflare.com/privacypolicy/">Cloudflare R2</External></b>: encrypted storage in two separate buckets, each with its own key: one for the media archive,
              offline copies and map tiles, and one for backups of the database.</li>
            <li><b><External href="https://foundation.wikimedia.org/wiki/Policy:Privacy_policy">Wikimedia Commons</External></b>: photos of famous places in the games load from Wikimedia, which sees your IP address.</li>
            <li><b>Map tiles</b>: maps load their background from OpenFreeMap (the default), from Mapbox, or from our own copy of the
              Protomaps map served by internetadventurer.com itself. OpenFreeMap or Mapbox sees
              your IP address and which part of the map you're looking at, not who you are; with our own copy, no map provider does. Map
              lettering loads from Protomaps' font files on GitHub Pages, which sees your IP address.</li>
            <li><b>OpenStreetMap Nominatim, Overture Maps, Foursquare Open Source Places</b>: open place data, looked up by place
              coordinates and ids only (see "Open place facts" above).</li>
            <li><b>Mapbox search</b>: if we use it and you're signed in, what you type into search (three
              letters or more) is sent from our server to Mapbox to find places anywhere in the world. Mapbox doesn't see your IP address
              or who you are, and we don't store or cache those results. Mapbox may also be asked for the neighborhood of places that
              open data couldn't name, by coordinates only, never who visited them.</li>
            <li><b>Wikidata, OpenStreetMap Overpass, geoBoundaries</b>: open lists of parks, wonders and boundaries, fetched by the
              server; they never receive member data.</li>
            <li><b><External href="https://www.firecrawl.dev/privacy-policy">Firecrawl</External></b>: a weekly research run reads public web pages (sticker lists, park lists, top-100 lists); it never
              receives member data.</li>
            <li><b><External href="https://policies.google.com/privacy">Google Places</External></b>: if we link a place to Google Maps, its name and coordinates are
              sent from our server to find its Google place ID, once per place. Never who visited it or when.</li>
            <li><b><External href="https://docs.github.com/site-policy/privacy-policies/github-general-privacy-statement">GitHub</External></b>: runs our monthly map and place-data jobs; it receives place ids and coordinates, never member data. Backups
              may include the site's source code from GitHub, never the other way round.</li>
            <li><b><External href="https://www.census.gov/about/policies/privacy.html">US Census Geocoder</External></b>: the street
              lookup sends the address you type to the Census Bureau to find it. We keep nothing, not even in our logs.</li>
          </ul>
          <p>We may disclose information if required by law or to protect the Service and its users. If the Service is discontinued, data
            is deleted, not transferred.</p>
        </> },
        { id: "checkin-data", h: "Check-in data & retention", body: <>
          <p>Check-ins you import belong to the app that holds them (Foursquare, for check-ins from Foursquare and Swarm), and its terms come first. We keep imported check-ins only while that account is connected,
            use it only to provide the Service, and refresh it from Foursquare rather than treating our copy as a permanent record.</p>
          <p>When you disconnect or ask us to delete your account, we revoke and delete your token immediately and delete your data and
            derived statistics within 30 days. Backups may hold a deleted account for at most 30 days; after that it is removed from every
            backup, along with any archived photos, and a deleted account is never restored from a backup. Inactive accounts may be deleted after 12 months.
            Data you exported is under your control.</p>
          <p><b>Backups to your own storage.</b> If you add an S3-compatible bucket, we store its address and your access keys
            encrypted, use them only to write your backups there, and delete them as soon as you remove the bucket or your account.
            What we write to your bucket is under your control and your storage provider's terms; deleting your account here does not
            delete it there.</p>
        </> },
        { id: "rights", h: "Your choices & rights", body: <>
          <ul class="list-disc space-y-1 pl-5">
            <li><b>Private profile:</b> opt out of public pages and leaderboards on your Account page.</li>
            <li><b>Correct:</b> edit your display name, home city and email address on your Account page.</li>
            <li><b>Access &amp; export:</b> download everything we hold for you from your Account page: every imported table with
              the raw responses, your stats, maps of your check-ins and saved places, and everything else of yours (contributions,
              circles, trips, devices and journals). Passwords, tokens and keys are never included.</li>
            <li><b>Delete:</b> delete your account on your Account page, or email us, and we delete everything as described above. Facts
              you contributed that an editor accepted are open data (CC0); they stay, without your name. The site administrator's
              account is the one exception; it can't be deleted from the site.</li>
            <li><b>Revoke:</b> remove Internet Adventurer from your connected apps in your Foursquare account settings at any time.</li>
            <li><b>Correct:</b> update your data in Foursquare or Swarm; we pick up the change on the next sync.</li>
          </ul>
          <p>Depending on where you live (for example under the GDPR or CCPA/CPRA), you may have further rights to access, correct, delete
            or object to processing. Email <a class="text-primary" href={`mailto:${CONTACT}`}>{CONTACT}</a> and we will respond within 30 days.
            We do not sell or "share" personal information for cross-context behavioral advertising.</p>
        </> },
        { id: "security", h: "Security", body: <>
          <p>Traffic is encrypted with HTTPS; tokens and keys are encrypted at rest; secrets are redacted from logs; and access to
            production systems is limited to the operator. No system is perfectly secure, and we cannot guarantee absolute security.
            We will notify affected users of a breach as required by law.</p>
        </> },
        { id: "children", h: "Children", body: <>
          <p>The Service is not directed to, and may not be used by, anyone under 18. We do not knowingly collect data from children; if
            you believe a child has connected an account, contact us and we will delete it.</p>
        </> },
        { id: "changes", h: "Changes & contact", body: <>
          <p>We may update this policy; the date above shows the current version, and material changes will be noted on the site. See also
            our <Link to="/terms-of-use" class="text-primary">Terms of Use</Link>. Contact: <a class="text-primary" href={`mailto:${CONTACT}`}>{CONTACT}</a>.</p>
        </> },
      ]}
    />
  );
}
