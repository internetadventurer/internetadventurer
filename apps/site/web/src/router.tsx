import { errText } from "./lib/api";
import { createRootRoute, createRoute, createRouter, lazyRouteComponent, Link, redirect, useLocation } from "@tanstack/solid-router";
import type { JSX } from "@solidjs/web";
import { onCleanup } from "solid-js";
import { ErrorScene, setOffMap } from "./components/ErrorScene";
import { closest, kindOf } from "./lib/lost";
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
const Tours = page(() => import("./routes/Tours"));
const TourPage = page(() => import("./routes/Tours"), "TourPage");
const Plans = page(() => import("./routes/Plans"));
const PlanPage = page(() => import("./routes/Plans"), "PlanPage");
const SharedPlanPage = page(() => import("./routes/Plans"), "SharedPlanPage");
const Seasons = page(() => import("./routes/Seasons"));
const ListDetail = page(() => import("./routes/Lists"), "ListDetail");
const Privacy = page(() => import("./routes/Privacy"));
const Terms = page(() => import("./routes/Terms"));
const BuiltWith = page(() => import("./routes/BuiltWith"));
const OpenIndex = page(() => import("./routes/Open"));
const OpenImpact = page(() => import("./routes/Open"), "Impact");
const OpenVision = page(() => import("./routes/Open"), "Vision");
const OpenResearch = page(() => import("./routes/Open"), "Research");
const PlacePage = page(() => import("./routes/Place"));
const PlaceGuide = page(() => import("./routes/PlaceGuide"));
const StreetLookup = page(() => import("./routes/StreetLookup"));
const WorldIndex = page(() => import("./routes/Place"), "WorldIndex");
const Weekend = page(() => import("./routes/Discover"));
const Continent = page(() => import("./routes/Discover"), "Continent");
const BestLists = page(() => import("./routes/Discover"), "BestLists");
const Streets = page(() => import("./routes/Discover"), "Streets");
const Compare = page(() => import("./routes/Discover"), "Compare");
const OpenPhilosophy = page(() => import("./routes/Open"), "Philosophy");
const OpenCommunity = page(() => import("./routes/Open"), "Community");
const OpenData = page(() => import("./routes/Open"), "OpenData");
const OpenPlatform = page(() => import("./routes/Open"), "Platform");
const OpenSource = page(() => import("./routes/Open"), "Source");
const OpenGovernance = page(() => import("./routes/Open"), "Governance");
const OpenContribute = page(() => import("./routes/Open"), "Contribute");
const OpenSolutions = page(() => import("./routes/Open"), "Solutions");
const OpenFederated = page(() => import("./routes/Open"), "Federated");
const Legal = page(() => import("./routes/Legal"));
const Progress = page(() => import("./routes/Progress"));
const DataReference = page(() => import("./routes/Legal"), "DataReference");
const Community = page(() => import("./routes/Community"));
const Profile = page(() => import("./routes/Profile"));
const ProfileSettings = page(() => import("./routes/ProfileSettings"));
const Account = page(() => import("./routes/Account"));
const Admin = page(() => import("./routes/Admin"));
const Login = page(() => import("./routes/Login"));
const SignUp = page(() => import("./routes/Login"), "SignUp");
const ResetPassword = page(() => import("./routes/Login"), "ResetPassword");
const Trips = page(() => import("./routes/Trips"));
const SharedJournal = page(() => import("./routes/SharedJournal"));
const Friends = page(() => import("./routes/Friends"));
const Circles = page(() => import("./routes/Circles"));
const CirclePage = page(() => import("./routes/Circle"));
const CheckInPage = page(() => import("./routes/CheckIn"));
const MyPlace = page(() => import("./routes/MyPlace"));
const PrivacyCenter = page(() => import("./routes/PrivacyCenter"));
const MyJourneys = page(() => import("./routes/MyJourneys"));
const MyJourney = page(() => import("./routes/MyJourneys"), "MyJourney");
const Editorial = page(() => import("./routes/Editorial"));
const JourneyPage = page(() => import("./routes/Journey"));
const Newsletter = page(() => import("./routes/Newsletter"));
const Contact = page(() => import("./routes/Contact"));
const DocsHome = page(() => import("./routes/PlatformDocs"), "DocsHome");
const Quickstart = page(() => import("./routes/PlatformDocs"), "Quickstart");
const Reference = page(() => import("./routes/PlatformDocs"), "Reference");
const Libraries = page(() => import("./routes/PlatformDocs"), "Libraries");
const Examples = page(() => import("./routes/PlatformDocs"), "Examples");
const WebhooksDoc = page(() => import("./routes/PlatformDocs"), "WebhooksDoc");
const PlatformGuidelines = page(() => import("./routes/PlatformGuidelines"));
const NewApp = page(() => import("./routes/DevDashboard"), "NewApp");
const AppDetail = page(() => import("./routes/DevDashboard"), "AppDetail");
const CountryDays = page(() => import("./routes/CountryDays"), "CountryDays");
const DevDashboard = page(() => import("./routes/DevDashboard"), "Dashboard");
const OAuthConsent = page(() => import("./routes/OAuthConsent"));
const Platform = page(() => import("./routes/Platform"), "Platform");
const AppGallery = page(() => import("./routes/Platform"), "AppGallery");
const CaseStudy = page(() => import("./routes/Platform"), "CaseStudy");
const PhotoLibrary = page(() => import("./routes/PhotoLibrary"));
const Timeline = page(() => import("./routes/Timeline"));
const LocationMap = page(() => import("./routes/LocationMap"));
const Invite = page(() => import("./routes/Invite"));
const Safety = page(() => import("./routes/Safety"));
const SafetyPerson = page(() => import("./routes/Safety"), "SafetyPerson");
const SeenLink = page(() => import("./routes/Safety"), "SeenLink");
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
const Heritage = page(() => import("./routes/World"));
const BestPlaces = page(() => import("./routes/BestPlaces"));
const MovePlaces = page(() => import("./routes/MovePlaces"));
const Licences = page(() => import("./routes/Licences"));
const LicenceTopic = page(() => import("./routes/Licences"), "LicenceTopic");
const OpenPlacesData = page(() => import("./routes/OpenPlacesData"));
const HeritageCategory = page(() => import("./routes/World"), "HeritageCategory");
const Parks = page(() => import("./routes/World"), "Parks");
const ParkSystem = page(() => import("./routes/World"), "ParkSystem");
const ParkCountry = page(() => import("./routes/World"), "ParkCountry");
const Trails = page(() => import("./routes/World"), "Trails");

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
  open: r("/open", OpenIndex),
  openPhilosophy: r("/open/philosophy", OpenPhilosophy),
  openCommunity: r("/open/community", OpenCommunity),
  openData: r("/open/data", OpenData),
  openPlatform: r("/open/platform", OpenPlatform),
  openSource: r("/open/source", OpenSource),
  openGovernance: r("/open/governance", OpenGovernance),
  openContribute: r("/open/contribute", OpenContribute),
  openSolutions: r("/open/solutions", OpenSolutions),
  openFederated: r("/open/federated", OpenFederated),
  openImpact: r("/open/impact", OpenImpact),
  openVision: r("/open/vision", OpenVision),
  openResearch: r("/open/research", OpenResearch),
  world: r("/places/world", WorldIndex),
  place: r("/place/$slug", PlacePage),
  placeGuide: r("/place/$slug/guide", PlaceGuide),
  continent: r("/places/world/$continent", Continent),
  bestLists: r("/places/lists", BestLists),
  streets: r("/places/streets", Streets),
  compare: r("/places/compare", Compare, true),
  weekend: r("/weekend", Weekend, true),
  legal: r("/legal", Legal),
  progress: r("/progress", Progress),
  dataRef: r("/data", DataReference),
  community: r("/community", Community),
  explorer: r("/users/$handle", Profile, true),
  // /u/<handle> is the short alias; /users/<handle> is the page's one address (vercel.json redirects it on the server too).
  explorerShort: createRoute({ getParentRoute: () => root, path: "/u/$handle",
    beforeLoad: ({ params, location }: any) => { throw redirect({ to: "/users/$handle", params: { handle: params.handle }, search: location.search, replace: true } as any); } }),
  profileSettings: r("/profile", ProfileSettings),
  admin: r("/administration", Admin),
  adminTab: r("/administration/$tab", Admin, true),
  // the old address keeps working
  adminOld: createRoute({ getParentRoute: () => root, path: "/admin", beforeLoad: () => { throw redirect({ to: "/administration" }); } }),
  adminOldTab: createRoute({ getParentRoute: () => root, path: "/admin/$tab",
    beforeLoad: ({ params }: any) => { throw redirect({ to: "/administration/$tab", params: { tab: params.tab } } as any); } }),
  login: r("/authentication/login", Login, true),
  signup: r("/authentication/signup", SignUp, true),
  reset: r("/authentication/reset", ResetPassword, true),
  trips: r("/trips", Trips, true),
  journal: r("/j/$token", SharedJournal),
  friends: r("/friends", Friends),
  circles: r("/circles", Circles),
  circle: r("/circles/$id", CirclePage),
  checkIn: r("/check-in", CheckInPage),
  myPlace: r("/my-places/$id", MyPlace),
  privacyCenter: r("/privacy-center", PrivacyCenter),
  myJourneys: r("/my-journeys", MyJourneys),
  myJourney: r("/my-journeys/$id", MyJourney),
  editorial: r("/editorial", Editorial),
  journey: r("/journey/$slug", JourneyPage),
  newsletter: r("/newsletter", Newsletter, true),
  contact: r("/contact", Contact, true),
  // the developer platform, one section: the landing page, the documentation, the gallery, the guidelines and the dashboard.
  // Its earlier addresses (/developers, /platform/developers/…) keep working.
  developersOld: createRoute({ getParentRoute: () => root, path: "/developers", beforeLoad: () => { throw redirect({ to: "/platform/documentation" as any }); } }),
  developersOld2: createRoute({ getParentRoute: () => root, path: "/platform/developers", beforeLoad: () => { throw redirect({ to: "/platform/documentation" as any }); } }),
  devDashboardOld: createRoute({ getParentRoute: () => root, path: "/platform/developers/dashboard", beforeLoad: () => { throw redirect({ to: "/platform/dashboard" as any }); } }),
  appGalleryOld: createRoute({ getParentRoute: () => root, path: "/platform/developers/apps", beforeLoad: () => { throw redirect({ to: "/platform/gallery" as any }); } }),
  caseStudyOld: createRoute({ getParentRoute: () => root, path: "/platform/developers/case-studies/$slug",
    beforeLoad: ({ params }) => { throw redirect({ to: "/platform/case-studies/$slug" as any, params: params as any }); } }),
  countryDays: r("/days-per-country", CountryDays),
  platform: r("/platform", Platform),
  docsHome: r("/platform/documentation", DocsHome),
  quickstart: r("/platform/documentation/quickstart", Quickstart),
  reference: r("/platform/documentation/reference", Reference),
  libraries: r("/platform/documentation/libraries", Libraries),
  examples: r("/platform/documentation/examples", Examples),
  webhooksDoc: r("/platform/documentation/webhooks", WebhooksDoc),
  guidelines: r("/platform/guidelines", PlatformGuidelines),
  devDashboard: r("/platform/dashboard", DevDashboard),
  newApp: r("/platform/dashboard/new", NewApp),
  appDetail: r("/platform/dashboard/apps/$id", AppDetail, true),
  appGallery: r("/platform/gallery", AppGallery),
  caseStudy: r("/platform/case-studies/$slug", CaseStudy),
  oauthConsent: r("/oauth/authorize", OAuthConsent, true),
  photoLibrary: r("/photos", PhotoLibrary),
  timeline: r("/timeline", Timeline),
  // a connection's page is their profile now: one page, filtered to what each viewer may see
  person: createRoute({ getParentRoute: () => root, path: "/people/$handle",
    beforeLoad: ({ params }: any) => { throw redirect({ to: "/users/$handle", params: { handle: params.handle } } as any); } }),
  invite: r("/invite/$token", Invite),
  safety: r("/safety", Safety),
  safetyPerson: r("/safety/$handle", SafetyPerson),
  seen: r("/seen/$token", SeenLink),
  habits: r("/habits", Habits),
  story: r("/story", Story),
  wonders: r("/wonders", Wonders, true),
  tastes: r("/tastes", Tastes, true),
  journeys: r("/journeys", Journeys, true),
  tours: r("/tours", Tours),
  tour: r("/tours/$id", TourPage),
  plans: r("/plans", Plans),
  plan: r("/plans/$id", PlanPage),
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
  location: r("/location", LocationMap),
  sharedPlan: r("/t/$token", SharedPlanPage),
  seasons: r("/seasons", Seasons, true),
  heritage: r("/places/heritage", Heritage),
  bestPlaces: r("/places/best", BestPlaces, true),
  movePlaces: r("/places/move", MovePlaces, true),
  streetLookup: r("/places/street", StreetLookup),
  licences: r("/places/licences", Licences),
  licenceTopic: r("/places/licences/$topic", LicenceTopic),
  openPlacesData: r("/open/data/places", OpenPlacesData),
  heritageCategory: r("/places/heritage/$category", HeritageCategory, true),
  parks: r("/places/parks", Parks),
  parkSystem: r("/places/parks/system/$system", ParkSystem),
  parkCountry: r("/places/parks/country/$cc", ParkCountry),
  trails: r("/places/trails", Trails, true),
};

const routeTree = root.addChildren([routes.timeline, routes.circles, routes.circle, routes.checkIn, routes.myPlace, routes.privacyCenter, routes.myJourneys, routes.myJourney, routes.editorial, routes.journey, routes.newsletter, routes.contact, routes.countryDays, routes.developersOld, routes.developersOld2, routes.devDashboardOld, routes.appGalleryOld, routes.caseStudyOld, routes.platform, routes.docsHome, routes.quickstart, routes.libraries, routes.reference, routes.examples, routes.webhooksDoc, routes.guidelines, routes.devDashboard, routes.newApp, routes.appDetail, routes.appGallery, routes.caseStudy, routes.oauthConsent, routes.photoLibrary, routes.person, routes.invite, routes.safety, routes.safetyPerson, routes.seen, routes.overview, routes.you, routes.play, routes.features, routes.useCases, routes.explore, routes.checkins, routes.places, routes.atlas, routes.best, routes.top, routes.lists,
  routes.list, routes.account, routes.privacy, routes.terms, routes.builtWith, routes.open, routes.openPhilosophy, routes.openCommunity, routes.openData, routes.openPlatform, routes.openSource, routes.openGovernance, routes.openContribute, routes.openSolutions, routes.openFederated, routes.openImpact, routes.openVision, routes.openResearch, routes.world, routes.place, routes.placeGuide, routes.legal, routes.dataRef, routes.progress, routes.community, routes.explorer, routes.explorerShort, routes.profileSettings, routes.admin, routes.adminTab, routes.adminOld, routes.adminOldTab, routes.login, routes.signup, routes.reset, routes.trips, routes.journal, routes.friends, routes.habits, routes.story, routes.storyCompare, routes.wonders, routes.tastes, routes.journeys, routes.tours, routes.tour, routes.plans, routes.plan, routes.continent, routes.bestLists, routes.streets, routes.compare, routes.weekend,
  routes.games, routes.guess, routes.room, routes.challenge, routes.higherLower,
  routes.passport, routes.year, routes.timeMachine, routes.day, routes.bingo, routes.labs, routes.location,
  routes.sharedPlan, routes.seasons,
  routes.heritage, routes.heritageCategory, routes.bestPlaces, routes.movePlaces, routes.streetLookup, routes.licences, routes.licenceTopic, routes.openPlacesData, routes.parks, routes.parkSystem, routes.parkCountry, routes.trails]);
/** Any page that fails to load or render: a stale build after a deploy, no network, or a plain failure. */
function ErrorView(props: { error: Error; reset: () => void }) {
  const e = props.error as Error & { requestId?: string | null };
  const kind = kindOf(e);
  return <ErrorScene kind={kind} detail={kind === "server" ? errText(e, { ref: false }) : undefined} reference={e.requestId}
    link={routerLink} onRetry={() => { props.reset(); location.reload(); }} />;
}
/** An address no route matches: off the map, with a guess at what was meant and places to go instead. */
function NotFound() {
  const loc = useLocation();
  setOffMap(true);
  onCleanup(() => setOffMap(false));
  return <ErrorScene kind="not-found" suggestion={closest(loc().pathname, Object.keys(router.routesByPath))} link={routerLink} />;
}
const routerLink = (p: { href: string; class: string; children: JSX.Element }) => <Link to={p.href} class={p.class}>{p.children}</Link>;
function Pending() {
  return (
    <div class="space-y-6">
      <div class="h-56 animate-pulse rounded-[28px] vibrant opacity-30" />
      <div class="grid grid-cols-2 gap-4 sm:grid-cols-3 2xl:grid-cols-6">{Array.from({ length: 6 }).map(() => <div class="h-28 animate-pulse rounded-xl bg-muted" />)}</div>
      <div class="h-64 animate-pulse rounded-xl bg-muted" />
    </div>
  );
}
export const router = createRouter({ routeTree, defaultPreload: "intent", defaultViewTransition: true, defaultErrorComponent: ErrorView as any, defaultNotFoundComponent: NotFound,
  defaultPendingComponent: Pending, defaultPendingMs: 150 });
declare module "@tanstack/solid-router" { interface Register { router: typeof router } }
