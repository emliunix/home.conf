# 04 — doc-verify inputs (same repo)

What report-verify should reuse or consciously diverge from. Sources: `docs/doc-verify-model.md`,
`docs/doc-verify-constitution.md`, `docs/modules/{oracles,report,selection,language}/`,
`doc-verify/src/judge.ts`. Read 2026-11-27.

## Oracle model — the typed-question contract

An **oracle** is a declared contract and nothing else:

- a predicate with input positions and a **question template**;
- an **evidence function** from ground inputs to a slice of the document dump;
- a **threshold**;
- an **answer shape**: a finite label set (`choose`; two-label = holds/fails) or a structured
  answer under a schema.

An **atom** is a ground oracle application; its identity is the ground term. The judge is
offered the declared labels and nothing else — the engine adds no option.

→ report-verify's checks should be declared the same way: question template, evidence slice,
label set, threshold. "Ambiguous naming" as an oracle = predicate over (section, candidate
name), evidence = that section's sentences, labels = holds/fails. This makes every check
individually fixture-able and cacheable.

## Three-valued logic — the honest unknown

Leaves are valued `t` / `f` / `u`, and `u` has traceable sources only:

- the **hole** — an atom not yet asked (engine's business);
- an **undecided label** the author declared (`unknown`, `insufficient_evidence`) — a *known
  unknown*;
- a chosen label whose distribution value is **below threshold** — also `u`; a threshold never
  turns one label into another. A missing distribution or a tie is unknown with a finding.

→ report-verify must not flatten "judge unsure" into pass or fail. An unresolvable-term check
that comes back low-confidence is NEEDS-REVIEW, not NO-GO — and every `u` must trace to a line
the author wrote.

## Spans — every non-passing atom gets evidence

A non-passing atom (fails or unknown) gets a **deciding span**: one follow-up `choose` over the
evidence's sentences (`sentenceSpans`); when that cannot be judged, the section span labelled
*not judged* (`sectionSpan`). A sentence is a whole sentence across wrapped lines. A real
follow-up call is a `RequestRecord`.

→ report-verify findings need spans from day one; a verdict without a span is unfalsifiable.

## Cache and batching

- One keyed batch per document; a question id matches its evidence key.
- Cache key = **(model, question, labels, evidence hash, policy)**, per atom, under
  `.doc-verify-cache/`; a warm cache replays the answer and its follow-up span; `--no-cache`
  neither reads nor writes.

→ JEV's `batch` capability plus this cache key shape gives cheap re-runs of report-verify on
edited reports: only atoms whose evidence hash changed get re-asked.

## Judge plumbing and the outbound policy

- `productionBackend` builds the JEV backend; a missing credential or unreachable judge is
  **BLOCKED, never faked**. Credential gaps name the missing prerequisite individually (key
  file, base URL, proxy).
- `PolicyViolationError`: outbound evidence carrying a secret or a configured forbidden literal
  is **NO-GO** — enforced before anything leaves the machine.

→ If the reader baseline ever comes from memory (02 §circularity), the baseline itself is
outbound evidence and must pass the same policy.

## Report surface and verdicts

`report` renders findings and verdicts; exit codes: **0 PASS, 1 NO-GO, 2 NEEDS-REVIEW,
3 BLOCKED**. Selection modes (`--paths`, `--staged`, `--range`, `--all`) and profiles
(`draft|promotion|auto`) exist for configured documents; the affected set is built from what
each check reads. All document reads go through `DocumentInput`.

→ report-verify's raw input is a single unconfigured file, so selection modes mostly don't
apply; verdict/exit-code vocabulary should be reused as-is. Precedent for calibrated severity:
deleting a configured document is WARN, not NO-GO — the same calibration argument applies to
subjective checks like organization.

## Divergences to state explicitly when designing

1. doc-verify checks documents against **pre-declared contracts**; report-verify evaluates an
   **unconfigured** report — the "contract" (reader baseline, check set) must be supplied or
   defaulted per invocation.
2. doc-verify's dump is mechanical base facts; report-verify needs a **generative extraction
   stage** (02 §seam), which has no counterpart in the model — its output should enter as
   declared structured answers, not silently as base facts.
3. doc-verify proves properties with a kernel; report-verify is judgment-only — no proof tree,
   just oracle atoms, valuations, spans and a verdict.
