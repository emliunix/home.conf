---
name: flow-grill-review
description: >-
  Deprecated as a mandatory flow gate. Mandatory review/grill/defend/rematch
  steps have been retired: design-document rules live in doc-verify and
  behavioral checks live in the design's Verification section, directly
  translated into key tests during flow:impl (see flow-common). Only use if
  the user explicitly asks for an optional ad-hoc design critique.
---

# Flow: Grill Review (Retired as a Mandatory Gate)

**Status: retired from the standard flow lifecycle.** Do **not** run grill/defend/rematch rounds, spawn an independent reviewer seat, emit `PASS` / `NEEDS-FIX` / `NOT-REVIEWABLE` review turns, write a `## Review` ledger, or set `Status: reviewed` as a prerequisite to implementation.

## Where every former review requirement moved

Every mandatory protection previously enforced by this skill now lives in one of two automated or hands-on places (owned by `flow-common`):

1. **Design-document rules → `doc-verify` (`--profile promotion`):**
   - Three heads (`## Problem statement`, `## Scope — what we touch`, `## Rationale`), explicit non-goals, affected `docs/modules/<pkg>/` declarations (`project-skeleton` § Module docs), problem/rationale resolution, altitude, status vocabulary (`draft` → `ready` → `pending-retro` → `landed`; historical `reviewed` accepted), and presence of falsifiable `## Verification` claims are enforced automatically by `doc-verify/modules/design.yaml` (and `skills/project-skeleton/init/doc-verify/modules/design.yaml`).
   - Passing `doc-verify check --paths <design> --profile promotion` promotes `Status: draft` → `Status: ready` (`flow-common`).
2. **Behavioral & domain checks → Design `## Verification` → Key tests (`flow:impl`):**
   - Minimum real-data e2e happy path, P0 project-contract negative checks, refusal observability, failure/atomicity, seam honesty, thin test boundaries (no production `Mock*`), schema operations, forward-write + drift checks, UI operation flows/states (`ux-ui-code`), default-consistency across all creation surfaces, union-of-spans metric recomputation, code-verified premises, and `INPUT → SUBJECT → OUTPUT` experiments are written directly into the design's **`## Verification`** section.
   - During `flow:impl` (`flow-common` Implementation gate), **`## Verification` is directly translated into runnable key tests first** to assist and drive implementation, with red-first or seeded-defect witnesses (`seeded-defect-gate`, `verification`).
3. **Post-execution check & follow-ups → `flow-retro`:**
   - First-principles derivation against the Problem statement, P0 contract check, accretion removal, module-docs as-built check, and `draft-followup` files live in `flow-retro` and `flow-common`.

## If the user explicitly asks for an optional ad-hoc critique

Only when the user explicitly requests an informal critique of a draft (never as a required gate):

- Read the design against `goal-file` (if present), the project P0 contract, and `flow-common` § What belongs in `## Verification`.
- Return **concrete edits to the design** — specifically missing `doc-verify` constraints or missing falsifiable checks in `## Verification` (ready to translate into key tests).
- Do not open a review ledger, run a defend/rematch ceremony, or block `flow:impl` on a review verdict.
