/** Vercel Function: the main API plus the location history routes, which carry DuckDB (kept out of api/index.ts so its
 * cold starts stay fast). vercel.json sends /api/v1/points/(history|heat|days|cells|places|export.*|compact) here. */
import { createApp } from "../../server/app.js";
import { pointHistoryRoutes } from "../../server/routes/points-history.js";

export default createApp((app) => app.route("/", pointHistoryRoutes()));
