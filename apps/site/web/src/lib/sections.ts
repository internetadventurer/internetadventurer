/** Which part of the app a page belongs to: it picks the page's colours and the label on its header. */
export type Section = "you" | "places" | "together" | "info";
const PLACES = ["/explore", "/best", "/atlas", "/wonders", "/tastes", "/journeys", "/lists", "/checkins"];
const TOGETHER = ["/community", "/u/", "/story/compare", "/friends", "/j/"];
const INFO = ["/privacy-policy", "/terms-of-use", "/built-with", "/account", "/admin", "/authentication"];
export function sectionOf(path: string): Section {
  const on = (xs: string[]) => xs.some((p) => path.startsWith(p));
  return on(INFO) ? "info" : on(TOGETHER) ? "together" : on(PLACES) ? "places" : "you";
}
export const SECTION_LABEL: Record<Section, string> = { you: "You", places: "Places", together: "Together", info: "About" };
