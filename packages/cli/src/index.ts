/**
 * @purpose ia: one command line for Internet Adventurer: the admin API, the data jobs and loaders, the Wikidata queue,
 *          the data repository, and the checks that gate a deploy.
 * @why The same commands work from a laptop, in Vercel Sandbox and in the docs; the site reuses `run` for --direct.
 */
import { defineCommand, runMain } from "citty";
import * as admin from "./commands/admin.js";
import * as p from "./commands/pipelines.js";

export { useDirect, useTransport, type Call } from "./context.js";

/** Common commands, for `ia help` (every command also has --help). */
const EXAMPLES = `ia: Internet Adventurer's command line. Every command has --help; admin commands take --json, --url and --direct.

  ia login                         save an ops token (Admin › Operations › Ops tokens)
  ia status                        health, cost mode, spend, offline mode, data that needs attention
  ia costs mode low                spend and forecast; switch the cost mode
  ia data refresh tiles            data freshness; refresh one item (ia data refresh wikidata unesco)
  ia members pending               sign-ups waiting; ia approve <uid> [reason]
  ia backup start                  backups: start, pause <until>, resume, purge-old --yes, delete-all --yes
  ia storage check backup          the buckets; check the backup bucket's keys
  ia jobs run fsq_os               data jobs in Vercel Sandbox; ia jobs shows each one's last run and spend
  ia world status                  the world loader; ia world refresh; ia world former
  ia wikidata queue                edits we propose to Wikidata; ia wikidata approve <ids>; ia wikidata run
  ia datarepo check                the open data repository's ia-data
  ia ops job places --minutes 30   a data job on this machine
  ia check                         every check that gates a deploy; ia deploy runs it, then pushes main
  ia --direct status               when the site is down: the same routes in-process (from apps/site)`;

export const cli = defineCommand({
  meta: { name: "ia", description: "Internet Adventurer: operations, data and checks. Every admin command takes --json, --url and --direct." },
  subCommands: {
    help: defineCommand({ meta: { name: "help", description: "common commands, with examples" }, run: () => { console.log(EXAMPLES); } }),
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
