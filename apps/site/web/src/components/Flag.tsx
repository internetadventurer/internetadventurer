/** A country flag (SVG, from flag-icons) for an ISO 3166-1 alpha-2 code. Renders nothing for unknown codes. */
import { Show } from "solid-js";

// each flag is its own small SVG file (from flag-icons), fetched only when one is on screen
const FLAGS = import.meta.glob("/node_modules/flag-icons/flags/4x3/*.svg", { query: "?url", import: "default", eager: true }) as Record<string, string>;
const urlOf = (cc: string) => FLAGS[`/node_modules/flag-icons/flags/4x3/${cc.toLowerCase()}.svg`];

const VALID = /^[A-Z]{2}$/;
let byName: Map<string, string> | undefined;
const key = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/^the /, "").replace(/[^a-z]/g, "");
/** Country name → ISO code, from the browser's own region names (plus a few common spellings). */
function ccOf(name?: string | null): string | null {
  if (!name) return null;
  if (!byName) {
    byName = new Map();
    try {
      const dn = new Intl.DisplayNames(["en"], { type: "region" });
      for (let a = 65; a <= 90; a++) for (let b = 65; b <= 90; b++) {
        const c = String.fromCharCode(a, b), n = dn.of(c);
        if (n && n !== c) byName.set(key(n), c);
      }
    } catch { /* no Intl region names */ }
    for (const [n, c] of [["USA", "US"], ["United States of America", "US"], ["UK", "GB"], ["England", "GB"], ["Scotland", "GB"], ["Wales", "GB"],
      ["Czech Republic", "CZ"], ["Republic of Korea", "KR"], ["Korea", "KR"], ["Russian Federation", "RU"], ["Viet Nam", "VN"], ["Holland", "NL"],
      ["Türkiye", "TR"], ["Turkey", "TR"], ["Ivory Coast", "CI"], ["Burma", "MM"], ["Macau", "MO"], ["UAE", "AE"]] as const) byName.set(key(n), c);
  }
  return byName.get(key(name)) ?? null;
}

export function Flag(props: { cc?: string | null; country?: string | null; class?: string; title?: string }) {
  const cc = () => (props.cc || ccOf(props.country) || "").toUpperCase();
  return (
    <Show when={VALID.test(cc()) && urlOf(cc())}>
      <img src={urlOf(cc())} alt={props.title ?? cc()} title={props.title ?? cc()} loading="lazy" decoding="async"
        class={`inline-block h-[1em] w-[1.333em] shrink-0 rounded-[3px] object-cover align-[-0.125em] shadow-[0_0_0_1px_rgba(0,0,0,0.08)] ${props.class ?? ""}`} />
    </Show>
  );
}

