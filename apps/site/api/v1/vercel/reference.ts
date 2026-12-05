/**
 * @purpose Vercel Function for the long reference refresh: the world's designated places (UNESCO, parks, trails) and the rest.
 * @why Its Wikidata queries need a minute or more each; the main function's 30-minute scheduler gives the reference 20 s.
 * vercel.json gives this file 300 s and an hourly cron at /api/v1/vercel/reference.
 */
import { createApp } from "../../../server/app.js";

export default createApp();
