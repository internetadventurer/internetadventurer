/** Which part of the app a page belongs to: it picks the page's colours and the label on its header. */
export type Section = "you" | "places" | "play" | "together" | "info";
const PLACES = ["/explore", "/best", "/atlas", "/wonders", "/tastes", "/journeys", "/lists", "/checkins"];
const PLAY = ["/games", "/bingo", "/labs"];
const TOGETHER = ["/community", "/users/", "/u/", "/story/compare", "/friends", "/j/"];
const INFO = ["/privacy-policy", "/terms-of-use", "/built-with", "/open", "/legal", "/data", "/account", "/administration", "/authentication"];
export function sectionOf(path: string): Section {
  const on = (xs: string[]) => xs.some((p) => path.startsWith(p));
  return on(INFO) ? "info" : on(TOGETHER) ? "together" : on(PLAY) ? "play" : on(PLACES) ? "places" : "you";
}
export const SECTION_LABEL: Record<Section, string> = { you: "You", places: "Places", play: "Play", together: "Together", info: "About" };
