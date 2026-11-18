# Circles, sharing, safety and federation

**Promise:** *Share exactly as much as each person deserves, find each other when it matters, and never depend on one company to do it.*
**For:** friends, close friends and family; anyone heading out alone; people who run their own server.
**Why it matters:** the Foursquare friend graph was someone else's. Ours is built in, granular, and works across servers.
**Success:** circles created; group trips planned; Check Ins started and completed; follows across servers.
**Cost:** small; live location is short-lived and never stored long-term.

Status: **Next** in the coming phases · **Later** with the apps.

## Circles · Next
- **Levels:** public, friends, close friends, family and custom circles.
- **Per circle:** history precision (none, country, city, exact place), current location (off, latest check-in, live from the phone for a set time), and which lists, trips and tours it sees.
- **Follows need approval.** Nothing is inferred about someone who shares nothing.

## Our own check-ins · Next
- **How:** check in from the web now and the apps later; each check-in is an ActivityPub `Arrive` activity on a `Place`, addressed to the circles you choose. Public check-ins appear on Mastodon and other ActivityPub apps as posts.

## Federation · Next
- **How:** every member is an actor (`@you@internetadventurer.com`); any copy of Internet Adventurer can federate with any other; non-public check-ins go only to servers whose members you've allowed; live location never leaves its circle's servers.

## Safety · Next
- **Last seen:** for an emergency circle you choose, one page with every recent signal: last check-in, last live point, last photo location, last import, battery and app activity where the phone sends it, and friends' reports ("saw her at the trailhead at 9"), each with its time, source and accuracy.
- **Check In:** "back by 6 from Half Dome"; if you don't mark yourself safe, your emergency circle gets the last-seen page and your plan.
- **SOS:** one action sends a live link and the last-seen page to the emergency circle. We never call emergency services and say so plainly.
- **Privacy:** off until you set up an emergency circle; links expire; you see every view of your page.

## Live tracking · Later
- **How:** phone and watch GPS plus every signal we already hold (imports, check-ins, photos, friends' reports), fused into one last-known position with its confidence.
