import type { Member } from "../auth.js";

/** Hono context variables: the signed-in account (when there is one). */
export type Env = { Variables: { user: Member; maybeUser: Member | null; ip: string; offline: boolean; requestId: string } };
