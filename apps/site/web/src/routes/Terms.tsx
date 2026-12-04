import { Link } from "@tanstack/solid-router";
import { CONTACT, LegalPage } from "~/components/Legal";

export default function Terms() {
  return (
    <LegalPage
      page="terms"
      title="Terms of Use"
      intro={<>
        <b>The short version:</b> Internet Adventurer is a free, <b>strictly non-commercial</b> personal project of Dustin Whittle. No company is behind it.
        It keeps <b>your</b> location history, from the apps you import, as a private archive and personal travel insights.
        Data from those apps stays <b>owned by them</b>; we only show it back to you. It also publishes <b>open data about places</b>
        from our own research. It comes with <b>no guarantees and no warranties</b>, its operator accepts <b>no liability</b>, and it
        may change or <b>shut down at any time</b>. Keep your own export or backup. By using it you agree to these terms.
      </>}
      sections={[
        { id: "acceptance", h: "Agreement & eligibility", body: <>
          <p>These Terms of Use ("Terms") govern your use of internetadventurer.com and its related features (the "Service"), operated
            by Dustin Whittle as a personal project ("we", "us"). By using the Service, creating an account or connecting an import source, you agree to these Terms
            and to our <Link to="/privacy-policy" class="text-primary">Privacy Policy</Link>. If you do not agree, do not use the Service.</p>
          <p>You must be at least 18 years old and able to form a binding agreement. The Service is in beta: accounts are approved
            individually and we may decline or revoke access at our discretion.</p>
        </> },
        { id: "personal", h: "A personal project, with no guarantees", body: <>
          <p>The Service is run by one person in his own time and at his own cost. It is not a company, a product or a business, and
            nothing here is a promise. It exists for as long as its operator wants to manage and pay for it, or until donations make it
            self-funded and it moves to an independent non-profit foundation, which is the long-term plan (see
            <a class="text-primary" href="https://github.com/internetadventurer/internetadventurer/blob/main/docs/governance.md" target="_blank" rel="noopener"> governance</a>).</p>
          <p>We may transfer the Service, these Terms and the data needed to run it to such a non-profit successor. If that happens,
            we will tell you first, and you can export, back up or delete your data before it moves.</p>
        </> },
        { id: "non-commercial", h: "Strictly non-commercial", body: <>
          <p>The Service is a personal, non-commercial project. It is free, carries no advertising, sells nothing, has no paid tiers,
            and does not sell, license, rent or monetize any data. We will not use it for any commercial purpose.</p>
          <p>You may use the Service only for your own personal, non-commercial purposes. You may not use it, or anything obtained from
            it, on behalf of a business, for marketing or lead generation, for research sold to others, for resale, or for any other
            commercial use.</p>
        </> },
        { id: "foursquare", h: "Foursquare owns the data", body: <>
          <p>Checkins, venues, lists, tips, photos, ratings and other content shown in the Service come from Foursquare Labs, Inc.
            ("Foursquare") through its official APIs. That content belongs to Foursquare and/or the users who created it, and is
            governed by Foursquare's own terms and privacy policy. We claim no ownership of it and grant you no rights in it.</p>
          <p>We simply retrieve your data with your permission and display it back to you as charts, maps, lists and statistics. Your use
            of Foursquare and Swarm remains subject to <a class="text-primary" href="https://foursquare.com/legal/terms" target="_blank" rel="noopener">Foursquare's Terms</a>.</p>
          <p>Internet Adventurer is an independent project. It is <b>not affiliated with, sponsored or endorsed by Foursquare</b>.
            "Foursquare" and "Swarm" are trademarks of Foursquare Labs, Inc., used only to describe the data source.</p>
        </> },
        { id: "open-data", h: "Open place data, and what stays closed", body: <>
          <p><b>Our own place data is open.</b> Our place research (who does what in a place, facts and rankings we checked, each
            with its source) is published under <b>CC0</b>. Use it freely, from the site, the download or the API.</p>
          <p><b>Data from other services is not.</b> Venues, check-ins and other content from Foursquare, and data we show from
            other sources, keep their owners' terms and licences, credited where they appear. The Service is not a substitute for,
            or competitor to, the Foursquare Places API or any Foursquare product.</p>
          <p>You may not use the Service to collect, extract, scrape, crawl, bulk-download or redistribute data from those other
            services, or other members' data; to build or enhance a database from them; or to obtain business listings, contact
            details or marketing lists.</p>
        </> },
        { id: "compliance", h: "Foursquare platform terms", body: <>
          <p>We access Foursquare only through its official APIs, with your authorization and within its published limits. We use your
            data only to provide the Service to you, credit Foursquare as the source, and never sell, license or monetize it.</p>
          <p>We operate the Service under Foursquare's developer terms and policies. If Foursquare changes its terms or asks us to change
            or stop anything, we will do so promptly, even if that means removing features or shutting down the Service.</p>
        </> },
        { id: "account", h: "Your account & conduct", body: <>
          <p>You connect by authorizing the Service through Foursquare's OAuth screen; we never see your Foursquare password. You can
            revoke access at any time in your Foursquare settings or by disconnecting in the Service.</p>
          <p>You agree not to: misuse or overload the Service; attempt to access other people's data or non-public areas; probe, scan or
            bypass security or rate limits; use bots or automated access; impersonate anyone; or use the Service unlawfully or in
            violation of Foursquare's terms.</p>
          <p>Some features can write to your Foursquare account (for example saving places or publishing "Best of" lists). They are off
            by default and run only if you turn them on; you are responsible for content published to your own account.</p>
        </> },
        { id: "exports", h: "Exports", body: <>
          <p>Exports contain your own data, for your personal archival use only. They do not
            grant any rights in Foursquare's data, and you must keep using them in line with these Terms and Foursquare's terms.</p>
          <p><b>Backups to your own storage.</b> You can give the Service an S3-compatible bucket and access keys so it writes your
            export there, now or on a schedule. The bucket, its keys, its costs and its security are yours: use keys that can only write
            to that bucket, and revoke them whenever you like. We store the keys encrypted and use them only to write your backups. We
            are not responsible for the storage provider, for what happens to the data once it is in your bucket, or for a backup that
            fails or is incomplete; check your backups.</p>
        </> },
        { id: "availability", h: "Changes, suspension & shutdown", body: <>
          <p>The Service is an experimental hobby project. We may change, limit, suspend or <b>permanently discontinue</b> any part of it,
            or all of it, <b>at any time, for any reason, with or without notice</b>, and we may suspend or terminate any account. When the
            Service shuts down, stored data will be deleted. Keep your own exports if you want a copy. We have no obligation to provide
            support, updates, uptime or data retention.</p>
          <p>To keep running costs bounded, the Service may switch itself to a <b>low-cost or read-only mode</b> at any time: for example
            when spending approaches its budget, during a sudden spike in traffic, or when the database is unavailable. In those modes
            some features are turned off, maps may fall back to a simpler style, and changes you make may be paused until it returns to
            normal.</p>
        </> },
        { id: "warranty", h: "No warranties", body: <>
          <p class="uppercase">The Service is provided "as is" and "as available", without warranties of any kind, express or implied,
            including warranties of merchantability, fitness for a particular purpose, accuracy, availability and non-infringement.</p>
          <p>Statistics, scores, distances, maps and rankings are approximate, may be wrong or out of date, and are for fun and personal
            insight only. Do not rely on them for travel, safety, legal, financial or any other decisions.</p>
        </> },
        { id: "liability", h: "Limitation of liability", body: <>
          <p class="uppercase">To the fullest extent permitted by law, we accept no liability for the Service and will not be liable for
            any direct, indirect, incidental, special, consequential or punitive damages, or any loss of data, profits or goodwill, arising
            from or related to the Service, including its shutdown, downtime, errors, or the loss of anything stored in it. Our total
            liability for any claim is limited to zero dollars (US $0), as the Service is provided free of charge.</p>
          <p>Some jurisdictions do not allow certain limitations, so some of these may not apply to you. You agree to indemnify us against
            claims arising from your misuse of the Service or breach of these Terms.</p>
        </> },
        { id: "general", h: "Changes to these Terms & contact", body: <>
          <p>We may update these Terms. The date above shows the latest version; continuing to use the Service after a change means you
            accept it. If any part is unenforceable, the rest remains in effect. These Terms are governed by the laws of the State of
            California, USA, without regard to conflict-of-law rules.</p>
          <p>Contact: <a class="text-primary" href={`mailto:${CONTACT}`}>{CONTACT}</a>.</p>
        </> },
      ]}
    />
  );
}
