# Design 00: the design-file guide

## Status

ready

## Goal

This file is the guide designs are measured against: every `design/NN-*.md` follows the
shape described here (the project skeleton), anchored in `goals/00-goal-file-guide.md`.

## Problem statement

Decisions need a fixed home with a fixed shape, or they scatter across chat, memory and
code comments and die there.

## Scope — what we touch

This guide and the design files (`design/NN-*.md`). Non-goals: goal files (`goals/`),
worklogs (`worklog/`), and package module documents (`docs/modules/`), which are governed
by their own contracts.

## Rationale

A design is a forward decision record: the problem, the bounded scope, the chosen shape and
the verification plan, fixed before implementation. It carries the three heads — problem
statement, scope, rationale — a falsifiable `## Verification` section, and a `## Status`
section whose first line is one word of the lifecycle vocabulary (`draft`, `ready`,
`pending-retro`, `landed`; historical `reviewed` remains accepted). Its Scope names the
module documents it changes; the decision updates `docs/modules` before the code that
implements it lands, and each `## Verification` item translates directly into key tests to
assist implementation.

## Verification

- `doc-verify check --all` passes on every design file, enforcing the heads, status
  vocabulary, bounded scope/module-docs declarations, and claim-level falsification; a
  design whose verification section names no concrete witness fails.
- The rule-quality harness (`tools/rule_quality`) proves each constraint fails on a seeded
  bad design, so the check above is not decoration.
