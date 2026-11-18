/** The logo Admin › Content may have replaced: its address from the public config (Layout sets it), or null for the built-in mark. */
import { createSignal } from "solid-js";

const [logo, setLogo] = createSignal<string | null>(null);
export { logo, setLogo };
