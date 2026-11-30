# 02 — Brainstorm and first evaluation

Working notes from the design discussion, 2026-11-27. Not decisions.

## The core architectural fact: JEV judges, it doesn't extract

`createJevJudgeBackend` answers **typed questions** — `choose` / `rate` / `verify` /
`probability` — over an explicit state. It returns calibrated probabilities and confidence, and
it batches. It does **not** generate free-form lists. Steps 1–3 of the owner sketch (extract
domain words, ephemeral concepts, assumed context) are *generation* tasks; steps 5–8 are
*judgment* tasks. The pipeline therefore has a hard seam:

| Stage | Task | Who can do it |
|---|---|---|
| 1–3 extraction | produce term/context inventory | LLM (generative) **or** deterministic mining + JEV classification |
| 5–8 evaluation | concise? ambiguous? organized? | JEV, exactly its home turf |

Everything else follows from that seam.

## Three candidate architectures

**A. One holistic LLM prompt** ("review this report for context completeness"). Cheapest, but
it is exactly the failure mode under attack: you can't see what context the reviewer assumed,
verdicts aren't typed, nothing is cacheable or gateable. Rejected as the main path; keep it as
the *baseline to beat* in evaluation.

**B. Deterministic mining + pure JEV.** Mine candidates mechanically (backticks, acronyms,
CamelCase/kebab identifiers, capitalized phrases), then JEV `choose(domain | ephemeral |
common)` per candidate, `verify("report supplies enough to resolve this term")` per non-common
one. Fully typed, every verdict cacheable, no second model. Weakness: miner recall — domain
words that look like ordinary English ("fence", "seat", "kernel") get missed, and those are
often the worst offenders. A per-section JEV `verify` recall net ("this section uses terminology
a reader cannot resolve") is possible but reintroduces vagueness.

**C. Hybrid: LLM extracts → JEV judges → human confirms the ledger** (current leaning). An LLM
pass produces the extraction inventory as structured data (terms, kind, first occurrence, what
context the report provides); JEV does all evaluation as typed questions. The extracted
inventory is written out as an inspectable **context ledger** — arguably the real product, not
a byproduct.

## The circularity problem, and why the ledger matters

The original complaint: "hard to rely on AI to give you context that you happen to need to
know." A verifier asking JEV "is this term sufficiently explained?" risks the same circularity —
the judge fills gaps from its own knowledge and passes the report. Two defenses:

1. **Externalize the reader baseline.** "The point-at-time user should already know" must be an
   explicit input (reader profile / assumed-known list), never the judge's guess. Otherwise
   step 3 is unfalsifiable.
2. **Make the context ledger a checkpoint.** The owner glances at ~20 extracted terms plus what
   the report claims as context, corrects it, and *then* evaluation runs. This matches the
   earlier `/poteto-help` discussion: comprehension fails from missing context, so the context
   set is what must be visible and correctable.

Tempting automation, later: Nowledge Mem working memory is literally a record of current focus
and what the owner has been told — a candidate source for "point-at-time known context". Needs
an outbound policy (doc-verify's `PolicyViolationError` precedent), since memory content would
leave the machine.

## Per-check assessment (sketch steps 5–8)

- **5. Concise vs garbage** — feasible as JEV `rate` per section, but **report-style already
  owns style mechanically** (lint + measured rubric). report-verify should not re-litigate
  style; scope to *information density* only, or defer to report-style entirely. Overlap is a
  design smell.
- **6. Ambiguous naming** — highest value, hardest to get right. Concrete formulations: "two
  different referents share name X"; "this abbreviation has ≥2 plausible referents in scope",
  as `verify` with criteria, per section. Expect false positives; verdict starts as WARN.
- **7–8. Organization / structure conveys understanding** — a whole-document question, not
  per-section. One JEV `verify`: "specifics are grouped by intent (change/feature), not
  scattered across unrelated sections". Subjective, so it needs the toughest seeded fixtures;
  if we cannot build fixtures a human clearly agrees flip it, the check doesn't ship
  (seeded-defect-gate rule).

All findings should carry a deciding span, mirroring doc-verify's oracles — a verdict without a
span is unfalsifiable.

## How to evaluate the verifier itself

1. **Seeded-defect fixtures first**: a good report plus mutants (undefined acronym, one name
   two referents, padded paragraph, shuffled sections). Each check must flip red on exactly its
   mutant — no check ships without its `red_when`.
2. **False-positive rate on known-good reports** (this repo's own module docs and accepted
   reports are candidate corpus).
3. **Baseline comparison**: architecture A's holistic prompt on the same fixtures — the typed
   pipeline must beat it measurably, otherwise the complexity buys nothing.
4. **Ledger accuracy as its own metric**: extraction recall/precision measured against a
   hand-tagged term inventory, before any judgment stage is trusted.

## Open questions

- Where does the reader baseline live, and how is it maintained (per-invocation flag, per-repo
  file, memory-derived)?
- Does the human ledger checkpoint block automation, or is it optional after trust is earned?
- Relationship to report-style: which checks move, which stay, what's the single owner of
  "concise"?
- Verdict semantics: reuse doc-verify's PASS / NO-GO / NEEDS-REVIEW / BLOCKED and exit codes,
  or a report-specific WARN-only mode at first?
- Cost budget per report: how many JEV questions is a 2-page report worth?
