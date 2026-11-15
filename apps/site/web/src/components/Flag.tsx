/** A country flag (SVG, from flag-icons) for an ISO 3166-1 alpha-2 code. Renders nothing for unknown codes. */
import "flag-icons/css/flag-icons.min.css";
import { Show } from "solid-js";

const VALID = /^[A-Z]{2}$/;
let byName: Map<string, string> | undefined;
const key = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/^the /, "").replace(/[^a-z]/g, "");
/** Country name → ISO code, from the browser's own region names (plus a few common spellings). */
export function ccOf(name?: string | null): string | null {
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

export function Flag(props: { cc?: string | null; country?: string | null; class?: string; title?: string; square?: boolean }) {
  const cc = () => (props.cc || ccOf(props.country) || "").toUpperCase();
  return (
    <Show when={VALID.test(cc()) && cc() !== "XX"}>
      <span role="img" aria-label={props.title ?? cc()} title={props.title ?? cc()}
        class={`fi fi-${cc().toLowerCase()} ${props.square ? "fis" : ""} shrink-0 overflow-hidden rounded-[3px] shadow-[0_0_0_1px_rgba(0,0,0,0.08)] ${props.class ?? ""}`} />
    </Show>
  );
}

/** A label with its flag in front. */
export function WithFlag(props: { cc?: string | null; country?: string | null; children: any; class?: string }) {
  return <span class={`inline-flex items-center gap-1.5 ${props.class ?? ""}`}><Flag cc={props.cc} country={props.country} />{props.children}</span>;
}
