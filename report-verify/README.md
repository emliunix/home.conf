# report-verify — design inputs

Status: **design discussion**. No implementation, no agreed design yet. This folder collects
the inputs to that discussion; nothing here is a decision.

- [01-owner-sketch.md](01-owner-sketch.md) — the owner's original pipeline idea, verbatim, with
  provenance (antigravity session, 2026-11-27; that session died on API errors after
  reconnaissance only).
- [02-brainstorm.md](02-brainstorm.md) — first evaluation: the extraction/judgment seam, three
  candidate architectures, the circularity risk, per-check assessment, how to evaluate the
  verifier itself.
- [03-industry-patterns.md](03-industry-patterns.md) — Microsoft patterns consulted
  (TypeAgent, TypeChat, Agent Framework pipeline, Azure orchestration patterns) and what each
  implies for report-verify.
- [04-doc-verify-inputs.md](04-doc-verify-inputs.md) — the pieces of this repo's doc-verify
  architecture that report-verify should reuse or consciously diverge from.

Open questions are listed at the end of 02; the design is not frozen while they stand.
