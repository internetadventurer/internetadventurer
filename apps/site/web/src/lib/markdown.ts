/**
 * Markdown to HTML for the site's pages and Admin › Content's previews, always sanitised (DOMPurify) before it reaches
 * the page: an administrator's Markdown can hold raw HTML, and none of it is trusted. Headings get ids, so a page's
 * #anchors keep working. Loaded on demand (only a page with an override, or the editor, pulls it in).
 */
import { Marked, type Tokens } from "marked";
import DOMPurify from "dompurify";

const slug = (s: string) => s.toLowerCase().replace(/<[^>]+>/g, "").replace(/&[a-z]+;/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);
const md = new Marked({ gfm: true, async: false });
md.use({ renderer: {
  heading(this: any, t: Tokens.Heading) { const inner = this.parser.parseInline(t.tokens); return `<h${t.depth} id="${slug(t.text)}">${inner}</h${t.depth}>\n`; },
} });

// links to other sites open in a new tab without access to this one
DOMPurify.addHook("afterSanitizeAttributes", (node) => {
  if (node.tagName === "A" && /^https?:\/\//i.test(node.getAttribute("href") ?? "")) { node.setAttribute("target", "_blank"); node.setAttribute("rel", "noopener noreferrer"); }
});

/**
 * Sanitised HTML for Markdown: no scripts, handlers, styles, frames, forms or javascript: links. Where the browser has
 * Trusted Types it is a TrustedHTML (typed as a string, for innerHTML), so the stricter policy has nothing to report.
 */
export function render(source: string): string {
  return DOMPurify.sanitize(md.parse(source) as string, { USE_PROFILES: { html: true }, FORBID_TAGS: ["style", "form", "input", "button", "iframe"],
    FORBID_ATTR: ["style"], RETURN_TRUSTED_TYPE: true }) as unknown as string;
}

/** Sanitise HTML that came from the server (an email preview) before it's shown. */
export const sanitize = (html: string): string =>
  DOMPurify.sanitize(html, { USE_PROFILES: { html: true }, FORBID_TAGS: ["form", "input", "button", "iframe"], RETURN_TRUSTED_TYPE: true }) as unknown as string;
