// Design 14 (P-language-04): list-item hierarchy, tag grammar, checkboxes, item links,
// type-theoretic constraints with exact line reporting, item-scoped evidence extractors,
// oracle cache & multi-item span isolation, demand-gated grounding, and kernel sandbox.

import { describe, expect, it } from "vitest";

import { checkDocuments } from "../../src/checker.js";
import {
  documentFacts,
  itemBodyEvidence,
  itemOwnEvidence,
  itemUnionEvidence,
} from "../../src/engine/facts.js";
import {
  compileModule,
  itemUsage,
  memoryOracleCache,
  ModuleError,
  runProgram,
} from "../../src/engine/index.js";
import { writeTerm } from "../../src/engine/terms.js";
import { moduleText, run, scriptedJudge } from "../engine-helpers.js";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import os from "node:os";
import path from "node:path";

async function compileIssues(body: string): Promise<string> {
  try {
    await compileModule(moduleText(body));
  } catch (error) {
    if (error instanceof ModuleError) {
      return error.issues.join("\n");
    }
    throw error;
  }
  return "";
}

function factsOf(markdown: string, prefix?: string): string[] {
  const all = documentFacts({ path: "notes/sample.md", markdown }).facts.map(writeTerm);
  return prefix === undefined ? all : all.filter((fact) => fact.startsWith(prefix));
}

describe("list-item hierarchy, multi-list numbering, and frontmatter isolation", () => {
  it("extracts nested unordered/ordered trees across preamble and multiple sections", () => {
    const markdown = [
      "- preamble item",
      "",
      "# Journal",
      "",
      "## Decisions",
      "",
      "- first root",
      "  - child one",
      "    1. grandchild ordered",
      "  - child two",
      "",
      "Paragraph separating two lists in the same section.",
      "",
      "1. second list root",
      "   > quoted context",
      "   > - nested inside blockquote",
      "",
      "## Notes",
      "",
      "* star root",
    ].join("\n");

    const doc = documentFacts({ path: "notes/sample.md", markdown });
    expect(doc.items.map((item) => ({
      id: item.id,
      section: item.section,
      parent: item.parent,
      depth: item.depth,
      order: item.order,
      line: item.startLine,
    }))).toEqual([
      { id: "@preamble#1", section: "@preamble", parent: "root", depth: 1, order: 1, line: 1 },
      { id: "decisions#1", section: "decisions", parent: "root", depth: 1, order: 2, line: 7 },
      { id: "decisions#1.1", section: "decisions", parent: "decisions#1", depth: 2, order: 3, line: 8 },
      { id: "decisions#1.1.1", section: "decisions", parent: "decisions#1.1", depth: 3, order: 4, line: 9 },
      { id: "decisions#1.2", section: "decisions", parent: "decisions#1", depth: 2, order: 5, line: 10 },
      { id: "decisions#2", section: "decisions", parent: "root", depth: 1, order: 6, line: 14 },
      { id: "decisions#2.1", section: "decisions", parent: "decisions#2", depth: 2, order: 7, line: 16 },
      { id: "notes#1", section: "notes", parent: "root", depth: 1, order: 8, line: 20 },
    ]);

    const children = doc.facts.map(writeTerm).filter((fact) => fact.startsWith("'core::item_child'("));
    expect(children).toEqual([
      "'core::item_child'('notes/sample.md','decisions#1','decisions#1.1')",
      "'core::item_child'('notes/sample.md','decisions#1.1','decisions#1.1.1')",
      "'core::item_child'('notes/sample.md','decisions#1','decisions#1.2')",
      "'core::item_child'('notes/sample.md','decisions#2','decisions#2.1')",
    ]);

    const descendants = doc.facts.map(writeTerm).filter((fact) => fact.startsWith("'core::item_descendant'("));
    expect(descendants).toEqual([
      "'core::item_descendant'('notes/sample.md','decisions#1','decisions#1.1')",
      "'core::item_descendant'('notes/sample.md','decisions#1.1','decisions#1.1.1')",
      "'core::item_descendant'('notes/sample.md','decisions#1','decisions#1.1.1')",
      "'core::item_descendant'('notes/sample.md','decisions#1','decisions#1.2')",
      "'core::item_descendant'('notes/sample.md','decisions#2','decisions#2.1')",
    ]);
  });

  it("ignores YAML frontmatter sequences and fenced code blocks", () => {
    const markdown = [
      "---",
      "title: Daily",
      "tags:",
      "  - daily",
      "  - work",
      "---",
      "",
      "# Daily",
      "",
      "```markdown",
      "- not a real item #fake",
      "```",
      "",
      "- real item #valid",
    ].join("\n");

    const doc = documentFacts({ path: "notes/daily.md", markdown });
    expect(doc.items.map((item) => ({ id: item.id, line: item.startLine, tags: item.tags }))).toEqual([
      { id: "daily#1", line: 14, tags: ["valid"] },
    ]);
  });
});

describe("tag extraction grammar and non-leakage", () => {
  it("normalizes valid tags, supports CJK/punctuation boundaries, and rejects markdown traps", () => {
    const markdown = [
      "# #HeadingNotTag",
      "",
      "## Matrix",
      "",
      "- #Decision (#area/sub, #Q1/2026) **#Bold** #decision #feed #open. #cjk。 #scoped/tag: note",
      "- traps: foo#bar C# https://example.com/#frag https://example.com/?#frag file.md#sec &#123; ##heading",
      "- more traps: #42 #000 #-a #/a #area/ #foo#bar #v1.2 #key:val #fff #FFF #a1b2c3 #deadbeef",
      "- code/html/links: `#code-tag` <span>#html-tag</span> #after-span [issue #42](https://example.com#frag) [#link-tag](doc.md#sec)",
      "- unclosed angle placeholder: Work item - <topic> #open",
      "- wikilinks: [[#heading]] [[Page|#alias-tag]] ![[Note#sec]] and real #kept",
      "- parent #decision",
      "  - child #evidence",
    ].join("\n");

    const doc = documentFacts({ path: "notes/tags.md", markdown });
    const byId = new Map(doc.items.map((item) => [item.id, item.tags]));
    expect(byId.get("matrix#1")).toEqual(["decision", "area/sub", "q1/2026", "bold", "feed", "open", "cjk", "scoped/tag"]);
    expect(byId.get("matrix#2")).toEqual([]);
    expect(byId.get("matrix#3")).toEqual([]);
    expect(byId.get("matrix#4")).toEqual(["after-span"]);
    expect(byId.get("matrix#5")).toEqual(["open"]);
    expect(byId.get("matrix#6")).toEqual(["kept"]);
    expect(byId.get("matrix#7")).toEqual(["decision"]);
    expect(byId.get("matrix#7.1")).toEqual(["evidence"]);
  });

  it("ignores fenced code blocks inside list items", () => {
    const markdown = [
      "## Code",
      "",
      "- item with fence #real",
      "",
      "  ```",
      "  #not-a-tag",
      "  ```",
    ].join("\n");

    const doc = documentFacts({ path: "notes/code.md", markdown });
    expect(doc.items[0]?.tags).toEqual(["real"]);
  });
});

describe("checkboxes, item_text, and item_link extraction", () => {
  it("classifies checkbox states, strips prefix from item_text, and leaves plain bullets without item_checkbox", () => {
    const markdown = [
      "## Tasks",
      "",
      "- [ ] open task with `code` and [label](https://example.com)",
      "- [x] done lower",
      "- [X] done upper",
      "- [/] in progress",
      "- [-] cancelled task",
      "- [ ]",
      "- [ ] [linked-first](nowledgemem://note/1)",
      "- plain bullet [not-a-box] [[Page]]",
      "- `[ ]` code span is not a checkbox",
      "- [ ]`foo` spaceless inline code is not a checkbox",
      "- [x]**bold** spaceless strong is not a checkbox",
      "-",
      "- parent text\x1d\x1e\x1f  with\tspaces",
      "  - nested child text must not leak",
    ].join("\n");

    const doc = documentFacts({ path: "notes/tasks.md", markdown });
    const byId = new Map(doc.items.map((item) => [item.id, item]));

    expect(byId.get("tasks#1")?.checkbox).toBe("unchecked");
    expect(byId.get("tasks#1")?.text).toBe("open task with code and label");
    expect(byId.get("tasks#2")?.checkbox).toBe("checked");
    expect(byId.get("tasks#3")?.checkbox).toBe("checked");
    expect(byId.get("tasks#4")?.checkbox).toBe("in_progress");
    expect(byId.get("tasks#5")?.checkbox).toBe("cancelled");
    expect(byId.get("tasks#6")?.checkbox).toBe("unchecked");
    expect(byId.get("tasks#6")?.text).toBe("");
    expect(byId.get("tasks#7")?.checkbox).toBe("unchecked");
    expect(byId.get("tasks#7")?.text).toBe("linked-first");
    expect(byId.get("tasks#8")?.checkbox).toBeUndefined();
    expect(byId.get("tasks#9")?.checkbox).toBeUndefined();
    expect(byId.get("tasks#9")?.text).toBe("[ ] code span is not a checkbox");
    expect(byId.get("tasks#10")?.checkbox).toBeUndefined();
    expect(byId.get("tasks#10")?.text).toBe("[ ]foo spaceless inline code is not a checkbox");
    expect(byId.get("tasks#11")?.checkbox).toBeUndefined();
    expect(byId.get("tasks#11")?.text).toBe("[x]bold spaceless strong is not a checkbox");
    expect(byId.get("tasks#12")?.checkbox).toBeUndefined();
    expect(byId.get("tasks#12")?.text).toBe("");
    expect(byId.get("tasks#13")?.text).toBe("parent text with spaces");

    const cbFacts = factsOf(markdown, "'core::item_checkbox'(");
    expect(cbFacts).toEqual([
      "'core::item_checkbox'('notes/sample.md','tasks#1',unchecked)",
      "'core::item_checkbox'('notes/sample.md','tasks#2',checked)",
      "'core::item_checkbox'('notes/sample.md','tasks#3',checked)",
      "'core::item_checkbox'('notes/sample.md','tasks#4',in_progress)",
      "'core::item_checkbox'('notes/sample.md','tasks#5',cancelled)",
      "'core::item_checkbox'('notes/sample.md','tasks#6',unchecked)",
      "'core::item_checkbox'('notes/sample.md','tasks#7',unchecked)",
    ]);
  });

  it("extracts custom URI schemes, standard links, and wikilinks without leaking from children or embeds", () => {
    const markdown = [
      "## Links",
      "",
      "- [mem](nowledgemem://note/abc) [chat](lody://sess/1) [web](HTTPS://example.com/a#b) [mail](mailto:a@b.com)",
      "- [frag](#local) [proto](//cdn.example.com/x) [rel](../other.md) <https://auto.example.com>",
      "- [[Design Note]] [[Design Note|Alias]] ![[Embedded]] `[skip](https://no.example.com)` bare https://bare.example.com",
      "- parent without links",
      "  - child with [mem](nowledgemem://note/child)",
    ].join("\n");

    const doc = documentFacts({ path: "notes/links.md", markdown });
    const byId = new Map(doc.items.map((item) => [item.id, item.links]));

    expect(byId.get("links#1")).toEqual([
      { scheme: "nowledgemem", target: "nowledgemem://note/abc" },
      { scheme: "lody", target: "lody://sess/1" },
      { scheme: "https", target: "HTTPS://example.com/a#b" },
      { scheme: "mailto", target: "mailto:a@b.com" },
    ]);
    expect(byId.get("links#2")).toEqual([
      { scheme: "fragment", target: "#local" },
      { scheme: "protocol_relative", target: "//cdn.example.com/x" },
      { scheme: "relative", target: "../other.md" },
      { scheme: "https", target: "https://auto.example.com" },
    ]);
    // Deduplicates [[Design Note]] and [[Design Note|Alias]], skips ![[Embedded]], inline code, and bare URLs
    expect(byId.get("links#3")).toEqual([
      { scheme: "wikilink", target: "Design Note" },
    ]);
    expect(byId.get("links#4")).toEqual([]);
    expect(byId.get("links#4.1")).toEqual([
      { scheme: "nowledgemem", target: "nowledgemem://note/child" },
    ]);
  });

  it("preserves existing core.ref/4 behavior unchanged", () => {
    const markdown = [
      "# Doc",
      "",
      "## Body",
      "",
      "- See [guide](docs/guide.md) and `src/app.ts` #decision",
    ].join("\n");

    const withItems = documentFacts({ path: "notes/a.md", markdown }, { includeItems: true })
      .facts.map(writeTerm).filter((f) => f.startsWith("'core::ref'("));
    const withoutItems = documentFacts({ path: "notes/a.md", markdown }, { includeItems: false })
      .facts.map(writeTerm).filter((f) => f.startsWith("'core::ref'("));
    expect(withItems).toEqual(withoutItems);
    expect(withItems).toEqual([
      "'core::ref'('notes/a.md',body,'docs/guide.md',link)",
      "'core::ref'('notes/a.md',body,'src/app.ts',path)",
    ]);
  });
});

describe("type-theoretic item constraints, cardinality, and exact line reporting", () => {
  const TYPE_MODULE = moduleText(`params:
  decision_child_types: [rationale, tradeoff, evidence, open]
rules:
  of_type(D, I, T): core.item_tag(D, I, T)
  allowed_decision_child(D, C): of_type(D, C, T), T in $decision_child_types
  subtree_has_nmem(D, Root): core.item_link(D, Root, nowledgemem, _)
  subtree_has_nmem(D, R): core.item_descendant(D, R, Desc), core.item_link(D, Desc, nowledgemem, _)
constraints:
  decision-requires-rationale:
    forall: core.item(D, _, I, _, Line), of_type(D, I, decision)
    require: core.item_child(D, I, C), of_type(D, C, rationale)
    severity: error
    line: Line
    message: "decision {I} on line {Line} needs a #rationale child"
  decision-children-closed:
    forall: core.item(D, _, P, _, _), of_type(D, P, decision), core.item_child(D, P, C), core.item(D, _, C, _, Line)
    require: allowed_decision_child(D, C)
    severity: error
    line: Line
    message: "child {C} on line {Line} under decision {P} has no allowed child type"
  no-nested-decision:
    forall: core.item(D, _, P, _, _), of_type(D, P, decision), core.item_child(D, P, C), core.item(D, _, C, _, Line)
    forbid: of_type(D, C, decision)
    severity: error
    line: Line
    message: "decision {C} on line {Line} cannot nest directly under decision {P}"
  claim-min-two-evidence:
    forall: core.item(D, _, I, _, Line), of_type(D, I, claim)
    require: count(C, (core.item_child(D, I, C), of_type(D, C, evidence)), N), N >= 2
    severity: error
    line: Line
    message: "claim {I} on line {Line} needs at least 2 #evidence children"
  action-has-checkbox:
    forall: core.item(D, _, I, _, Line), of_type(D, I, action)
    require: core.item_checkbox(D, I, _)
    severity: error
    line: Line
    message: "action {I} on line {Line} must have a checkbox"
  open-not-checked:
    forall: core.item(D, _, I, _, Line), of_type(D, I, open)
    forbid: core.item_checkbox(D, I, checked)
    severity: error
    line: Line
    message: "open item {I} on line {Line} cannot be checked"
  work-map-nmem:
    forall: core.item(D, 'work-map', Root, root, Line)
    require: subtree_has_nmem(D, Root)
    severity: error
    line: Line
    message: "work-map root {Root} on line {Line} needs a nowledgemem:// link in its subtree"
`);

  it("passes a well-typed document with zero judge calls", async () => {
    const markdown = [
      "# Notes",
      "",
      "## Work map",
      "",
      "- Topic A",
      "  - Key brief [mem](nowledgemem://note/1)",
      "",
      "## Decisions",
      "",
      "- #decision Keep remark-parse without remark-gfm",
      "  - #rationale Zero new dependencies and no GFM side-effects",
      "  - #tradeoff Checkbox prefix parsed manually",
      "- #claim Grounding stays zero-cost for non-item modules",
      "  - #evidence Demand gating skips AST walk",
      "  - #evidence Existing suite passes unchanged",
      "- [ ] #action Wire daily.yaml rules",
      "- [ ] #open Decide wikilink alias policy",
    ].join("\n");

    const { backend, requests } = scriptedJudge(() => ({ value: "holds" }));
    const report = await run(TYPE_MODULE, backend, { markdown });
    expect(report.verdict).toBe("PASS");
    expect(requests).toHaveLength(0);
  });

  it("pinpoints exact bullet lines for every type, cardinality, and subtree violation", async () => {
    const markdown = [
      "# Notes",
      "",
      "## Work map",
      "",
      "- Topic without memory link",
      "",
      "## Decisions",
      "",
      "- #decision Missing rationale",
      "  - untyped stray child",
      "  - #decision #rationale nested decision",
      "- #claim Only one evidence",
      "  - #evidence Single support",
      "- #action Missing checkbox",
      "- [x] #open Checked while open",
    ].join("\n");

    const { backend } = scriptedJudge(() => ({ value: "holds" }));
    const report = await run(TYPE_MODULE, backend, { markdown });
    expect(report.verdict).toBe("NO-GO");

    const violatedLine = (id: string) =>
      report.constraints.find((c) => c.id === id)?.bindings.filter((b) => b.status === "violated").map((b) => b.line);

    expect(violatedLine("work-map-nmem")).toEqual([5]);
    expect(violatedLine("decision-children-closed")).toEqual([10]);
    expect(violatedLine("no-nested-decision")).toEqual([11]);
    expect(violatedLine("claim-min-two-evidence")).toEqual([12]);
    expect(violatedLine("action-has-checkbox")).toEqual([14]);
    expect(violatedLine("open-not-checked")).toEqual([15]);
  });
});

describe("item evidence extractors, cache reuse, and multi-item spans", () => {
  it("extracts item_own, item_body, and item_union cleanly with deduplication and empty-list refusal", async () => {
    const markdown = [
      "## Claims",
      "",
      "- #claim First claim",
      "  - #evidence First proof",
      "- #claim Second claim",
      "  > quoted note",
      "  > - #evidence Quoted child",
    ].join("\n");

    const doc = documentFacts({ path: "notes/claims.md", markdown });

    const own1 = itemOwnEvidence(doc, "claims#1");
    expect(own1).toEqual({
      sections: ["claims"],
      text: "- #claim First claim",
      pieces: [{ id: "claims#1", startLine: 3, offset: 0, text: "- #claim First claim" }],
    });

    const body1 = itemBodyEvidence(doc, "claims#1");
    expect(body1?.text).toBe("- #claim First claim\n  - #evidence First proof");
    expect(body1?.pieces[0]?.startLine).toBe(3);

    // item_own stops before nested list even inside a blockquote
    const own2 = itemOwnEvidence(doc, "claims#2");
    expect(own2?.text).not.toContain("#evidence Quoted child");
    expect(own2?.text).toContain("quoted note");

    // item_union drops descendant when ancestor is listed, preserves item_order
    const union = itemUnionEvidence(doc, ["claims#2", "claims#1.1", "claims#1"]);
    expect(union?.pieces.map((p) => p.id)).toEqual(["claims#1", "claims#2"]);
    expect(union?.sections).toEqual(["claims"]);
    expect(union?.text).toBe(`${body1?.text}\n${itemBodyEvidence(doc, "claims#2")?.text}`);

    expect(itemOwnEvidence(doc, "claims#99")).toBeUndefined();
    expect(itemBodyEvidence(doc, "claims#99")).toBeUndefined();
    expect(itemUnionEvidence(doc, [])).toBeUndefined();
    expect(itemUnionEvidence(doc, ["claims#1", "claims#99"])).toBeUndefined();

    // Static refusal of literal empty list in core.item_union
    const emptyUnionError = await compileIssues(`oracles:
  check_items(D, L):
    ask: Do these items agree?
    evidence: core.item_union(D, L)
constraints:
  bad:
    forall: core.section(D, _, _)
    require: check_items(D, [])
    severity: error
`);
    expect(emptyUnionError).toMatch(/empty item list; core\.item_union over no items would bind no evidence/);
  });

  it("reports item-specific unasked leaf when an item ID does not exist", async () => {
    const program = moduleText(`oracles:
  check_item(D, I):
    ask: Is this item sound?
    evidence: core.item_body(D, I)
constraints:
  missing-item:
    forall: core.section(D, _, _)
    require: check_item(D, 'no-such#1')
    severity: error
`);
    const { backend, requests } = scriptedJudge(() => ({ value: "holds" }));
    const report = await run(program, backend, { markdown: "# Doc\n\n## Sec\n\nBody.\n" });
    expect(requests).toHaveLength(0);
    expect(report.oracles[0]?.key).toBe("-");
    expect(report.oracles[0]?.finding).toBe("its evidence names an item the document does not have");
  });

  it("reuses main oracle cache when inserting a sibling bullet shifts an unchanged item's ID", async () => {
    const program = moduleText(`oracles:
  claim_supported(D, I):
    ask: Do the nested #evidence items support this #claim?
    evidence: core.item_body(D, I)
    threshold: 0.5
constraints:
  supported:
    forall: core.item(D, _, I, _, Line), core.item_tag(D, I, claim)
    require: claim_supported(D, I)
    severity: error
    line: Line
`);
    const cache = memoryOracleCache();
    const { backend, requests } = scriptedJudge(() => ({ value: "holds" }));

    const before = "# Notes\n\n## Claims\n\n- #claim Water boils at 100C\n  - #evidence Measured at 1 atm\n";
    const first = await run(program, backend, { markdown: before, cache });
    expect(first.verdict).toBe("PASS");
    expect(requests).toHaveLength(1);
    expect(first.oracles[0]?.cacheHit).toBe(false);

    // Insert a non-claim sibling above: shifts claims#1 -> claims#2 with identical item_body text
    const after = "# Notes\n\n## Claims\n\n- Unrelated note\n- #claim Water boils at 100C\n  - #evidence Measured at 1 atm\n";
    const second = await run(program, backend, { markdown: after, cache });
    expect(second.verdict).toBe("PASS");
    expect(requests).toHaveLength(1);
    expect(second.oracles[0]?.atom).toContain("claims#2");
    expect(second.oracles[0]?.cacheHit).toBe(true);
  });

  it("isolates finding spans for multiple failing items in the same section (ask and choose oracles)", async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), "dv-item-spans-"));
    try {
      execFileSync("git", ["init", "-q"], { cwd: dir });
      writeFileSync(path.join(dir, ".doc-verify.yaml"), [
        "schema_version: 1",
        "kind: document-verification",
        "documents:",
        "  - pattern: 'notes/*.md'",
        "    artifact_kind: note",
        "    modules: ['mod.yaml']",
        "judge:",
        "  kind: jev",
        "  model: jev-test",
        "  client_sha256: ce983f8de97d5b30d527a7116f0c49ad3d17e098d2c3f17c9600041260c65dcb",
        "  attestation_max_age_seconds: 86400",
        "policy:",
        "  kind: semantic-boundary",
        "  version: 1",
        "  max_evidence_bytes: 24000",
        "  forbidden_literals: []",
      ].join("\n"));
      writeFileSync(path.join(dir, "mod.yaml"), [
        "schema_version: 2",
        "kind: verification-module",
        "module: spans",
        "oracles:",
        "  claim_supported(D, I):",
        "    ask: Does the evidence support this claim?",
        "    evidence: core.item_body(D, I)",
        "    threshold: 0.5",
        "  claim_grade(D, I, G):",
        "    choose: [strong, weak]",
        "    ask: Grade the claim support.",
        "    evidence: core.item_own(D, I)",
        "    threshold: 0.5",
        "constraints:",
        "  ask-supported:",
        "    forall: core.item(D, S, I, _, Line), core.item_tag(D, I, claim)",
        "    require: claim_supported(D, I)",
        "    severity: error",
        "    line: Line",
        "  choose-strong:",
        "    forall: core.item(D, S, I, _, Line), core.item_tag(D, I, claim)",
        "    require: claim_grade(D, I, strong)",
        "    severity: error",
        "    line: Line",
      ].join("\n"));
      execFileSync("mkdir", ["-p", path.join(dir, "notes")]);
      writeFileSync(path.join(dir, "notes/claims.md"), [
        "# Notes",
        "",
        "## Claims",
        "",
        "- #claim First bad claim.",
        "  - #evidence First weak evidence.",
        "- #claim Second bad claim.",
        "  - #evidence Second weak evidence.",
      ].join("\n"));

      const { backend } = scriptedJudge((q) => {
        if (q.instruction.includes("Which sentence decides it?")) {
          return { value: "s0" };
        }
        if (q.options.includes("strong")) {
          // First claim gets `unknown` (non-passing choose with span), second gets `weak` (certain miss, must not borrow claim 1's span)
          return { value: q.text.includes("First") ? "unknown" : "weak" };
        }
        return { value: "fails" };
      });

      const report = await checkDocuments({
        root: dir,
        mode: { kind: "all" },
        profile: "promotion",
        backend,
        cache: "off",
      });
      const findings = report.artifacts[0]?.findings ?? [];
      const askFindings = findings.filter((f) => f.ruleId === "module.ask-supported").sort((a, b) => a.line - b.line);
      expect(askFindings).toHaveLength(2);
      expect(askFindings[0]?.line).toBe(5);
      expect(askFindings[0]?.span?.startLine).toBe(5);
      expect(askFindings[0]?.span?.quote).toContain("First bad claim");
      expect(askFindings[1]?.line).toBe(7);
      expect(askFindings[1]?.span?.startLine).toBe(7);
      expect(askFindings[1]?.span?.quote).toContain("Second bad claim");

      // Choose oracle findings isolate spans by missing atom: unknown keeps its own item span, weak never borrows another item's span
      const chooseFindings = findings.filter((f) => f.ruleId === "module.choose-strong").sort((a, b) => a.line - b.line);
      expect(chooseFindings).toHaveLength(2);
      expect(chooseFindings[0]?.line).toBe(5);
      expect(chooseFindings[0]?.span?.startLine).toBe(5);
      expect(chooseFindings[0]?.span?.quote).toContain("First bad claim");
      expect(chooseFindings[1]?.line).toBe(7);
      expect(chooseFindings[1]?.span).toBeUndefined();
      expect(chooseFindings[1]?.basis?.some((b) => b.includes("answered weak"))).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("evaluates core.item_union through runProgram and deduplicates ancestor+child items", async () => {
    const program = moduleText(`oracles:
  pair_consistent(D, L):
    ask: Do these items agree?
    evidence: core.item_union(D, L)
    threshold: 0.5
constraints:
  check-pair:
    forall: core.section(D, claims, _)
    require: pair_consistent(D, ['claims#2', 'claims#1.1', 'claims#1'])
    severity: error
`);
    const seenTexts: string[] = [];
    const { backend } = scriptedJudge((q) => {
      seenTexts.push(q.text);
      return { value: "holds" };
    });
    const markdown = [
      "# Notes",
      "",
      "## Claims",
      "",
      "- #claim First",
      "  - #evidence Proof",
      "- #claim Second",
    ].join("\n");
    const report = await run(program, backend, { markdown });
    expect(report.verdict).toBe("PASS");
    expect(seenTexts).toEqual(["- #claim First\n  - #evidence Proof\n- #claim Second"]);
    expect(report.oracles[0]?.sections).toEqual(["claims"]);
  });
});

describe("demand-gated grounding and kernel sandbox registration", () => {
  it("skips item extraction completely when includeItems is false", () => {
    const markdown = "# Doc\n\n## Sec\n\n- [ ] #action item [link](https://example.com)\n  - #evidence child\n";
    const doc = documentFacts({ path: "notes/a.md", markdown }, { includeItems: false });
    expect(doc.items).toEqual([]);
    expect(doc.facts.map(writeTerm).some((fact) => fact.startsWith("'core::item"))).toBe(false);
  });

  it("gates item extraction and per-predicate fact forwarding on program demand", async () => {
    const nonItemProgram = await compileModule(moduleText(`constraints:
  has-sec:
    forall: core.section(D, S, _)
    require: core.depth(D, S, _)
    severity: error
`));
    expect(itemUsage(nonItemProgram)).toEqual({ includeItems: false, predicates: new Set() });

    const partialItemProgram = await compileModule(moduleText(`constraints:
  has-tag:
    forall: core.item(D, _, I, _, _)
    require: core.item_tag(D, I, decision)
    severity: error
`));
    expect(itemUsage(partialItemProgram)).toEqual({
      includeItems: true,
      predicates: new Set(["core::item", "core::item_tag"]),
    });

    const evidenceOnlyProgram = await compileModule(moduleText(`oracles:
  check_first(D, I):
    ask: Is this item sound?
    evidence: core.item_own(D, I)
    threshold: 0.5
constraints:
  first:
    forall: core.section(D, sec, _)
    require: check_first(D, 'sec#1')
    severity: error
`));
    expect(itemUsage(evidenceOnlyProgram)).toEqual({ includeItems: true, predicates: new Set() });

    // End-to-end runProgram on non-item and evidence-only item modules
    const { backend } = scriptedJudge(() => ({ value: "holds" }));
    const markdown = "# Doc\n\n## Sec\n\n- #decision Item one\n";
    const nonItemReport = await run(moduleText(`constraints:
  has-sec:
    forall: core.section(D, S, _)
    require: core.depth(D, S, _)
    severity: error
`), backend, { markdown });
    expect(nonItemReport.verdict).toBe("PASS");

    const evidenceOnlyReport = await run(moduleText(`oracles:
  check_first(D, I):
    ask: Is this item sound?
    evidence: core.item_own(D, I)
    threshold: 0.5
constraints:
  first:
    forall: core.section(D, sec, _)
    require: check_first(D, 'sec#1')
    severity: error
`), backend, { markdown });
    expect(evidenceOnlyReport.verdict).toBe("PASS");
    expect(evidenceOnlyReport.oracles[0]?.sections).toEqual(["sec"]);
  });

  it("evaluates all nine core.item* predicates under the kernel sandbox on both item-rich and item-free documents", async () => {
    const allNine = moduleText(`rules:
  any_item(D, I): core.item(D, _, I, _, _)
  deep_item(D, I): core.item_depth(D, I, Depth), Depth >= 1
  ordered_item(D, I): core.item_order(D, I, Ord), Ord >= 1
  tagged_item(D, I): core.item_tag(D, I, decision)
  text_item(D, I): core.item_text(D, I, T), matches(T, 'hello')
  checked_item(D, I): core.item_checkbox(D, I, checked)
  linked_item(D, I): core.item_link(D, I, nowledgemem, _)
  parent_item(D, P): core.item_child(D, P, _)
  ancestor_item(D, A): core.item_descendant(D, A, _)
constraints:
  smoke:
    forall: core.section(D, _, _)
    forbid: any_item(D, I), deep_item(D, I), ordered_item(D, I), tagged_item(D, I), text_item(D, I), checked_item(D, I), linked_item(D, I), parent_item(D, I), ancestor_item(D, I)
    severity: error
`);
    const { backend } = scriptedJudge(() => ({ value: "holds" }));

    // Item-free document: every core_item* predicate is dynamic, so empty dump never throws
    const emptyRes = await runProgram({
      moduleYaml: allNine,
      documents: [{ path: "notes/empty.md", markdown: "# Empty\n\n## Sec\n\nNo lists here.\n" }],
      backend,
      model: "jev-test",
      policy: { maxEvidenceBytes: 20_000, forbiddenLiterals: [] },
    });
    expect(emptyRes.verdict).toBe("PASS");

    // Item-rich document triggering all 9 predicates simultaneously
    const richMarkdown = [
      "# Rich",
      "",
      "## Sec",
      "",
      "- [x] #decision hello [m](nowledgemem://note/1)",
      "  - child",
    ].join("\n");
    const richRes = await runProgram({
      moduleYaml: allNine,
      documents: [{ path: "notes/rich.md", markdown: richMarkdown }],
      backend,
      model: "jev-test",
      policy: { maxEvidenceBytes: 20_000, forbiddenLiterals: [] },
    });
    expect(richRes.verdict).toBe("NO-GO");
    expect(richRes.decidedBy).toBe("smoke");
  });
});
