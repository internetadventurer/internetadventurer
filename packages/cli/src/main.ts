#!/usr/bin/env -S npx --no-install tsx
/**
 * @purpose The `ia` executable.
 * @why A thin entry so the package can also be imported (the site adds --direct, tests swap the transport).
 */
import { run } from "./index.js";

await run();
