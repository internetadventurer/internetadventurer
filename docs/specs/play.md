<img src="../assets/banner-spec-play.svg" alt="Play: What it does, for whom, and how we know it works." width="100%" />

**Promise:** *Games built from real places: play alone in a minute, or race friends live.*
**For:** everyone, with or without an account (accounts add boards and races).
**Why it matters:** play is the front door for visitors and a daily habit for members.
**Success:** daily players, returning streaks, challenges sent and accepted, race rooms filled.
**Cost:** daily rounds are the same for everyone, so visitors read a CDN-cached copy (`?as=guest`); members' boards are a small query. Live race rooms poll while open (Vercel function time); minimal mode stops new rooms. No paid APIs.

## Games (`/games`)
- **Guess where (daily):** five landmarks a day, the same for everyone; guess on a globe; scored by distance.
  Visitors can play a practice round; members get daily boards.
- **Higher or lower:** taller? older? farther north? Keep the streak going; streaks bank on a board.
- **Spin the globe / place of the day:** a random real place, with the story of why it's interesting; spin pools from
  your saved or loved places.
- **Challenges:** send your round to a friend at a link; they play the same five without an account.
- **Live races:** rooms of up to 20 explorers answer the same rounds against the clock; a lobby shows who's online.
- **Fair play:** answers faster than humanly possible are flagged in Admin › Security; per-player rate limits.
- **Edge cases:** a full room (21st player refused); players who stop polling show as away; minimal cost mode pauses new
  rooms (explained on the button); a fresh database still has a curated pool.
- **Marketing line:** *How well do you really know the world?*

## Bingo & quests (`/bingo`)
- **How:** a travel bingo card that fills itself in from your checkins, and a quest for every collection, from bronze to platinum.
- **Marketing line:** *Your next trip, as a game.*

## Labs (`/labs`)
- **How:** ideas we're trying in public: travel twin, antipodes and extremes, postcard maker.
- **Marketing line:** *Try what's next before anyone else.*
