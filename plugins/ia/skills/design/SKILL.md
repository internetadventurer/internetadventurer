---
name: design
description: Designs and reviews UI against tokens, WCAG 2.2 contrast and focus, states, charts and motion; writes handoff specs. Use before building new UI or changing how it looks.
---
# Design

Consistency comes from tokens and components, not taste. Accessibility is a requirement, not a polish step. A new visual
direction is the maintainer's decision: propose options and stop.

## Process
1. **Read the system first:** the design system doc, the tokens and the component library. Reuse before inventing.
2. **For new UI, write a handoff spec:** layout at each width, the tokens and components used, every state (loading,
   empty, error, success, disabled), the copy, keyboard and focus order.
3. **Review a change** with the checklist below; rank findings P1 (fails WCAG or a written rule), P2, P3.
4. **Change a token** in the token file first, then everything that uses it; check both themes.

## The rules that matter most
- **Tokens only:** no hex, rgb or pixel font size in components; charts and maps read colours from CSS variables.
- **Contrast:** text 4.5:1 (large text 3:1); field edges, focus rings, icons and chart marks 3:1 against their own
  background; in light and dark, which are chosen values, not inversions.
- **Type and space:** nothing under 12px for reading; one type scale; spacing from the rhythm tokens.
- **Charts:** at most six categories (the rest grouped as "other", never a recycled hue); series named, never colour
  alone; a table alternative. Validate a categorical palette with a contrast and colour-blindness checker.
- **Motion:** purposeful, short, off under `prefers-reduced-motion`.
- **Copy:** plain words, short sentences, verbs on buttons, errors that say what happened and what to do (see `content`).

Full checklist and the review list: [references/checklist.md](references/checklist.md).

## Red flags
- A component that sets its own colours or sizes; a new near-duplicate component.
- A state missing (no empty or error state); colour as the only cue.
- Decorative motion that can't be turned off.

## Verification
Contrast computed, not eyeballed; the axe browser check passes in both themes; the spec or review lists file:line for
each finding.

## In Internet Adventurer
Tokens in `apps/site/web/src/index.css` (`--control-edge`, `--warn`, the series palette in `web/src/lib/utils.ts`);
rules in `docs/design-system.md`; components in `web/src/components/ui/`; public copy rules in `AGENTS.md`.

## Learnings
- 2026-12-04: field edges at 40% of the muted colour were 1.9:1; a dedicated `--control-edge` token fixed every field.
- 2026-12-04: the old chart palette cycled ten hues, several under 2:1; five validated hues then grey replaced it.
