# 03 — Industry patterns: Microsoft typed agent pipelines

Consulted 2026-11-27. Sources at the end. These are inputs to the design, not endorsements.

## TypeAgent — three principles

Microsoft's TypeAgent explores a personal-agent architecture built on structured prompting.
Three stated principles, each directly relevant:

1. **Distill models into logical structures.** Replace model calls with patterns where
   possible; build ontologies from text. → For report-verify: deterministic mining and caching
   first, model calls only where judgment is irreducible.
2. **Use structure to control information density.** Discrete categories with dense
   descriptions; tight semantic structures fit the attention budget. → The context ledger is
   exactly this: a tight structure (term, kind, occurrence, provided context) instead of a
   prose review.
3. **Use structure to enable collaboration.** *Humans decide how to disambiguate action
   requests*; quality models, advantage models, language models, humans and programs each take
   the role they are good at. → Supports the human ledger checkpoint and the split of labor in
   architecture C (LLM extracts, JEV judges, human arbitrates).

TypeAgent's own caveat is also worth keeping: an agent's validity depends on how well its
schema represents intents and responses for its domain — the term/context schema is where this
design lives or dies.

## TypeChat — schema engineering, validation, repair

TypeChat "replaces prompt engineering with schema engineering":

1. Construct the prompt from types (discriminated unions for intent categories; a meta-schema
   can route to sub-schemas).
2. **Validate the response against the schema; on failure, repair through further model
   interaction.**
3. Summarize the validated instance succinctly *without* a model, for user confirmation.

→ Mapping: the extraction stage should be a typed schema (term kind as a discriminated union:
domain | ephemeral | common), with validation + repair, and the ledger rendered mechanically
for confirmation. JEV's typed questions already give this shape on the judgment side; TypeChat
is the reference for the extraction side.

## Agent Framework — layered pipeline

`ChatClientAgent` processes a request through layers:

- **Agent middleware** — decorators (`.Use()`) wrapping the whole run: logging, validation,
  transformation; can short-circuit.
- **Context layer** — a history provider plus a list of **context providers** that inject
  memories, retrieved documents, dynamic instructions before each model call; each provider's
  output feeds the next.
- **Chat client layer** — the LLM client, itself decoratable (function calling, structured
  outputs, telemetry).

Notable: core streaming and persistence **gates** extend the middleware boundary so output
isn't released or stored before the applicable verdict permits it.

→ Mapping: "reader baseline injection" is a *context provider*, not a prompt edit — a
pluggable stage with its own interface. The outbound policy and the verdict gating (no report
released before verdict) are middleware, not checks. This keeps the pipeline stages themselves
pure: typed input → typed output.

## Azure orchestration patterns — which shape fits

From the Azure Architecture Center catalog:

- **Sequential orchestration** (a.k.a. *pipeline*, *prompt chaining*): agents chained in a
  predefined linear order, each stage a specialized transformation over the previous stage's
  complete output; the next agent is chosen deterministically by the workflow, never by an
  agent. → This is report-verify's spine: mine → extract → ledger → evaluate → report. The
  doc's own example is document processing (contract generation through four specialized
  stages).
- **Concurrent orchestration** (fan-out/fan-in): independent agents analyze the same input;
  aggregation can be majority vote for classification or weighted merging for scores. → The
  evaluation stage's checks (density, ambiguity, organization) are independent of each other
  and can fan out over the same ledger + report; JEV's batched questions give the same effect
  within one call.
- **Group chat / maker-checker loop**: a maker proposes, a checker evaluates against *defined
  criteria* and pushes back with specific feedback, capped iterations, escalation to a human
  when the cap is hit. → This is the repair/rewrite loop if report-verify ever feeds back into
  report authoring; requires crisp acceptance criteria per check, which the seeded fixtures
  must supply. Not needed for v1 verification-only scope.
- The catalog's overarching advice: **use the lowest level of complexity that reliably meets
  the requirements**; orchestration adds coordination overhead, latency and cost. → Argues for
  one deterministic spine + one judge, not a multi-agent council.

## Sources

- [microsoft/TypeAgent README](https://github.com/microsoft/TypeAgent)
- [TypeAgent introduction](https://microsoft.github.io/TypeAgent/)
- [microsoft/TypeChat README](https://github.com/microsoft/TypeChat)
- [Agent pipeline architecture — Microsoft Agent Framework](https://learn.microsoft.com/en-us/agent-framework/concepts/agents/agent-pipeline)
- [AI agent orchestration patterns — Azure Architecture Center](https://learn.microsoft.com/en-us/azure/architecture/ai-ml/guide/ai-agent-design-patterns)
