/**
 * Rendered HTML to Markdown, for "Start from the built-in page" in Admin › Content: the built-in page is drawn off
 * screen and its text becomes the first draft of an override. Headings, paragraphs, emphasis, links, lists, quotes,
 * code and simple tables come across; navigation, buttons, pictures and charts are left out (they can't be Markdown).
 */
const SKIP = new Set(["NAV", "BUTTON", "SVG", "IMG", "SCRIPT", "STYLE", "CANVAS", "INPUT", "SELECT", "TEXTAREA", "FORM", "IFRAME", "VIDEO", "AUDIO", "NOSCRIPT"]);
const BLOCK = new Set(["P", "DIV", "SECTION", "ARTICLE", "HEADER", "FOOTER", "MAIN", "ASIDE", "UL", "OL", "LI", "BLOCKQUOTE", "PRE", "TABLE", "H1", "H2", "H3", "H4", "H5", "H6", "HR", "DL", "DT", "DD", "FIGURE"]);

const escapeText = (s: string) => s.replace(/([\\`*_[\]])/g, "\\$1");

const inlineChildren = (el: Element) => [...el.childNodes].map(inline).join("");

function inline(n: Node): string {
  if (n.nodeType === Node.TEXT_NODE) return escapeText((n.textContent ?? "").replace(/\s+/g, " "));
  if (n.nodeType !== Node.ELEMENT_NODE) return "";
  const el = n as HTMLElement;
  if (SKIP.has(el.tagName) || el.getAttribute("aria-hidden") === "true") return "";
  const inner = () => inlineChildren(el);
  const wrap = (mark: string) => { const t = inner(); const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(t)!; return m[2] ? `${m[1]}${mark}${m[2]}${mark}${m[3]}` : t; };
  switch (el.tagName) {
    case "STRONG": case "B": return wrap("**");
    case "EM": case "I": return wrap("*");
    case "CODE": return `\`${el.textContent ?? ""}\``;
    case "BR": return "  \n";
    case "A": {
      const href = el.getAttribute("href") ?? "", text = inner().trim();
      return href && text ? `[${text}](${href})` : text;
    }
    default: return BLOCK.has(el.tagName) ? block(el).trim() : inner();
  }
}

function list(el: HTMLElement, depth: number): string {
  const ordered = el.tagName === "OL";
  return [...el.children].filter((c) => c.tagName === "LI").map((li, i) => {
    const marker = ordered ? `${i + 1}. ` : "- ", pad = "  ".repeat(depth);
    const parts: string[] = [], nested: string[] = [];
    for (const c of li.childNodes) {
      if (c instanceof HTMLElement && (c.tagName === "UL" || c.tagName === "OL")) nested.push(list(c, depth + 1));
      else parts.push(c instanceof HTMLElement && BLOCK.has(c.tagName) ? block(c).trim() : inline(c));
    }
    return `${pad}${marker}${parts.join(" ").replace(/\s+/g, " ").trim()}${nested.length ? `\n${nested.join("\n")}` : ""}`;
  }).join("\n");
}

function table(el: HTMLElement): string {
  const rows = [...el.querySelectorAll("tr")].map((tr) => [...tr.children].map((c) => inline(c).replace(/\|/g, "\\|").trim()));
  if (!rows.length) return "";
  const width = Math.max(...rows.map((r) => r.length));
  const line = (r: string[]) => `| ${Array.from({ length: width }, (_, i) => r[i] ?? "").join(" | ")} |`;
  return [line(rows[0]), `| ${Array.from({ length: width }, () => "---").join(" | ")} |`, ...rows.slice(1).map(line)].join("\n");
}

function block(el: HTMLElement): string {
  if (SKIP.has(el.tagName) || el.getAttribute("aria-hidden") === "true") return "";
  const h = /^H([1-6])$/.exec(el.tagName);
  if (h) return `\n\n${"#".repeat(Number(h[1]))} ${inlineChildren(el).replace(/\s+/g, " ").trim()}\n\n`;
  switch (el.tagName) {
    case "UL": case "OL": return `\n\n${list(el, 0)}\n\n`;
    case "BLOCKQUOTE": return `\n\n${children(el).trim().split("\n").map((l) => `> ${l}`).join("\n")}\n\n`;
    case "PRE": return `\n\n\`\`\`\n${el.textContent ?? ""}\n\`\`\`\n\n`;
    case "HR": return "\n\n---\n\n";
    case "TABLE": return `\n\n${table(el)}\n\n`;
    case "P": return `\n\n${inlineChildren(el).replace(/[ \t]+/g, " ").trim()}\n\n`;
  }
  return children(el);
}

/** A container's children: blocks keep their spacing, runs of inline content become paragraphs. */
function children(el: HTMLElement): string {
  let out = "", run = "";
  const flush = () => { if (run.trim()) out += `\n\n${run.replace(/[ \t]+/g, " ").trim()}\n\n`; run = ""; };
  for (const c of el.childNodes) {
    if (c instanceof HTMLElement && BLOCK.has(c.tagName)) { flush(); out += block(c); }
    else run += inline(c);
  }
  flush();
  return out;
}

/** Markdown for an element's content. */
export function toMarkdown(el: HTMLElement): string {
  return `${children(el).replace(/\n{3,}/g, "\n\n").trim()}\n`;
}
