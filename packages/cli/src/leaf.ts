/**
 * @purpose A small helper to define an ia command that talks to the admin API.
 * @why Every command takes the shared flags and gets a transport; this keeps each definition to its own request.
 */
import { defineCommand, type ArgsDef } from "citty";
import { shared, transport, type Call } from "./context.js";

export function api(name: string, description: string, args: ArgsDef, run: (a: any, call: Call) => Promise<unknown>) {
  return defineCommand({ meta: { name, description }, args: { ...shared, ...args }, run: async ({ args: a }) => { await run(a, await transport(a)); } });
}
export const pos = (description: string, required = false) => ({ type: "positional" as const, description, required });
