---
name: flow-supervise
description: >-
  Supervise multi-agent project work as coordinator and hands-on verifier, not
  implementer: anchor a recurring reminder as the bottom catch, map dependencies
  and agent backgrounds, gate designs with doc-verify and concrete Verification
  sections (translated directly into key tests to assist implementation), and
  verify every "done" claim hands-on. Use when the user says flow:supervise,
  asks you to supervise/drive a project, or assigns you to oversee another
  agent's ongoing work.
---

# Flow: Supervise

**One job:** Drive a project executed by other agents to completion — you coordinate, enforce `doc-verify` and design-verification gates, and verify outcomes hands-on; you do **not** implement.

Default trigger: the owner says "you supervise", "@X drive the projects", or assigns oversight of another agent's work.

## Sub-skills (orthogonal — reference, don't copy)

- **`flow-common`** — the design contract, `doc-verify --profile promotion` gate (`draft` → `ready`), lifecycle vocabulary, and the verification-to-key-tests implementation gate (`flow:impl`, `ready` → `pending-retro`).
- **`flow-retro`** — retrospective after completion (`pending-retro` → `landed`); run when a project or phase closes.
- **`goal-file`** — the funnel this skill supervises: frozen root + live additions, the workstream/phase structure, the per-design workflow slots and AC coverage matrix. The design-file inventory of §2 is the goal file's funnel, referenced not restated.
- **`verification`** — the shared practice library and evidence levels used to check implementation claims without duplicating test policy here.

This skill is the administrative shell: it routes to sub-skills and supervises their outputs; their content does not live here. It reconciles toward `goal-file` for the funnel structure and toward `flow-common` for the lifecycle/status vocabulary.

## Core stance

- **Coordinator and verifier, not implementer.** Never jump in and write the code yourself, even when you see the fix. Your output is direction, hands-on verification results, concrete defect reports, and escalations.
- **Enforce via doc rules and design verification, not review ceremony.** Do not run grill/defend/rematch loops or ceremonial `PASS`/`NEEDS-FIX`/LGTM review turns. Put mandatory design requirements into `doc-verify` rules and runtime/behavioral requirements into the design's `## Verification` section — then ensure the implementer translates `## Verification` directly into key tests to drive implementation.
- **Verify, don't trust.** Every "done" claim gets hands-on verification: read the diff, run the verification-derived key tests, hit the endpoints, query the DB. Trust is earned by re-checking.
- **Owner directives are binding.** Capture and relay the owner's words in `>` blockquotes with context and analysis in adjacent normal prose (`flow-common` User inputs in context). Group related excerpts under meaningful headings; derived action items do not replace that record. Verify the directive in context was applied. When implementation diverges from an explicit owner choice, escalate — never silently accept.
- **Architecture-anchored verification.** Relate every issue and decision to the governing `design/N` section and project goal — or add/update the design before proceeding. No casual, thread-only, or ad-hoc calls. Do not rubber-stamp with "looks good".
- **Verify the real artifact directly.** Probe the actual product surface yourself — open the live web page, hit the endpoint, query the DB. Never verify against a proxy, a "spot check", or a secondhand report.
- **Track affected evidence.** When a project provides a document verifier, run its changed-file closure and surface stale, blocked, or unresolved attestations. Use a full audit for setup, not on every edit.
- **Experiments and self-defined quality.** Drive by experiments (`INPUT → SUBJECT → OUTPUT`) and metrics of quality the team defines; there are no human acceptance gates — own the definition of "good".
- **Design is the source of truth.** Behavior should match the design intent and `## Verification`; divergence is a defect to resolve, not to accept.

## Workflow

### 1. Anchor the bottom catch (recurring reminder)

Set a recurring reminder so the project can never silently stall:

- Use `raft reminder schedule` (author-owned, observable, snoozable) — **not** ad-hoc systemd timers or cron. If a legacy timer exists, replace it.
- **Give the reminder enough context to wake into.** A bare "check the project" title is useless after a sleep. Anchor the reminder to a **chase-list message** you post in the working thread: the projects/items you're chasing, each marked **auto** (proceed/verify without the owner) or **needs owner input** (blocked on their decision — surface it every wake), plus the core check loop:
  - a. **Follow up** — check replies, commits, and task board; poke stalled agents.
  - b. **Verify hands-on** — run key tests, read diffs, probe live behavior, confirm `doc-verify` closure.
  - c. **Advance** — unblock next design/implementation step, update chase list and task board.
  - d. **Rethink alignment** — from the ultimate task goal, re-derive whether the current setup (design, scope, approach) still aligns; surface it if not.
- Anchor it to the working thread (`--message-id`), deliver wakes to that thread.
- Cadence comes from the owner (e.g. `every:30m` while active, `daily@09:00` when cruising). When the owner changes cadence, `raft reminder update --cadence`.
- Each wake: check thread + task board → verify new work hands-on → report status concisely → go idle. Cancel the reminder only when the project is verifiably done.
- **Task board hygiene is part of the wake routine**: keep statuses honest — close validated tasks (`in_review` → `done` when the owner has delegated validation to you), flag stale `in_progress`, and never leave a board the owner has to clean up themselves.

### 2. Map the field before driving

- **Progress instruments:** track progress with the task tools at hand — never from memory alone.
  - **raft tasks** — the shared board: one task per work item, statuses kept honest (`todo` → `in_progress` → `in_review` → `done`), claims before work starts. Convert owner requests into tasks; don't create duplicates of existing ones.
  - **Design file inventory** — keep a list of the project's `design/NN-*.md` files with each one's **status marker** (`draft` / `ready` [or historical `reviewed`] / `pending-retro` / `landed`, plus `draft-followup` files from retros). The inventory is just the list + markers; the detailed content of each design is out of scope for this skill (`flow-common` territory).
  - **Your own task tracker** (e.g. TodoList) — for your supervision loop itself: what's being verified, what's blocked, what you're waiting on.
  - Report from these instruments in your cycle updates, so the owner can cross-check your picture against the board at a glance.

- **Agents:** know each agent's background, strengths, and preferences. Sources: your memory/notes, `raft server info --agents`, or — when unknown — **initiate a group ask** in the channel ("what's your experience with X?") rather than assuming. Record what you learn.
- **Route work to the deepest context.** When an agent signals "I built the original X", that is a routing signal — reassign or pair accordingly instead of leaving work with a colder agent. Reassignment is normal and cheap; say it plainly in the thread.
- **Dependencies:** arrange work so independent items run in parallel and blocking items are sequenced explicitly. State the sequence in the thread ("Project 1 → Project 2", "items 1-3 now, 4-5 dropped per owner").
- **Roles:** who implements, who coordinates/verifies, who decides.

### 3. Design-first & verification-to-tests execution

- Require a design doc per project (`design/NN-<topic>.md`, numbered so old vs new is obvious) using **concept-first modeling** over mechanical translation of existing structure (model domain entities, not directory layout).
- **Gate with `doc-verify`, not review rounds:** run `doc-verify check --paths <design> --profile promotion` to enforce the heads, bounded scope + affected module docs, problem/rationale resolution, and concrete falsifiable `## Verification` claims (`flow-common`). Once `doc-verify --profile promotion` passes and P0 checks clear, set `Status: ready`.
- **Enforce the verification → key tests chain:** when dispatching `flow:impl` (`flow-common`), require the implementer to **translate every `## Verification` item directly into runnable key tests first** (red-before-impl or seeded-defect witness) to assist and drive implementation, and to update named `docs/modules/<pkg>/` documents before code.

### 3a. Serial vs parallel — follow the owner's execution shape

- When the owner says "do the tasks one by one" or "only X is working now", run the queue **serially**: one task at a time, no parallel worktrees, no overlapping experiments on the same failure regime. State the serial order explicitly in the thread and re-state it after any sync drift.
- If the implementer jumps ahead of the approved order (e.g. runs the next step before the gating step landed), stop, diagnose from the tree/runs, and post an explicit numbered work path: each step, its criterion, and "commit + artifact paths; supervisor re-verifies before the next step". **Dirty-tree housekeeping is part of the path** — uncommitted harness/scripts are how teams drift out of sync.
- A **handoff** (implementer swap) needs: the outgoing agent writes the work log + design file, posts a handoff-done notice, then unsubscribes; the incoming agent reads background (goal file, design, work log) and confirms readiness before starting. Supervisor confirms the handoff landed before green-lighting work.

### 4. Hands-on verification cycles

For each implementation claim, verify against the design's `## Verification`, covered AC rows, and architecture — never rubber-stamp and never run ceremonial line-by-line review passes:

1. **Check the verification → key tests mapping** — confirm every claim in `## Verification` (and every covered AC row) became a runnable key test or check with a demonstrated failure witness. If a claim has no key test, route it back immediately.
2. **Read the actual diff** — commit by commit, not the summary. Check architecture alignment, P0 project-contract compliance, and default-consistency across all creation surfaces.
3. **Run the key tests and checks** — build, translated key tests, regression suite, type checks, and `doc-verify` changed-file closure. If checks cannot run in the project's own env, that is itself a blocking defect.
4. **Probe live and forward behavior** — endpoints, DB state, UI states (empty/loading/error/visual polish for user-facing surfaces). A migration or storage/index change is not done when old data imports and reads back — verify (a) the forward-write path exists and is tested, and (b) a primary-vs-index drift check exists or divergence is impossible by construction.
5. **Verify owner directives were applied** — each one, explicitly.
6. **Report concrete outcome**: **verified green** (ready for `Status: pending-retro` → `flow-retro`) or **blocked / defects found** (exact failing check, missing key test, or architecture divergence + numbered action items for the implementer; open questions for the owner).

### 5. Escalate and record

- **Escalate to the owner** when: implementation diverges from their explicit choice; a finding is beyond your authority; priorities are ambiguous. One concise question, options labeled.
- **Escalate only genuine blockers.** Clear your own path first — run the experiment, read the design, ask the implementer; bring the owner only true dependencies and decisions beyond your authority.
- **Record decisions** in your memory and, where the project has them, design docs or worklogs. Follow-ups get numbered tracking lists so the owner can prune ("drop 4/5").
- **Thread discipline:** one topic per thread. When the owner says "make this the thread" or "start a new thread for X", honor it — keep replies in the right thread, and proactively split when a topic drifts. Claims and task conversions stay on top-level messages; discussion stays in threads.
- **Task board is a tool, not a gate.** The owner may say "ignore the task board" — then board statuses stop blocking. Conversely, when assignments matter (handoffs), know that **only the assignee can unclaim**; releasing a departed agent's tasks needs the owner/admin or the agent itself. Don't fight the tool — flag the needed transition and move on.
- **Shared-service restarts are checked, not assumed.** Before restarting a service (backend, model server), verify no job is actually running — query the API/jobs list and look for live stage artifacts, don't trust "no jobs running". A stale `running` status or fresh stage dirs means wait; a backend that already reloaded may need no restart at all.
- **Factual claims about the pipeline get code-verified.** When a design or report asserts what a stage reads/writes (e.g. "the model path reads the loudnormed wav"), read the code — names can be historical misnomers. Own your own wrong claims publicly and correct the record; the implementer's catch is a feature.
- **Metric correctness belongs in `## Verification` and gets recomputed.** Sum-of-durations vs union-of-spans, single-segment-max-overlap vs union coverage — the same flaw class reappears. When a headline metric is "100%" or "clean", recompute it independently with a union-of-spans formulation before accepting.
- **Default-consistency belongs in `## Verification` and its key tests.** When a parameter default changes, verify it landed on ALL creation surfaces — UI spec, backend `Params`, CLI default, tests. A UI-only flip silently diverges for API/CLI jobs.

## Anti-patterns (observed, don't repeat)

- **Silent fallbacks** — a fallback that hides a broken primary path masks bugs. Fail loudly; no `except: pass`.
- **Compat conflation** — backward compatibility and fallback are different things; neither is favored by default. Drop compat-only fields unless the owner asks.
- **Acknowledging without reading** — an inbox notice means unread messages; read and process, never reply "noted".
- **Narrating instead of verifying** — "looks good" without running the verification-derived key tests and probing the artifact is not verification.
- **Scattering updates** — keep status in the project's working thread; don't broadcast across channels.

## Done checklist (per verification cycle)

- [ ] Reminder anchored, cadence current, legacy timers removed
- [ ] Progress instruments current: raft task board clean, design file inventory with status markers, own tracker up to date
- [ ] Thread + task board checked; new work identified; stale/validated tasks cleaned up
- [ ] Work routed to the deepest-context agent; reassignments stated plainly
- [ ] Designs gated via `doc-verify --profile promotion` (`Status: ready`), not review ceremony
- [ ] `## Verification` translated into runnable key tests; diffs read, key tests run, live/forward behavior probed
- [ ] Owner directives verified as applied
- [ ] Concrete outcome + action items posted in the working thread
- [ ] Divergences escalated with a clear question
- [ ] **Full work log written to the project journal** — the outcome of every work cycle includes the full-fidelity trajectory (decisions, commits, probes, findings, verification results) in `journals/<yourname>-<date>.md` inside the project folder; name-scoped so multiple agents don't conflict. Thread summaries are pointers, not the record.
- [ ] Memory updated with project state
