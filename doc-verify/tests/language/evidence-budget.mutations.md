# evidence-budget mutations (#196)

The mutation table for `evidence-budget.test.ts`. The committed runner is
`evidence-budget.mutations.mjs`; run it with

```
node doc-verify/tests/language/evidence-budget.mutations.mjs
```

⚠ **THIS FILE DESCRIBES A RUNNER THAT IS IN THE TREE.** A table that asserts a harness it does not
commit is prose, not a gate — the #216 review found exactly that twice. The runner is
`doc-verify/tests/language/evidence-budget.mutations.mjs`, it derives the repository root from its
own location, and it exits non-zero unless every row reddens the case its row names.

## What the runner does, and the one thing it refuses

For each row it copies the focused suite's inputs into a scratch tree, applies the single edit,
runs the focused suite with Vitest's **JSON** reporter, and reads **which assertions failed**.

⚠ **"DID ANYTHING FAIL" IS NOT THE QUESTION.** #216 recorded the cost of scoring `RED` on any
non-zero exit: a mutation that reddened an *unrelated* assertion was scored as if it had reddened
the named one, and two rows were silently false. This runner requires the row's own case title
among the failing titles. A run with no readable report is `HARNESS`; an absent anchor is `BROKEN`;
a run that failed elsewhere is `WRONG-CASE`. **None of the three is a pass.**

## The rows

| id | target | edit | the case it must redden |
| --- | --- | --- | --- |
| **M1** | `evidence-budget.test.ts` | `const CAP = 32_000` → `24_000` | *judges a union just under the calibrated cap* |
| **M2** | `src/engine/oracles.ts` | the cap comparison (`bytes > effectiveCap`) → `false` | *skips a union above the calibrated cap…* |
| **M3** | `src/engine/oracles.ts` | the judge-state ceiling (`alone > limit`) → `false` | *keeps the cap BELOW the judge's state ceiling…* |
| **M4** | `evidence-budget.test.ts` | the expected skip reason `above the oracle cap of 32000` → `16000` | *skips a union above the calibrated cap…* |

⚠ **M1 MUTATES THE FIXTURE, NOT THE ENGINE, AND THAT IS DELIBERATE.** M2 and M3 show the *engine*
enforces both limits. M1 shows the *under-cap* row is sensitive to the cap's actual **value** rather
than passing for an unrelated reason — the failure mode a bare `toBeUndefined()` assertion invites.
The two directions are different claims; one mutation cannot make both.

⚠ **M4 IS THE SKIP MESSAGE'S OWN FALSIFIER.** The skip row asserts the cap the warning names; M4
inverts the expected number, so a suite whose message assertion reads a constant rather than the
engine's output cannot pass both.

⚠ **2026-12 RULING: THE CAP IS A HEURISTIC, NOT A FIREWALL.** Evidence over `max_bytes` skips the
oracle atom with a consolidation warning and the verdict does not degrade for it; what still
BLOCKs is the outbound budget (M3), the privacy/cost boundary. M2 therefore asserts the skip
itself fires, not that anything blocks.

## Measured, at the committed tree

```
  RED         M1  judges a union just under the calibrated cap
  RED         M2  skips a union above the calibrated cap -- waived, warning-level, never BLOCKED
  RED         M3  keeps the cap BELOW the judge's state ceiling, so the cap is the binding rule
  RED         M4  skips a union above the calibrated cap -- waived, warning-level, never BLOCKED

4/4 mutations redden the case their row names
```

⚠ **THE MESSAGE IS PART OF THE EVIDENCE, NOT DECORATION.** The skip warning names the byte count and
the cap; the budget failure (when the judge ceiling binds) names both the policy budget and the
judge's own state budget. A reader can tell *which* limit fired. M2 and M3 are separate rows
because those are two distinct limits — the size heuristic, which warns, and the outbound budget,
which blocks — and the messages must not conflate them.
