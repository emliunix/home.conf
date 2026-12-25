// Task #196: the migrated v2 item caps must be calibrated for the v2 EVIDENCE SHAPE.
//
// 2026-12 ruling: the oracle cap is a size heuristic, not a firewall. Evidence over the cap is
// SKIPPED with a consolidation warning and the verdict does not degrade for the skipped atom --
// the documented response is deduplication first, a per-document cap override second. What
// still BLOCKs is the outbound budget of `partitionBatches` (policy max_evidence_bytes / the
// judge's state ceiling), which is the privacy/cost boundary, not the size heuristic.
//
// WHY THIS CASE EXISTS. The v2 migration changed a `combined` item's evidence from v1's OWN prose
// (`ownSegments`; `rubric.ts` never read the declared `source`) to the FULL SECTION SUBTREE
// (`core.present/3` -> `unionEvidence` -> `section.content`). The caps came across unchanged, so the
// same number now bounds a larger text: measured over the governed corpus, over-cap item-INSTANCES
// went 1 -> 8, and a one-line edit to `docs/modules/runtime/README.md` was BLOCKed by the staged hook
// (`18,562 B > 16,000`) -- a live commit blocker whose message named the ITEM, not the uncalibrated cap.
//
// This is the ENGINE half of a two-layer red. The consumer half lives in `agent-substrate` and
// asserts the live document emits no `above max_bytes` finding through the pinned CLI; this half
// proves the ENGINE behaviour the cap depends on -- that a union over the boundary judges under it
// and BLOCKs over it -- so a regression is caught where the rule lives, without the consumer's repo.
//
// ⚠⚠ THE RULE BELOW WAS DERIVED FROM THE LANDED ENGINE, NOT FROM THE CARD, and the first draft of
// this file got it wrong in a way worth recording. `runProgram` CATCHES `BlockedError` and turns it
// into `report.failure` with `verdict: "BLOCKED"` (index.ts:80-86) -- it does not throw. A case that
// awaited a throw therefore read `blocked: undefined` on a genuinely blocked run and would have
// "passed" its `toBeDefined()` only if the engine had changed. The assertions below read the REPORT,
// which is what a consumer reads.
//
// Two engine limits fire before any judge request, so both rows are judge-independent and offline:
//   oracles.ts:149  evidence > oracle.max_bytes            -> `above max_bytes <n>`
//   oracles.ts:313  evidence > min(policy.maxEvidenceBytes, stateTokenBudget) -> `above the effective budget of <n>`
// `stateTokenBudget` is compared against BYTES despite its name (oracles.ts:306), which is why the
// calibration cannot simply raise the item cap without bound.

import { describe, expect, it } from "vitest";

import { DOC_PATH, moduleText, scriptedJudge } from "../engine-helpers.js";
import { runProgram, type EngineReport } from "../../src/engine/index.js";

/** A section body of exactly `bytes` bytes, so the cap is exercised at a chosen boundary. */
function bodyOf(bytes: number): string {
  const lead = "The section states the contract and its invariants. ";
  const filler = "x";
  return lead + filler.repeat(Math.max(0, bytes - lead.length - 1)) + "\n";
}

function documentWith(sectionBytes: number): string {
  return ["# Fixture", "", "## Problem statement", "", bodyOf(sectionBytes), ""].join("\n");
}

const CAP = 32_000;

/** An oracle whose evidence is the union over its present-set, with a chosen cap. */
const moduleYaml = (maxBytes: number): string =>
  moduleText(`oracles:
  problem_statement(D, L):
    ask: Does the design state one material problem?
    evidence: core.union(D, L)
    threshold: 0
    max_bytes: ${String(maxBytes)}
constraints:
  statements:
    forall: core.meta(D, kind, design), present(D, ['problem-statement'], P)
    require: problem_statement(D, P)
    severity: error
    population: nonempty
    profiles: [promotion]
    message: "{D} has no 'problem-statement' section"
`);

type Outcome = { report: EngineReport; failure: string | undefined; evidenceBytes: number };

async function run(markdown: string, maxBytes: number, policyCap = 48_000): Promise<Outcome> {
  const { backend, requests } = scriptedJudge(() => ({ value: "holds" }));
  const report = await runProgram({
    moduleYaml: moduleYaml(maxBytes),
    documents: [{ path: DOC_PATH, markdown, meta: { kind: "design" } }],
    backend,
    model: "jev-test",
    policy: { maxEvidenceBytes: policyCap, forbiddenLiterals: [] },
  });
  const state = (requests[0]?.state as { evidence?: Record<string, { text: string }> } | undefined)?.evidence ?? {};
  return { report, failure: report.failure?.message, evidenceBytes: Buffer.byteLength(Object.values(state)[0]?.text ?? "", "utf8") };
}

describe("the v2 item cap bounds the rendered union evidence (#196)", () => {
  it("judges a union just under the calibrated cap", async () => {
    // The observed governed maximum is 30,928 B (`design/124`), so a 30,000-byte section must be
    // JUDGED under the uniform 32,000 cap. This is the row the inherited 16,000 cap failed.
    const { report, failure, evidenceBytes } = await run(documentWith(30_000), CAP);
    expect(failure, failure).toBeUndefined();
    expect(report.verdict).not.toBe("BLOCKED");
    expect(report.requests.length).toBeGreaterThan(0);
    expect(evidenceBytes).toBeGreaterThan(29_000);
  });

  it("skips a union above the calibrated cap -- waived, warning-level, never BLOCKED", async () => {
    const { report, failure, evidenceBytes } = await run(documentWith(33_000), CAP);
    expect(failure).toBeUndefined();
    expect(report.verdict).not.toBe("BLOCKED");
    expect(report.verdict).not.toBe("NO-GO");
    expect(report.oracleSkips).toHaveLength(1);
    expect(report.oracleSkips[0]?.bytes).toBeGreaterThan(CAP);
    expect(report.oracleSkips[0]?.reason).toContain("above the oracle cap of 32000");
    const constraint = report.constraints.find((entry) => entry.id === "statements");
    expect(constraint?.waived).toBe(true);
    expect(report.coverage.complete).toBe(true);
    expect(report.requests).toHaveLength(0);
    expect(evidenceBytes).toBe(0);
  });

  it("keeps other demands verifying normally when one atom is over cap", async () => {
    // The skip is per-atom, not per-round: the pre-skip BLOCKED error aborted the whole round, so
    // every sibling atom went unasked. Now the round continues and the verdict cannot degrade
    // for the skip alone.
    const { report } = await run(documentWith(30_000), 16_000);
    expect(report.verdict).not.toBe("BLOCKED");
    expect(report.verdict).not.toBe("NEEDS-REVIEW");
    expect(report.oracleSkips).toHaveLength(1);
    expect(report.oracleSkips[0]?.reason).toContain("above the oracle cap of 16000");
  });

  it("a per-document cap override replaces the oracle cap, so the atom is judged again", async () => {
    // Precedence: companion verification.max_oracle_evidence_bytes over the module's max_bytes.
    const { backend, requests } = scriptedJudge(() => ({ value: "holds" }));
    const report = await runProgram({
      moduleYaml: moduleYaml(CAP),
      documents: [{ path: DOC_PATH, markdown: documentWith(30_000), meta: { kind: "design" }, maxOracleEvidenceBytes: 33_000 }],
      backend,
      model: "jev-test",
      policy: { maxEvidenceBytes: 48_000, forbiddenLiterals: [] },
    });
    expect(report.oracleSkips).toHaveLength(0);
    expect(report.verdict).toBe("PASS");
    expect(requests.length).toBeGreaterThan(0);
  });

  it("an override BELOW the oracle cap applies too: replacement, not a ceiling", async () => {
    // The rule is "companion wins": a document author who lowers the cap still gets the skip
    // semantics. Min/max layering would make the override meaningless upward.
    const { report } = await run(documentWith(30_000), CAP);
    expect(report.oracleSkips).toHaveLength(0);
    const lowered = await runProgram({
      moduleYaml: moduleYaml(CAP),
      documents: [{ path: DOC_PATH, markdown: documentWith(30_000), meta: { kind: "design" }, maxOracleEvidenceBytes: 16_000 }],
      backend: scriptedJudge(() => ({ value: "holds" })).backend,
      model: "jev-test",
      policy: { maxEvidenceBytes: 48_000, forbiddenLiterals: [] },
    });
    expect(lowered.oracleSkips).toHaveLength(1);
  });

  it("keeps the cap BELOW the judge's state ceiling, so the cap is the binding rule", async () => {
    // ⚠⚠ THE BOUNDARY THE CARD REQUIRES RECORDED. The engine also compares the rendered state against
    // `min(policy.maxEvidenceBytes, stateTokenBudget)` and reports the tighter one. The cap must sit
    // at or below that ceiling, or a section can clear the item cap (or its skip) and still hit the
    // outbound budget -- the privacy/cost firewall that DOES hard-fail. Raising the item cap to
    // 48,000 here therefore exercises the budget, not the cap: the same 33,000-byte section is under
    // the oracle cap yet blocks, and the message names the state budget. That is why the calibration
    // is a CAP DERIVATION, not "raise the number".
    const { report, failure } = await run(documentWith(33_000), 48_000, 48_000);
    expect(report.verdict).toBe("BLOCKED");
    expect(failure).toContain("above the effective budget of 32000");
    expect(failure).toContain("state budget 32000");
  });
});
