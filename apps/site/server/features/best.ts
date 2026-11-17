import { BEST_MIN_RATING, BEST_MIN_SCORE, BEST_MIN_SIGNALS } from "../env.js";

/** A "best" place: public, open, located, and either well rated or a strong favorites score. */
export const BEST_SQL = `v.is_private = 0 and coalesce(v.closed, 0) = 0 and v.cc is not null
  and ((coalesce(current_setting('ia.ratings', true), 'on') = 'on' and v.rating >= ${BEST_MIN_RATING} and v.rating_signals >= ${BEST_MIN_SIGNALS}) or coalesce(v.score, 0) >= ${BEST_MIN_SCORE})`;
