/**
 * The app's map of itself: five hubs, each a shelf of pages. The sidebar shows the five hubs (and the open hub's
 * pages), the mobile tab bar shows the five hubs, hub pages show their shelf as cards, and search indexes it all.
 * One list, so navigation can't drift out of sync.
 */
import { CalendarDays, Camera, Flag, CircleDot, ShieldCheck, LifeBuoy, Medal, Award, BarChart3, BookOpen, CalendarHeart, Compass, Dices, FlaskConical, Globe2, Grid3x3, HeartHandshake, History, LayoutGrid, List, Map as MapIcon, Mountain, Navigation, Plane, Repeat, Sparkles, Stamp, Users, Wine, CalendarClock, Route, Sun, Trophy, Landmark, Trees, Footprints, BadgeCheck, MapPinHouse } from "@lucide/solid";

type Page = { to: string; label: string; icon: any; blurb: string; public?: boolean; feature?: "friends" | "discovery" };
export type Hub = { id: "home" | "places" | "you" | "play" | "together"; to: string; label: string; short: string; icon: any; blurb: string; pages: Page[] };

/** A hub's pages that are switched on (feature-first pages hide while their switch is off). */
export const pagesOf = (h: Hub, f?: { friends?: boolean; discovery?: boolean }) => h.pages.filter((p) => !p.feature || Boolean(f?.[p.feature]));

export const HUBS: Hub[] = [
  { id: "home", to: "/", label: "Home", short: "Home", icon: BarChart3, blurb: "Your atlas at a glance", pages: [] },
  { id: "places", to: "/places", label: "Map & places", short: "Places", icon: Compass, blurb: "Everywhere you've been, and everywhere you want to go", pages: [
    { to: "/map", label: "Map", icon: MapIcon, blurb: "Where you are: places you've been, saved and still to visit, what's good nearby, and where it's busy right now. Check in from it.", public: true },
    { to: "/popular", label: "What's popular", icon: Sparkles, blurb: "The most popular places this week, month and year, with everyone and for you.", public: true },
    { to: "/worlds-best", label: "The world's best", icon: Trophy, blurb: "The world's best places in one ranked list, from wonders to gardens, every name sourced, up to the top 2,000.", public: true },
    { to: "/places/world", label: "Place reference", icon: Globe2, blurb: "Every country, region, city, neighbourhood and famous street: sourced facts, rankings, fun facts and where to find more." },
    { to: "/weekend", label: "This weekend", icon: Sun, blurb: "The best places to go this weekend, from your home, your tastes and the forecast, each saying why." },
    { to: "/places/lists", label: "Best-of lists", icon: Trophy, blurb: "Rankings, guides, Michelin stars and awards, with links to every publisher.", public: true },
    { to: "/places/streets", label: "Famous streets", icon: Route, blurb: "The world's famous streets, promenades and squares, ticked off as you walk them.", public: true },
    { to: "/explore", label: "Explore map", icon: Compass, blurb: "Every place on one map: visited in green, still to go in blue, heatmaps on top." },
    { to: "/best", label: "Best of", icon: Award, blurb: "Your highest-rated places, by country, region and city." },
    { to: "/atlas", label: "Atlas", icon: MapIcon, blurb: "Countries, states and cities you've been to, coloured in." },
    { to: "/wonders", label: "Wonders", icon: Mountain, blurb: "Landmark collections (UNESCO, wonders, national parks) to tick off." },
    { to: "/tastes", label: "Tastes", icon: Wine, blurb: "What you eat and drink around the world." },
    { to: "/journeys", label: "Next journeys", icon: Navigation, blurb: "Saved places clustered into trips worth taking." },
    { to: "/tours", label: "Tours", icon: Flag, blurb: "Themed tours to finish: national parks, battlefields and forts, ballparks, Route 66 and more.", public: true },
    { to: "/plans", label: "Planner", icon: CalendarDays, blurb: "Day-by-day agendas and checklists, alone or with friends, at the best time to go." },
    { to: "/lists", label: "Lists", icon: List, blurb: "Your saved lists from any import, plus the best-of lists we keep for you." },
    { to: "/checkins", label: "Checkins", icon: Globe2, blurb: "Your whole history, searchable and exportable." },
    { to: "/location", label: "Location map", icon: MapIcon, blurb: "Your points, routes, heatmap, fog of war, areas and a day replayed, on a map or a globe. Only you see it." },
    { to: "/seasons", label: "Where people go", icon: Sun, blurb: "Where explorers from each region go each month, from the community's own trips.", public: true },
    { to: "/places/heritage", label: "World Heritage", icon: Landmark, blurb: "UNESCO in full: World Heritage by category, sites in danger, the Tentative List, Biosphere Reserves and Geoparks.", public: true },
    { to: "/places/parks", label: "Park systems", icon: Trees, blurb: "National parks and the systems like them, country by country.", public: true },
    { to: "/places/trails", label: "Trails and routes", icon: Footprints, blurb: "Long-distance trails, pilgrimage routes and scenic byways, ticked off as you go.", public: true },
    { to: "/places/best", label: "Best places to start fresh", icon: Sparkles, blurb: "Countries, US states, metro areas and cities ranked by what matters to you, every value with its source.", public: true },
    { to: "/places/move", label: "Where to move from here", icon: Plane, blurb: "The best places to move to for your passport and home: getting in, prices, language and distance.", public: true },
    { to: "/places/street", label: "Who serves this address?", icon: MapPinHouse, blurb: "Type a US address: who supplies power and water, who takes the trash, the flood zone and the districts. Nothing you type is stored.", public: true },
    { to: "/places/licences", label: "Licences and who issues them", icon: BadgeCheck, blurb: "Driving, boating and pilot licences, paragliding and diving, residence: who does what, from official sources.", public: true },
  ] },
  { id: "you", to: "/you", label: "Story & stats", short: "Story", icon: BookOpen, blurb: "Your travels told as a story", pages: [
    { to: "/haunts", label: "Your haunts", icon: Repeat, blurb: "The places you keep coming back to, when you usually go, and your week hour by hour." },
    { to: "/progress", label: "Progress", icon: Medal, blurb: "Your explorer level, milestones and badges, and what's next." },
    { to: "/story", label: "Your story", icon: BookOpen, blurb: "Your travel personality, milestones and collections." },
    { to: "/trips", label: "Trips", icon: Plane, blurb: "Trips found in your history, each with a journal, photos and route." },
    { to: "/photos", label: "Photo library", icon: Camera, blurb: "Every photo of yours by year, kind and source, with where and when it was taken." },
    { to: "/my-journeys", label: "Your journeys", icon: BookOpen, blurb: "Trips you're publishing as stories, reviewed by an editor before anyone sees them." },
    { to: "/passport", label: "Passport", icon: Stamp, blurb: "A stamp for every country, ready to share." },
    { to: "/days-per-country", label: "Days per country", icon: Flag, blurb: "How many days you spent in each country, every year, from check-ins and location history." },
    { to: "/year", label: "Year in review", icon: CalendarHeart, blurb: "Wrapped for any year you travelled." },
    { to: "/timeline", label: "Timeline", icon: CalendarDays, blurb: "Every day you've been somewhere, with visits found in your location history." },
    { to: "/day", label: "On this day", icon: CalendarClock, blurb: "Replay any day: the cities and every place you went, in local time." },
    { to: "/time-machine", label: "Time machine", icon: History, blurb: "Watch your whole life fill the map, day by day." },
    { to: "/habits", label: "Habits", icon: Repeat, blurb: "Favourite times, regular places and streaks." },
    { to: "/friends", label: "Friends", icon: HeartHandshake, blurb: "Who you travel with, and where.", feature: "friends" },
  ] },
  { id: "play", to: "/play", label: "Play", short: "Play", icon: Dices, blurb: "Games built from real places", pages: [
    { to: "/games", label: "Games", icon: Dices, blurb: "Daily guess, higher or lower, live races and challenges.", public: true },
    { to: "/bingo", label: "Bingo & quests", icon: Grid3x3, blurb: "Travel bingo cards and quests from your own history." },
    { to: "/labs", label: "Labs", icon: FlaskConical, blurb: "Ideas we're trying: travel twin, antipodes, postcards." },
  ] },
  { id: "together", to: "/community", label: "Community", short: "Community", icon: Users, blurb: "Explorers, leaderboards and the shared globe", pages: [
    { to: "/community", label: "Community", icon: Users, blurb: "The explorers' globe, totals and top places.", public: true },
    { to: "/social", label: "Timeline", icon: History, blurb: "Your circles' check-ins, the community's at city level, and your own." },
    { to: "/circles", label: "Circles", icon: CircleDot, blurb: "Your people, each seeing exactly as much as you choose." },
    { to: "/privacy-center", label: "Privacy center", icon: ShieldCheck, blurb: "Who sees what of yours, on one page, and every link you've shared." },
    { to: "/safety", label: "Safety", icon: LifeBuoy, blurb: "An emergency circle, back-by plans, SOS and a last-seen page." },
    { to: "/features", label: "Features", icon: LayoutGrid, blurb: "Everything Internet Adventurer does, free.", public: true },
    { to: "/use-cases", label: "Use cases", icon: Sparkles, blurb: "What explorers use it for.", public: true },
  ] },
];

const owner = (path: string) => {
  for (const h of HUBS) if (h.id !== "home" && (path === h.to || h.pages.some((p) => path.startsWith(p.to.split("?")[0])))) return h;
  if (path.startsWith("/users/") || path.startsWith("/u/") || path.startsWith("/story/compare")) return HUBS[4];
  if (path.startsWith("/games") || path.startsWith("/j/")) return path.startsWith("/games") ? HUBS[3] : HUBS[2];
  return HUBS[0];
};
/** The hub a path belongs to (Home for anything unassigned: account, admin, legal pages). */
export const hubOf = (path: string): Hub => (path === "/" ? HUBS[0] : owner(path));
