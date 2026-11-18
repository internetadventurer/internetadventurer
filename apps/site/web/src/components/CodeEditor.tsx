/**
 * A code editor for Admin › Content (CodeMirror 6): line numbers, undo, search-free and small, with Markdown or JSON
 * highlighting. Part of the Content panel's chunk, so it loads only when an administrator opens Admin › Content.
 */
import { createEffect, onSettled } from "solid-js";
import { EditorState } from "@codemirror/state";
import { EditorView, keymap, lineNumbers, highlightActiveLine, drawSelection } from "@codemirror/view";
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { bracketMatching, defaultHighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { markdownLanguage } from "@codemirror/lang-markdown";
import { json } from "@codemirror/lang-json";

// Markdown highlighting only (markdown() would also bring HTML, CSS and JavaScript for embedded code)
const md = markdownLanguage;

const theme = EditorView.theme({
  "&": { fontSize: "13px", backgroundColor: "var(--card)", color: "var(--foreground)", borderRadius: "1rem", border: "1px solid var(--border)" },
  "&.cm-focused": { outline: "2px solid color-mix(in oklab, var(--primary) 45%, transparent)" },
  ".cm-scroller": { fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", lineHeight: "1.55", maxHeight: "32rem", minHeight: "16rem" },
  ".cm-gutters": { backgroundColor: "transparent", color: "var(--muted-foreground)", border: "none" },
  ".cm-activeLine": { backgroundColor: "color-mix(in oklab, var(--muted) 70%, transparent)" },
  ".cm-content": { caretColor: "var(--foreground)" },
});

export function CodeEditor(props: { value: string; lang: "json" | "markdown" | "text"; label: string; onChange: (v: string) => void; testid?: string }) {
  let host!: HTMLDivElement;
  let view: EditorView | undefined;
  onSettled(() => {
    view = new EditorView({ parent: host, state: EditorState.create({ doc: props.value, extensions: [
      lineNumbers(), history(), drawSelection(), highlightActiveLine(), bracketMatching(), EditorView.lineWrapping,
      syntaxHighlighting(defaultHighlightStyle, { fallback: true }), keymap.of([...defaultKeymap, ...historyKeymap, indentWithTab]),
      ...(props.lang === "json" ? [json()] : props.lang === "markdown" ? [md] : []), theme,
      EditorView.contentAttributes.of({ "aria-label": props.label }),
      EditorView.updateListener.of((u) => { if (u.docChanged) props.onChange(u.state.doc.toString()); }),
    ] }) });
    return () => view?.destroy();
  });
  // a new value from outside (a version loaded, a reset): replace the text, keeping undo history
  createEffect(() => props.value, (v) => {
    if (view && v !== view.state.doc.toString()) view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: v } });
  });
  return <div ref={host} data-testid={props.testid} />;
}
