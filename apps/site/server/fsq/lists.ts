/** Foursquare's built-in lists for the member's own saved places and likes. */
export const SAVED_LIST = "self/todos";
export const LIKED_LIST = "self/venuelikes";
/** SQL `in` list of both, for raw SQL text: `list_id in ${SAVED_OR_LIKED}`. */
export const SAVED_OR_LIKED = `('${SAVED_LIST}', '${LIKED_LIST}')`;
