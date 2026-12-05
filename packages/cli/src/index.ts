/**
 * @purpose ia: one command line for Internet Adventurer: the admin API, the data jobs and loaders, the Wikidata queue,
 *          the data repository, and the checks that gate a deploy.
 * @why The same commands work from a laptop, in Vercel Sandbox and in the docs; the site reuses `run` for --direct.
 */
import { defineCommand, runMain } from "citty";
import * as admin from "./commands/admin.js";
import * as p from "./commands/pipelines.js";

export { useDirect, useTransport, type Call } from "./context.js";

export const cli = defineCommand({
  meta: { name: "ia", description: "Internet Adventurer: operations, data and checks. Every admin command takes --json, --url and --direct." },
  subCommands: {
    login: p.login, logout: p.logout, status: admin.status, costs: admin.costs, data: admin.data, offline: admin.offline,
    members: admin.members, approve: admin.approve, deny: admin.deny, sync: admin.sync, backup: admin.backup, storage: admin.storage,
    cleanup: admin.cleanup, tokens: admin.tokens, content: admin.content, api: admin.raw,
    jobs: p.jobs, world: p.world, wikidata: p.wikidata, datarepo: p.datarepo, ops: p.ops, check: p.check, deploy: p.deploy,
  },
});

/** The shared flags may come anywhere (`ia --direct status`, as before citty): move them after the command. */
export function hoist(args: string[]) {
  const rest: string[] = [], flags: string[] = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--json" || args[i] === "--direct") flags.push(args[i]);
    else if (args[i] === "--url" && i + 1 < args.length) flags.push(args[i], args[++i]);
    else if (args[i].startsWith("--url=")) flags.push(args[i]);
    else rest.push(args[i]);
  }
  return [...rest, ...flags];
}

/** Run the command line; a failure prints its reason and exits 1. */
export const run = (rawArgs = process.argv.slice(2)) => runMain(cli, { rawArgs: hoist(rawArgs) });
