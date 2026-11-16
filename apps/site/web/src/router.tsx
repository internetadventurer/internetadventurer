import { createRootRoute, createRoute, createRouter, lazyRouteComponent, redirect } from "@tanstack/solid-router";
import { Layout } from "./components/Layout";
// every page is its own chunk, fetched on first visit (or on hover, see defaultPreload)
const page = (load: () => Promise<any>, name = "default") => lazyRouteComponent(load, name);
const Overview = page(() => import("./routes/Overview"));
const PlacesHub = page(() => import("./routes/Hub"), "PlacesHub");
const YouHub = page(() => import("./routes/Hub"), "YouHub");
const PlayHub = page(() => import("./routes/Hub"), "PlayHub");
const Features = page(() => import("./routes/Marketing"), "Features");
const UseCases = page(() => import("./routes/Marketing"), "UseCases");
const Explore = page(() => import("./routes/Explore"));
const Checkins = page(() => import("./routes/Checkins"));
const Best = page(() => import("./routes/Best"));
const Atlas = page(() => import("./routes/Atlas"));
const Lists = page(() => import("./routes/Lists"));
const Story = page(() => import("./routes/Story"));
const StoryCompare = page(() => import("./routes/StoryCompare"));
const Wonders = page(() => import("./routes/Wonders"));
const Tastes = page(() => import("./routes/Wonders"), "Tastes");
const Journeys = page(() => import("./routes/Journeys"));
const ListDetail = page(() => import("./routes/Lists"), "ListDetail");
const Privacy = page(() => import("./routes/Privacy"));
const Terms = page(() => import("./routes/Terms"));
const BuiltWith = page(() => import("./routes/BuiltWith"));
const Community = page(() => import("./routes/Community"));
const Explorer = page(() => import("./routes/Explorer"));
const Account = page(() => import("./routes/Account"));
const Admin = page(() => import("./routes/Admin"));
const Login = page(() => import("./routes/Login"));
const Trips = page(() => import("./routes/Trips"));
const SharedJournal = page(() => import("./routes/SharedJournal"));
const Friends = page(() => import("./routes/Friends"));
const Habits = page(() => import("./routes/Habits"));
const Games = page(() => import("./routes/Games"));
const Passport = page(() => import("./routes/Fun"));
const YearInReview = page(() => import("./routes/Fun"), "YearInReview");
const TimeMachine = page(() => import("./routes/Fun"), "TimeMachine");
const DayPage = page(() => import("./routes/Day"));
const Bingo = page(() => import("./routes/Fun"), "Bingo");
const Labs = page(() => import("./routes/Fun"), "Labs");
const GuessPage = page(() => import("./routes/Games"), "GuessPage");
const RoomPage = page(() => import("./routes/Games"), "RoomPage");
const ChallengePage = page(() => import("./routes/Games"), "ChallengePage");
const HigherLowerPage = page(() => import("./routes/Games"), "HigherLowerPage");

const strings = (s: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(s).filter(([, v]) => v !== undefined && v !== null && v !== "").map(([k, v]) => [k, String(v)])) as Record<string, string>;

const root = createRootRoute({ component: Layout });
const r = <P extends string>(path: P, component: any, search = false) =>
  createRoute({ getParentRoute: () => root, path, component, validateSearch: search ? strings : (s: Record<string, unknown>) => strings(s) });

const routes = {
  overview: r("/", Overview),
  explore: r("/explore", Explore),
  checkins: r("/checkins", Checkins, true),
  // hubs: one shelf of pages each (see lib/hubs.ts)
  places: r("/places", PlacesHub),
  you: r("/you", YouHub),
  play: r("/play", PlayHub),
  features: r("/features", Features),
  useCases: r("/use-cases", UseCases),
  atlas: r("/atlas", Atlas, true),
  best: r("/best", Best, true),
  top: createRoute({ getParentRoute: () => root, path: "/top", validateSearch: strings,
    beforeLoad: ({ search }) => { throw redirect({ to: "/best", search: { ...(search as any), view: "leaderboard" } as any }); } }),
  lists: r("/lists", Lists, true),
  list: r("/lists/$listId", ListDetail),
  account: r("/account", Account),
  privacy: r("/privacy-policy", Privacy),
  terms: r("/terms-of-use", Terms),
  builtWith: r("/built-with", BuiltWith),
  community: r("/community", Community),
  explorer: r("/u/$handle", Explorer),
  admin: r("/administration", Admin),
  adminTab: r("/administration/$tab", Admin),
  // the old address keeps working
  adminOld: createRoute({ getParentRoute: () => root, path: "/admin", beforeLoad: () => { throw redirect({ to: "/administration" }); } }),
  adminOldTab: createRoute({ getParentRoute: () => root, path: "/admin/$tab",
    beforeLoad: ({ params }: any) => { throw redirect({ to: "/administration/$tab", params: { tab: params.tab } } as any); } }),
  login: r("/authentication/login", Login, true),
  trips: r("/trips", Trips, true),
  journal: r("/j/$token", SharedJournal),
  friends: r("/friends", Friends),
  habits: r("/habits", Habits),
  story: r("/story", Story),
  wonders: r("/wonders", Wonders, true),
  tastes: r("/tastes", Tastes, true),
  journeys: r("/journeys", Journeys, true),
  storyCompare: r("/story/compare/$handle", StoryCompare),
  games: r("/games", Games),
  guess: r("/games/guess", GuessPage, true),
  room: r("/games/room/$code", RoomPage),
  challenge: r("/games/challenge/$id", ChallengePage),
  higherLower: r("/games/higher-lower", HigherLowerPage),
  passport: r("/passport", Passport),
  year: r("/year", YearInReview, true),
  timeMachine: r("/time-machine", TimeMachine),
  day: r("/day", DayPage),
  bingo: r("/bingo", Bingo),
  labs: r("/labs", Labs),
};

const routeTree = root.addChildren([routes.overview, routes.you, routes.play, routes.features, routes.useCases, routes.explore, routes.checkins, routes.places, routes.atlas, routes.best, routes.top, routes.lists,
  routes.list, routes.account, routes.privacy, routes.terms, routes.builtWith, routes.community, routes.explorer, routes.admin, routes.adminTab, routes.adminOld, routes.adminOldTab, routes.login, routes.trips, routes.journal, routes.friends, routes.habits, routes.story, routes.storyCompare, routes.wonders, routes.tastes, routes.journeys,
  routes.games, routes.guess, routes.room, routes.challenge, routes.higherLower,
  routes.passport, routes.year, routes.timeMachine, routes.day, routes.bingo, routes.labs]);
function ErrorView(props: { error: Error; reset: () => void }) {
  return (
    <div class="mx-auto mt-24 max-w-md rounded-xl border bg-card p-8 text-center glow">
      <div class="vibrant-text text-2xl font-bold">Can't reach Internet Adventurer</div>
      <p class="mt-2 text-sm text-muted-foreground">The server didn't answer. Try again in a moment.</p>
      <p class="mt-2 break-words text-xs text-muted-foreground">{String(props.error?.message ?? props.error).slice(0, 200)}</p>
      <button class="vibrant mt-5 rounded-full px-5 py-2 text-sm font-medium text-white" onClick={() => { props.reset(); location.reload(); }}>Retry</button>
    </div>
  );
}
function Pending() {
  return (
    <div class="space-y-6">
      <div class="h-56 animate-pulse rounded-[28px] vibrant opacity-30" />
      <div class="grid grid-cols-2 gap-4 sm:grid-cols-3 2xl:grid-cols-6">{Array.from({ length: 6 }).map(() => <div class="h-28 animate-pulse rounded-xl bg-muted" />)}</div>
      <div class="h-64 animate-pulse rounded-xl bg-muted" />
    </div>
  );
}
export const router = createRouter({ routeTree, defaultPreload: "intent", defaultViewTransition: true, defaultErrorComponent: ErrorView as any,
  defaultPendingComponent: Pending, defaultPendingMs: 150 });
declare module "@tanstack/solid-router" { interface Register { router: typeof router } }
