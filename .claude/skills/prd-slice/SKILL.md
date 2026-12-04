---
name: prd-slice
description: Build the next slice of a backlog PRD end to end - pick it, state success criteria, plan, build, test, review, update the PRD status. Use when working through the backlog in docs/prd/.
---
# Build a PRD slice

One slice = the smallest piece of a PRD that a member can use on its own, shipped in one commit.

1. **Pick.** Read `docs/prd/README.md` (the status table) and the PRD. Choose the next unbuilt slice in the PRD's own
   order. Check the data it needs exists and is storable (official sources only; never pay for data; a `link` source is
   link-only).
2. **Success criteria first.** Write 3-6 checks the slice must pass before writing code: the page or API answer, the
   empty and error states, privacy (no address stored for street lookups), and the test that proves each.
3. **Plan small.** Use the built-in `Explore` subagent to find the code to follow (an existing topic of the same kind is the
   pattern). List the files to touch. Prefer extending what exists over a new abstraction.
4. **Build** with the tests alongside: a server test for the feature, an e2e step if a member sees it. Copy follows the
   writing rules: plain words, short sentences, no internal terms.
5. **Verify** with the `ia:test-writer` subagent (`pnpm turbo run typecheck test` while iterating, `mise run check` at the
   end), then write the diff to a file (`git diff <range> > /tmp/slice.diff`) and give its path and the PRD to the
   `ia:code-reviewer` subagent; add `ia:security-auditor` for auth, tokens, member data or outbound requests, and
   `ia:business-reviewer` for costs, terms, licences or public copy. Fix every BLOCKING item.
6. **Learn:** if a reviewer reports a skill gap, or a check caught something a skill should have said, update that skill
   in this change (`ia:skill-upkeep`).
7. **Update the PRD**: mark what is built in the PRD and in the `docs/prd/README.md` table, in the same commit.
8. Ship with the `ship` skill.
