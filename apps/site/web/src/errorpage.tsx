/**
 * The static 404.html and 500.html: the same error scene as the app (components/ErrorScene.tsx), without the router or
 * the API. The page's own HTML is readable without JavaScript; this replaces it with the full scene.
 */
import { render } from "@solidjs/web";
import { ErrorScene } from "./components/ErrorScene";
import { closest, type ErrorKind, usableRef } from "./lib/lost";
import { PAGES } from "./lib/seo";
import "./index.css";

const b = document.body.dataset;
const kind = (b.kind === "not-found" ? "not-found" : "server") as ErrorKind;
const root = document.getElementById("root")!;
root.removeAttribute("style");
root.textContent = "";
const code = usableRef(b.code);
render(() => (
  <ErrorScene kind={kind} reference={b.ref} detail={code ? `Error ${code}` : undefined}
    suggestion={kind === "not-found" ? closest(location.pathname, Object.keys(PAGES)) : null} />
), root);
