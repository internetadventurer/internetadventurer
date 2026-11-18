/**
 * Markdown to HTML for email, safe by construction: raw HTML in the source is shown as text (never passed through),
 * links keep only http(s) and mailto addresses, and images are dropped (plain messages, no tracking pixels). The site
 * renders page Markdown in the browser with the same library and sanitises the result there (web/src/lib/markdown.ts).
 */
import { Marked, type Tokens } from "marked";

export const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
/** A link we're willing to put in an email or page: absolute http(s), mailto, or a path on this site. */
export const safeHref = (href: string) => /^(https?:\/\/|mailto:|\/(?!\/)|#)/i.test(href.trim());

const md = new Marked({ gfm: true, breaks: true, async: false });
md.use({
  renderer: {
    html: ({ text }: Tokens.HTML | Tokens.Tag) => escapeHtml(text),
    image: ({ text }: Tokens.Image) => escapeHtml(text ?? ""),
    link(this: any, token: Tokens.Link) {
      const inner = this.parser.parseInline(token.tokens);
      if (!safeHref(token.href) && !/^iavar\d+x$/.test(token.href)) return inner;   // iavarNx: a placeholder, filled in by the mailer
      return `<a href="${escapeHtml(token.href)}"${token.title ? ` title="${escapeHtml(token.title)}"` : ""}>${inner}</a>`;
    },
  },
});

/** Markdown (trusted template text, never member input) to HTML with no raw HTML, unsafe links or images. */
export const toHtml = (source: string) => md.parse(source) as string;
