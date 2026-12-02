---
name: flow-common
description: >-
  Use as the shared home for the flow lifecycle: the design contract enforced by
  doc-verify (draft -> ready -> pending-retro -> landed), role-to-impl mapping,
  the verification-to-key-tests implementation gate (flow:impl), follow-up file
  shape, user-input context, breakout adjudication, and dispatch notes.
  `flow-retro` and `flow-supervise` reference this skill instead of restating it.
---

# Flow: Common — lifecycle + verification-driven implementation

> **Process is recommendation, not ceremony.** `flow-*` is a toolbox, not rigid enforcement. Weigh each step against the anchored requirements and current architecture. Skip any step that does not change the outcome. Completing a skill checklist is not success. Do not write designs or receipts whose only job is to bless work already specified.

**One job:** Host the machinery every flow shares — the design contract & `doc-verify` promotion gate, the lifecycle vocabulary, role-to-impl mapping, the **verification-to-key-tests implementation gate**, follow-up file shape, wrong-machine supersession, and **breakout adjudication**. `flow-retro` (loop closing) and `flow-supervise` (multi-agent coordination and hands-on verification) reference this skill; the goal-file workstream plan and the `flow:impl NN` / `flow:retro NN` phrases dispatch through it. Do not restate this skill's internals in the other flows. The goal file (`goal-file`) is the administrative source (anchored root + funnel). This skill runs those slots.

**Core chain (no manual review gate):**
1. **Doc rules (`doc-verify`):** mandatory design-document requirements (heads, explicit scope + module docs, problem/rationale resolution, status vocabulary, altitude, falsifiable verification claims) are enforced automatically by `doc-verify --profile promotion`.
2. **Design `## Verification`:** mandatory behavioral, domain, and boundary requirements are written directly in the design doc's `## Verification` (or `## Verification design`) section as concrete, falsifiable checks.
3. **Verification → Key Tests → Implement:** the design's `## Verification` items are **directly translated into runnable key tests first** to assist and drive implementation, then run hands-on against the real boundary to prove the outcome.

Use the `verification` skill for evidence levels and practice selection, and `seeded-defect-gate` for proving that relied-on gates turn red on defects. This skill owns when evidence is required, not the reusable practice catalog.

## User inputs in context

Put the owner's exact words in Markdown `>` blockquotes. Accompany each coherent
excerpt with normal prose explaining its context and meaning: what it responds
to, what references such as "this" denote, and what it requires, qualifies, or
corrects. The blockquote distinguishes the user's words from agent analysis;
no mandatory annotation labels or per-excerpt metadata template are needed.

Group related excerpts and their analysis under meaningful headings, with
subheadings only when useful. Preserve message boundaries and make the order of
clarifications clear. Keep conditions and examples with the claims they qualify;
do not turn an exploratory example into a commitment or invent missing context.

For example (illustrative exchange):

```markdown
### Preview scope

> Only for the preview. Keep the export as it is.

This responds to the proposal to add a confidence column to both the preview
and the exported file. It limits the addition to the preview and preserves
the export columns.
```

`goal-file` owns the anchor. Carry the excerpts' context and analysis alongside
the root, without treating agent prose as owner requirements. Existing anchored
text, handles, and partitions stay unchanged; annotations may be added or
amended alongside them. Later owner changes follow the addition/restatement
rules or a dated re-anchor entry rather than silently rewriting an earlier excerpt.

Read and relay relevant excerpts with their accompanying prose during re-warm,
dispatch, and acceptance. Necessary intent analysis stays inline; detailed design
deliberation and execution history stay in the worklog.

## Design contract and promotion gate (`draft` → `ready`)

Design path convention: `design/NN-<topic>.md`, where `NN` is the lowest unused zero-padded sequential number (`design/00-design-file-guide.md`). Do not renumber existing files — numbers are stable handles.

The design file is **canon**: intact current machine, direct speech. Execution logs, round counts, rejected alternatives, and retro records belong in the corresponding worklog (`worklog/NN-<same-topic>.md`), never pasted into the design body.

Every lifecycle design carries these sections, enforced by `doc-verify` (`doc-verify/modules/design.yaml` and `skills/project-skeleton/init/doc-verify/modules/design.yaml`):

| Section | Content | Enforced by |
| --- | --- | --- |
| **User inputs** (optional) | Verbatim owner `>` blockquotes with inline context and analysis (above). Omit when already anchored in a goal file. | `goal-file` anchor rules |
| **Problem statement** | The ONE major problem in 2–5 sentences: what hurts, for whom, why now. Not a feature list. | `doc-verify` structural (`design-has-problem-statement`) + promotion (`design-problem-resolved`) |
| **Scope — what we touch** | Explicit touched surfaces/components, explicit non-goals, and every `docs/modules/<pkg>/` document changed when altering a package's contract, model, or properties (`project-skeleton` § Module docs). | `doc-verify` structural (`design-has-scope`) + promotion (`design-scope-bounded`) |
| **Rationale** | Why this machine is shaped this way, stated positively from observed facts (mechanism + decision). | `doc-verify` structural (`design-has-rationale` / `design-has-decision`) + promotion (`design-problem-resolved`) |
| **Verification** (or **Verification design**) | Concrete, falsifiable checks for every load-bearing claim and covered AC row, **written so each item translates directly into a runnable key test or check** to assist implementation. | `doc-verify` promotion (`design-has-verification`, `design-verification-falsifies`) |
| **Goal** | Path to `goals/*.md` (administrative source), or the owning requirement. | `doc-verify` structural (`artifact-has-goal`) |
| **Status** | One lifecycle word on the first line: `draft`, `ready`, `pending-retro`, or `landed` (historical `reviewed` remains accepted). | `doc-verify` structural (`design-has-status-section`, `design-status-is-one-word`, `artifact-status-in-vocabulary`) |

A `## Review` section is **not** required. Keep the design at architecture/decision altitude (`design-altitude` warns on implementation steps); list observed facts (with source) versus inferences/TBD where assumptions matter.

### What belongs in `## Verification`

Instead of running a separate grill/review pass, put every mandatory behavioral, domain, and boundary check directly into the design's `## Verification` section so it becomes a key test during implementation:

- **AC coverage & minimum e2e:** map each covered AC row (path to root) and at least one real-data end-to-end happy path to an observable check.
- **P0 project-contract guard:** where the project declares a P0 posture (e.g., zero-compat: no dual-world support, no epoch/transition vocabulary, no history-predicated shape selection, no compat arms or shims), state the negative check that fails if any banned pattern appears in code, fixtures, or docs.
- **Code & API boundaries (when applicable):** refusal/floor observability (structured log with reason class before response; no silent floors), failure/atomicity boundaries (tx scope, idempotency, typed errors), seam honesty (one writer per field class; no silent second implementation), thin test boundaries (one producer↔consumer golden; no `Mock*` doubles shipped in production code).
- **Schema & storage (when applicable):** identity/uniqueness, mutability/tx owner, null/invalid semantics, every CRUD/GC verb, plus **forward-write path + primary-vs-index drift checks** (never close on static import checks alone).
- **UI (when applicable, per `ux-ui-code`):** primary/recovery/edge operation flows, loading/empty/error/success/terminal states, selector for constrained inputs, honest affordances, confirm/door behavior.
- **Recurring defect classes (when applicable):**
  - **Default-consistency:** when a parameter default changes, assert it across ALL creation surfaces (UI, API, CLI, tests).
  - **Metric correctness:** recompute headline percentages/coverage with a union-of-spans / de-duplicated formulation rather than sum-of-durations or single-segment overlap.
  - **Code-verified premises:** verify pipeline/stage input-output assumptions directly against code rather than inheriting prose claims.
  - **Experiments:** specify as **INPUT → SUBJECT → OUTPUT** (pinned small cut + params; isolated lever and question; measured metrics + pre-stated ship/falsified/next-lever decision, paired baseline, production-config witness, engagement diagnostic).

### Promoting `draft` → `ready`

1. Verify the design satisfies any declared P0 project contract and captures all applicable verification checks above in `## Verification`.
2. Run `doc-verify check --paths <design> --profile promotion` (or `--all`) when the repository provides `.doc-verify.yaml`.
3. When `doc-verify --profile promotion` passes with zero errors (and no unresolved P0 violation), set `Status: ready`. No independent reviewer spawn, grill round, or rematch is required.

## Lifecycle

The design file's `## Status` line is one word, set by exactly one owner:

| Word | Meaning | Set by |
| --- | --- | --- |
| `draft` | written; structural `doc-verify` checks only; not yet promoted | drafter; **or** breakout adjudication (status revert) |
| `ready` | passed `doc-verify --profile promotion` (heads, bounded scope/module-docs, decision, falsifiable `## Verification`); ready for `flow:impl` (historical `reviewed` is equivalent) | manager (after `doc-verify --profile promotion` passes) |
| `pending-retro` | implementation complete; `## Verification` translated into key tests and run hands-on with fresh evidence proving the user outcome; no blocking mismatch; the closing retro has not run | the implementation gate (this skill) |
| `landed` | the whole loop finished: design + implementation + retro closed; the retro may land it with one `draft-followup` file | `flow-retro` (closing pass) |

- A `ready` / `reviewed` / `pending-retro` / `landed` design that is the **wrong machine** is superseded by a new `design/NN` — never un-readied, un-pended, or un-landed on that path.
- A superseded file keeps its last status and gains the `Superseded by:` line; a file superseded before its loop completed never lands.
- Follow-up files (`Status: draft-followup`) are not lifecycle states.
- **`flow-retro` is the only route back out of `pending-retro` for impl defects and light closes.** Its verdicts name the two routes back: implementation (verdict 3, counts a round) and breakout (verdict 4). An implementer never silently restarts implementation, and never invents a second status setter.
- **Wrong-machine outer loop:** stop. Obsolete the failed design (`Superseded by:`). Discard the source it introduced. Open a new `design/NN` from the goal file (anchored root + live additions). Lessons in the worklog. Do not revert status on the failed file.
- **Breakout adjudication** (architecture redesign): when an inner impl loop halts on a structural or architecture failure (or retro verdict 4), the manager propagates the correction upward, reverts impacted designs to `draft`, re-promotes via `doc-verify --profile promotion` (`ready`), and re-runs impl (below).

## Follow-up file shape (`draft-followup`)

When `flow-retro` §4 verdict 2 records non-blocking follow-up work, it creates one follow-up file at the next free design number with the `-followup` suffix (`design/NN-<topic>-followup.md`, `Status: draft-followup`, governed by `doc-verify/modules/design-followup.yaml`). Findings are grouped by **functional unit** (coherent clusters named by what a reader recognizes as one job, each naming its kind, with a back-pointer to the retro's worklog entry). The file carries no three heads and no obligation until someone picks it up; when picked up, the units become the scope of a normal design and the heads + `## Verification` are written then.

## Roles (role-to-impl mapping)

**Manager is the primary role.** The manager's main responsibility and success
criterion is to deliver the anchored root requirements as a complete, coherent,
current-model product with sensible architecture and proportionate time cost.
Designs, `doc-verify` runs, key tests, code, compiler output, and runtime
observations are evidence toward that outcome; completing process steps or
delegated tasks is not success by itself. Delegation transfers work only; it
never transfers responsibility for the architecture, decisions, scope,
acceptance, or final product outcome.

The manager performs these duties in one seat:

- **Supervisor / orchestrator:** sequence work, define bounded workstreams,
  promote designs via `doc-verify`, dispatch and resume agents, and gate
  promotions.
- **Architect:** author and evolve the design, reject machinery not required by
  the root, and run breakout adjudication when evidence proves the current
  architecture wrong.
- **Outcome verifier:** inspect the whole product, key tests, and live runtime
  evidence hands-on against the root before accepting completion.

A **role** is a duty in the loop. An **impl** is who occupies it for this run.

| Impl | What it is |
| --- | --- |
| **This session** | The agent running the skill |
| **Subagent** | Spawned child, separate context |
| **Forked agent** | Isolated checkout / worktree agent |
| **Peer agent** | Another pane, product, or seated agent |
| **Owner** | Human. Gates only unless they take a worker role |

| Role | Need | Suits | Not |
| --- | --- | --- | --- |
| **Manager** | yes — accountable for the complete root-defined product; combines supervisor/orchestrator, architect, and outcome-verifier duties; gates promotion and completion | this session | delegated implementer |
| **Implementer** | when the implementation gate runs — translates `## Verification` to key tests, implements the slice, and proves outcomes hands-on | this session, subagent, forked agent, or peer agent | — |
| **Owner** | gate, not worker — commits, scope expansion, root re-anchor, round-5 halt | owner | stalling on routine checks |

No independent reviewer role is required. Dispatch one stage at a time; roadmap context does not authorize later work.

**Manager re-warm:** before design promotion, dispatch, breakout adjudication,
or completion decisions, the manager re-reads the goal file's **anchored root**,
live additions, funnel edges, and this design's **Covers** path. Residual
session memory is not a substitute. If no goal file exists, re-read the design
heads, `## Verification`, and any User inputs. Read relevant excerpts with their
accompanying context and analysis as defined above.

## Breakout adjudication (architecture redesign)

Architecture is design-time only (`goal-file` scope analysis). It is **not** a workstream. It activates only on an inner-loop **breakout**.

### When

Run this process — and only this process — when **all** of:

1. An inner impl loop has **halted** (round-5 structural ceiling, or impl/retro classified **design mismatch / architecture failure**, including a retro's verdict 4 for a design defect).
2. The failure is **not** an implementation-only defect (that remediates in place; status stays).
3. The failure is **not** yet proved a wrong machine (that is the supersession outer loop).

Do **not** run it: to start a sprint, to “improve” architecture without a halt, or as a scheduled workstream.

### How

The manager adjudicates; the manager re-warms first; the implementer does not set Status.

1. **Halt.** Name the failing design and the structural cause in its worklog. Do not start another impl round.
2. **Start at the failing design.** Smallest architecture correction that would unstick the halt, as current speech (design-time), updating `## Verification` to match.
3. **Propagate up.** Walk `goal-file` (6) **against** landing order (ui-ux → module → core-schema). At each upstream design: does the correction still compose? If yes and no body change, record `holds` and continue. If a fold is required, name the file **impacted**. Stop walking when the next step would be the anchored root.
4. **Validate against the anchored root.** The proposed fold must still satisfy the anchored user-requirements description. **Architecture redesign does not change the root.** If the fold would need a root change: stop this path and take it to the owner as a re-anchor (dated entry: what changed and why) or a new goal.
5. **Wrong-machine check.** If even after the upward walk the failing design cannot deliver its **Covers** rows, switch to the wrong-machine outer loop. Do not revert that file.
6. **Status revert (impacted only).** Each impacted design (including the failing one if it still holds as the machine): fold the architecture into the body as current speech; set `Status: draft`; update the goal-file Design files / Workflows lines. Record the revert (from-status, why, files) in each worklog. Implementer never does this.
7. **Re-enter.** Impacted designs re-pass `doc-verify --profile promotion` (`Status: ready`) and re-enter `flow:impl` in (6) landing order. Unimpacted `landed` files stay landed.

## Implementation gate (`ready` → `pending-retro`)

The inner loop on one design is gated by `doc-verify --profile promotion` (`Status: ready`, or historical `reviewed`) and by the AC check along that design's **Covers** path to the goal root (`goal-file` workflow slot). A pass that does not move those rows is not a pass.

### Before dispatch

The implementer reads, in order: the goal file's anchored root + live additions with their inline context and analysis, this design's **Covers** path, administrative requirements on the goal file, Prep skills, then the design body — especially `## Verification`. With no goal file, read the design's heads, `## Verification`, and any annotated User inputs. They do not start work until the manager resumes them onto this design.

Before code is dispatched, the module documents the design's Scope names are updated from the design (`project-skeleton` § Module docs). Code follows the documents, not the reverse.

When the manager (or another agent) edits the same checkout while the implementer runs, the dispatch brief partitions ownership by directory or file. The manager defers its edits inside the implementer's partition, such as design references to code the slice removes, until the implementer reports done.

### Translate `## Verification` directly into key tests (the chain)

The design's `## Verification` section is not prose to check after coding — **it is the direct source of the key tests that assist and drive implementation**:

1. **Translate first:** before (or as the first step of) implementing the slice, translate every falsifiable item in `## Verification` (and every covered AC row) into a runnable key test or executable check (unit/integration/contract/e2e test or command).
2. **Prove each key test bites:** confirm the key tests fail on the unimplemented code or on a seeded defect (`seeded-defect-gate` / `verification` step 5). A key test that cannot turn red is not assistance or evidence.
3. **Implement to green:** build the smallest real-data-first vertical slice that satisfies those key tests and covered AC rows without scope expansion or P0 project-contract violations.
4. **Keep tests honest:** use real boundaries where claimed; keep test doubles thin and never ship `Mock*` doubles in production code; test all creation surfaces when a default changes; verify forward writes and drift on storage/index changes.

### After the slice & verification evidence

Before claiming the round, the implementer verifies every covered AC row and every item in `## Verification` hands-on, running the translated key tests and relevant regression checks. Skipping this self-verification is not a pass.

Record concise, reproducible **verification evidence** in the project's durable receipt surface or worklog (`worklog/NN-<same-topic>.md`):

- **Object:** base `<rev>` → tip `<rev>` (and `<rev>:<path>` where governed)
- **Verification → Key tests map:** each `## Verification` item / covered AC row → its runnable key test or command
- **Check proof:** red-before-impl or seeded-defect witness → RED; clean implementation → GREEN
- **Selected checks & logs:** exact command(s), exit status, scope/population, and linked `.log` path (write combined stdout/stderr, working directory, start time, and exit status to the `.log` file rather than pasting raw dumps)
- **Evidence level & bound:** lowest proved level (`E0`–`E3` per `verification`) and what the check cannot see

### Round budget (hard)

A **round** is one implementer dispatch → key-test/hands-on verification cycle on the same design. Count them aloud in every bounce message ("round N") and record the final count in the worklog (`worklog/NN-<same-topic>.md`) — the design body stays canon and carries no ledger.

- **Rounds 1–2:** normal turbulence; remediate.
- **Rounds 3–4:** audit COMMUNICATION, DESIGN `## Verification`, and KEY TESTS before touching code again — vague brief, non-deterministic fixture, dropped enumeration, mis-specified check, or missing witness are the prime suspects. Fix the spec/brief/tests rather than thrashing code.
- **Round 5 budget ceiling.** A round >5 is by definition a broken loop — not bad luck: the design is wrong, the brief is wrong, or the role is wrong. HALT, name the structural cause, and run **breakout adjudication**. Never start round 6 as if it were just another bounce.

### Verify the user outcome

Run verification proportional to risk, starting with the key tests translated from `## Verification` and representative real data, then relevant regression coverage and `doc-verify` changed-file closure. A check counts only if it proves part of the user outcome or a necessary boundary; passing incidental tests is not closure.

Apply the practices selected from `verification`, record the lowest proved evidence level, and ensure every gate relied on to advance the lifecycle has a demonstrated failure witness.

A deployed acceptance run that writes runs once, with every flag and argument checked against the tool's help first. Later checks are read-only, and the writes it made are audited before acceptance is declared.

- **Pass:** every covered AC row (path to root) and every `## Verification` claim maps to a translated key test or hands-on check that ran fresh and passed (`verification` step 1), and no blocking mismatch or P0 violation remains → set `Status: pending-retro` and hand to `flow-retro`. A green run over a subset of the rows is not a pass.
- **Implementation defect:** remediate within the design, then rerun key tests and affected verification.
- **Design mismatch / architecture failure:** stop. **Breakout adjudication** (above).
- **Wrong machine** (proved at or after the upward walk): wrong-machine outer loop — do not silently restart impl, do not revert that file.

A concise `Design holds` note is optional evidence, never a required stage or no-op artifact. Refined reimplementation is not automatic.

### Commits

Commits follow explicit user authorization and meaningful artifact boundaries — not a fixed count or message template. A ready design and its implementation may be separate commits when useful; a retro's commit holds its worklog entry and any follow-up file (`flow-retro` §4). Never create no-op commits.

### Stop condition

The implementation stage ends when the current-scope outcome is demonstrated by fresh evidence from the verification-derived key tests and hands-on checks, accepted blockers are resolved, and no authorized work remains — with the loop still open at `Status: pending-retro`. Do not continue into optional hardening, future compatibility, or reimplementation. A hazard found in a sibling or shared repository is recorded as an open item in that repository's worklog before the stage ends; recording it does not put fixing it in scope.

## User reporting convention

When reporting progress, lifecycle status, verification outcomes, or transitions to the user:

- **Concise first:** summarize outcomes, decisions, and blockers directly; avoid repeating background narration or file dumps.
- **Mermaid diagram:** use compact Mermaid diagrams (e.g. `flowchart LR` or `stateDiagram-v2`) to visualize current phase, active states, dependencies, and completed vs pending transitions.
- **Accompanying legend:** every diagram must include an explicit legend explaining node shapes, colors/styles, status codes, and abbreviations so the user never has to poke around or guess meanings.

Example template:

```markdown
### Summary
- **Current status:** `ready` → implementing Workstream 1 (Phase P1) via verification-derived key tests
- **Blockers:** None

```mermaid
flowchart LR
    D[draft] --> R[ready]
    R --> P[pending-retro]:::active
    P --> L[landed]
    classDef active fill:#2d5016,stroke:#458528,stroke-width:2px,color:#fff
```

**Legend:**
- `draft` — written; structural `doc-verify` checks only
- `ready` — passed `doc-verify --profile promotion` (falsifiable `## Verification` ready to translate into key tests)
- `pending-retro` (highlighted) — implementation in progress / under hands-on verification
- `landed` — loop closed via retrospective
```

## Dispatch notes

- `flow:impl NN` — the caller dispatches the implementation seat to this skill's Implementation gate **after** `doc-verify --profile promotion` passes (`Status: ready`) and manager re-warm. The goal-file workstream plan names the seat's work (Prep, gates, Covers path). Where no goal file exists, the design's heads and `## Verification` anchor the implementation slice. The phrase never implies a separate skill file.
- `flow:retro NN` — dispatch to `flow-retro` (closing pass).
- A timed fallback wake-up set while waiting on a dispatched agent carries a status-check prompt, never an irreversible command (commit, deploy, cutover). Cancel it when the primary completion notice arrives, where the harness allows.

## Done checklist (implementation gate)

- [ ] **P0 project-contract cleared:** nothing the project contract bans — second-world assumptions, dual-world support (temporary included), epoch vocabulary, history-predicated shape selection, structurally compat arms reachable only from past-era data; covers code/comments/fixtures/tests/docs
- [ ] Design passed `doc-verify --profile promotion` (`Status: ready`, or historical `reviewed`)
- [ ] Module documents named in the design's Scope were updated before the code (`project-skeleton` § Module docs)
- [ ] Every item in `## Verification` was translated directly into runnable key tests/checks (with red-first or seeded-defect witness) that assisted and drove implementation
- [ ] Round budget respected (count stated per bounce; >5 halted as structural, not retried)
- [ ] Smallest real-data-first vertical slice implemented without scope expansion
- [ ] Fresh hands-on criteria prove every covered AC row (path to root) and required boundary
- [ ] Hazards found in sibling or shared repositories are open items in those repositories' worklogs
- [ ] `Status: pending-retro` set; loop handed to `flow-retro`
- [ ] Commits, if any, were authorized and match meaningful artifacts
