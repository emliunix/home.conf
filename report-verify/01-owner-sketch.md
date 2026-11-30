# 01 — Owner sketch (verbatim)

Source: antigravity session `09b776b8-2fa7-4e97-8f47-64058ab99d05`, last substantive user
message, 2026-11-27. The session had just discussed `/poteto-help` (pstack) and why language is
hard to comprehend for lack of context. The session then did reconnaissance only (read pstack
skills `unslop`, `sharpen`, `principle-minimize-reader-load`, `in-your-own-words`,
`principle-model-the-domain`, `create-verification-skill`; the notes vault's doc-verify config;
this repo's doc-verify docs, report-style, reading-aid) before dying on upstream API errors.
No artifacts were produced there.

> So I think it's more like a pipeline report processing. cause it's hard to rely on ai to give
> you context that you happen to need to know.
>
> So I think combined, the typed agent pipeline plus jev, we can validate the contextual
> completeness of a report file.
>
> Say, for the raw input, we execute:
> 1. extraction of domain knowledge words
> 2. extraction of ephemeral concepts like temporary named items
> 3. the provided context, that's the point-at-time user should already know context
> 4. with those as context to evaluate
> 5. is the phrasing concise and rich of information or garbage
> 6. is the phrasing naming something ambiguously or unclearly
> 7. is the content well organized, so like specifics are grouped with intension of changes or
>    features
> 8. that's commonly the case where structure conveys deep understanding

## Reading of the terms

- **typed agent pipeline** — in the owner's notes this phrase sits next to TypeSafe's System
  One material (typed steps, typed questions); the Microsoft patterns in 03 are the industry
  reference points for the same idea.
- **jev** — TypeSafe's JEV judge. In this repo reachable as `createJevJudgeBackend` from
  `deepclause-sdk`: typed questions (`choose` / `rate` / `verify` / `probability`) over an
  explicit state, calibrated probabilities, confidence, batching. doc-verify already runs it in
  production (`doc-verify/src/judge.ts`).
- **report file** — a single Markdown report as raw input (not a doc-verify configured
  document with a contract). Typical targets: agent-written status/review/research reports.
