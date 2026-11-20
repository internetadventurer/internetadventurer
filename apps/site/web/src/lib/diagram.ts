/**
 * Mermaid diagrams in Markdown (the docs read in Admin › Docs, and any page whose Markdown has one): the ```mermaid
 * source becomes the drawing, in the docs' own palette (each diagram carries it in its %%{init} line), scrolling
 * sideways when it's wider than the column. Mermaid is loaded only when a page has a diagram. If one can't be drawn,
 * its source stays, so nothing is lost.
 */
import DOMPurify from "dompurify";

let ready: Promise<typeof import("mermaid").default> | null = null;
let n = 0;
const load = () => (ready ??= import("mermaid").then(({ default: m }) => {
  m.initialize({ startOnLoad: false, securityLevel: "strict", theme: "base", fontFamily: "Inter, system-ui, sans-serif", flowchart: { useMaxWidth: true } });
  return m;
}));

export async function drawDiagram(pre: HTMLPreElement, source: string) {
  try {
    const { svg } = await (await load()).render(`ia-diagram-${++n}`, source);
    const fig = document.createElement("figure");
    fig.className = "md-diagram";
    fig.setAttribute("role", "img");
    fig.setAttribute("aria-label", "Diagram");
    fig.innerHTML = DOMPurify.sanitize(svg, { USE_PROFILES: { svg: true, svgFilters: true, html: true }, ADD_TAGS: ["style", "foreignObject"], HTML_INTEGRATION_POINTS: { foreignobject: true } }) as unknown as string;
    const src = document.createElement("details");
    src.className = "md-diagram-source";
    src.innerHTML = "<summary>Diagram source</summary>";
    src.append(pre.cloneNode(true));
    fig.append(src);
    pre.replaceWith(fig);
  } catch { /* keep the source */ }
}
