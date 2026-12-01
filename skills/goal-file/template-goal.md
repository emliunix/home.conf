# <goal> — OPEN|BLOCKED|CLOSED-GREEN (<date>)

> **How to work with this file: check the `goal-file` skill first.** This is a
> goal file — the administrative source for a sprint, not a design doc, worklog,
> or process manual. Before reading further or editing any section, load the
> skill: `goal-file/SKILL.md` for what a goal file is and the anchor-then-funnel
> order, `goal-file/goal-authoring.md` for the required section order, DAG rules,
> workflow slots, and the edge-label vocabulary. Keep this pointer in place when
> you copy the template — every agent that resumes this goal needs it.

> **Standing law (compiled from the project's working principles, vendor not
> duplicate).** *Process is recommendation, not ceremony.* Steps may be skipped,
> simplified, merged, fast-pathed, or extended when the change serves the target.
> **Requirements & efficiency toward the goal always win over process.** A skip
> records a one-line reason in the worklog; completing a skill checklist is not
> success. Do not write designs or receipts whose only job is to bless
> work already specified. Rulings live in design files, dated; the goal file
> references them by path — a ruling never lives only here (it dies when the
> goal closes).

## Goal

> The owner's words, verbatim.

Context and analysis explaining what each excerpt means or responds to go beside
the blockquote in normal prose. Group related excerpts under meaningful headings.
Quotes are never rewritten. If the target moves, append a dated owner
restatement below the original and record it with a re-anchor entry, or open a
new goal file.

## User requirements — anchored root

The vendored owner excerpts from the anchor table, in `>` blockquotes, with
context and analysis in adjacent normal prose. **Anchored:** owner-confirmed intent. Change it only by a dated re-anchor entry that says what changed and why. That
prose is annotation and is not an additional owner requirement. One-line
provenance at anchoring (`anchored from: direct | design/NN User inputs |
design/NN Problem statement`). Numbered `R1`… rows partition the anchor for
covering and checkboxes; they do not rewrite it. Checkbox law: the goal is DONE
exactly when every live root box is checked with an evidence line.

- [ ] **R1** — …
- [ ] **R2** — …

- *Analysis* — working read of the anchored root. **Append-and-amend.**
- *Working background* — fact map (paths, seams, designs in force, live-world
  facts). **Kept current.**

## Additions to the root

Later numbered rows (`A11`… or any unused handle after the root). Each addition is
a binding extension or `obsoleted` (date + why + worklog pointer). Live additions
participate in the path-to-root; obsoleted ones do not.

## Design files

The new well-scoped set, each linked back here as admin source. One line: path —
**covers** `R#`/`A#` — **admin source:** this goal file. No design-body prose.
(§Design files is a pure index; the canonical status word lives on the per-design
line inside its Workstream, never here.)

- `design/01-<topic>.md` — covers R1 — admin source: this goal file

## Dependencies

**Scope analysis** (one impl scope per design; a design spanning two scopes is
not well-scoped — split it first. Architecture is design-time, not a scope; no
landing edge):

- design/NN — core-schema (cross-module data structure)
- design/PP — module:<name>
- design/QQ — ui-ux
- design/MM — design-time (architecture); not a scope

**Edges** (landing order; implied by scope unless a tighter edge exists):

- design/PP after design/NN
- design/QQ after design/PP

## Workstreams

A workstream is the **dispatch unit**: a scope-coherent group of designs that
share **one phase**. Merge by scope, never across a **generative edge** (see
below). The phase DAG's nodes are the workstreams; its edges give sequential
order (structural) and parallelizability (no edge). Architecture is design-time,
not a workstream.

### Phase P1 — <phase-name> — `brief` | `populated` | `closed`

Phase states. `brief` = one-line purpose + design list only (no bodies, no
promotion, no impl). `populated` = brief expanded to full design bodies.
`closed` = all designs landed. Owner: the manager (supervisor/orchestrator
duty). Trigger `brief`→`populated`: all upstream generative deps at their
threshold (`landed` for outcome-volatile, `ready` [or historical `reviewed`]
for content-volatile). Reversion `populated`→`brief` on replan after a
breach/supersession.

- design/NN — `draft|ready|pending-retro|landed` — covers R1 — scope
  module:goal-file-skill

**Phase DAG** (inter-workstream only; intra-workstream edges live in that
workstream's workflow):

```mermaid
flowchart LR
    CW[core-schema] --> M1[module:catalog]
    CW --> M2[module:index]
    M1 --> UI[ui-ux]
    M2 --> UI
```

**Edges carry scope/dependency; a trailing workstream notes "feeds phase Y".**
Resource analysis on the phase DAG: `env-setup` / `env-teardown` /
`leave-it-there` / `env-share`. Parallelizability = **no structural edge AND no
resource edge** (cap 2–3 concurrent for supervisor depth).

**Per-workstream workflow flowchart** (process flow; the 4-word status table
stays the source of truth for status). Nodes: Prep (action) → Promote (decision:
`doc-verify --profile promotion`) → KeyTests (action: translate `## Verification`)
→ Implement (decision) → Verify (action) → Retro (action). Edge labels: `PASS` /
`FAIL` / `ESCALATE` / `ROUTE: BREAKOUT` / `ROUTE: BACK` / `ROUTE: SUPERSEDE` /
`SKIP`. FAIL never sets a status; BREAKOUT may revert `draft`; SUPERSEDE keeps
last status + `Superseded by:`. Hooks are typed slots on an edge (`[+step]` /
`[-step]`). **Legend mandatory.** The edge-label vocabulary and this flowchart
are defined in `goal-authoring.md`; the `flow-*` skills reference them and
reconcile toward this skill, not the reverse. The four-word status table and
roles live in `flow-common`.

## Workflow slots

One slot per design in Design files. Inner loop and wrong-design exit are
`flow-*`; this section only fills the slots.

### design/NN-<topic> — <status>
- **Admin source:** `goals/<this-file>.md`
- **Covers:** R# (path: A# → R# when an addition is live)
- **Scope:** core-schema | module:<name> | ui-ux | <named> | design-time
- **Depends on:** design/MM | none
- **Worktree:** `required | not-needed`; reason; base/ref
- **Test tier:** focused | full | milestone-e2e | none; reason
- **Verification evidence:** `<receipt or worklog path>`
- **Loop:** `doc-verify` (`--profile promotion`) → `flow:impl` (`flow-common`: `## Verification` → key tests) → `flow-retro`
- **Gate:** AC check along **Covers** to the anchored root
- **Exit:** impl-loop breakout → `flow-common` breakout adjudication. Proved
  wrong machine → supersede this file, do not revert it.

## AC coverage matrix

Admin-owned. The design names the rows it covers (a/b/c); the admin maintains
which rows are covered by which designs across which phases. **A row locks when
all its covering designs across all phases land.** Workers check only their
design's covered rows; the admin reconciles full coverage at close.

## Rulings in force

Dated one-liners, each with its design-file pointer
(`2026-08-19 — editor is coded-against-schema → design/47 §3`). The ruling word
itself, never the rationale.

## Verification outcome

Hands-on verification summary + findings table (id, severity, item, disposition),
one line each. Evidence lives in the worklog.

## Open threads

What / who rules / blocks what, one line each. The next goal file seeds from here.

## Worklog

Path pointer (section-anchored, e.g. `worklog/x.md §C1-receipt`).

## Worklog ledger

[worklog ledger](../worklog/<topic>-<date>.md)
