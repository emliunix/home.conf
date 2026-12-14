# 14 - List-item and tag facts

## Goal

Extend `doc-verify`'s `core.*` fact vocabulary and evidence extractors with list-item structure,
inline `#tag` annotations, task checkboxes, item-scoped links, and item-scoped judge evidence so
verification modules can nominally type list items by tag, constrain their children and nesting
deterministically with line-accurate findings, and scope judge oracles to single items or item
subtrees without adding grounding cost to modules that do not use item facts.

This serves two concrete consumers:
- personal knowledge vaults using tag-typed list items (`#decision`, `#claim`, `#action`,
  `#question`, `#open` and child types `#rationale`, `#tradeoff`, `#evidence`, `#answer`);
- daily works-map journals (Daily/YYYY-MM-DD.md), moving bullet-tree invariants (section
  non-emptiness, max depth, root-tree `nowledgemem://` coverage, and section-scoped checkbox and
  `lody://` restrictions) from ad-hoc Python linting into declarative `doc-verify` rules.

## Problem statement

Today `doc-verify` models a Markdown document only down to its heading hierarchy (`core.section/3`,
`core.child/3`, `core.descendant/3`, `core.depth/3`, `core.order/3`) and repository references
(`core.ref/4`, `core.section_ref/5`). Everything inside a section is opaque text to the Datalog
engine, and judge evidence is only extractable at section granularity (`core.own`, `core.body`,
`core.union`).

Consequently:
1. Modules cannot express nominal item typing over bullet trees (requiring `#decision` to carry
   a `#rationale` child, closing allowed direct child tags, or forbidding checked `#open` items).
2. Deterministic bullet-tree constraints in daily journals (max nesting depth, non-empty bullet
   lists, subtree `nowledgemem://` coverage, and section-scoped checkbox or `lody://` bans) must
   live outside `doc-verify` in bespoke scripts.
3. Semantic checks on individual items (such as checking that nested `#evidence` bullets support
   a `#claim`) cannot scope judge evidence to one item or subtree; sending the entire section
   wastes evidence budget, loses item-level cache reuse, and blurs finding spans.

## Scope — what we touch

- **Language package** (`doc-verify/src/engine/facts.ts`, `doc-verify/src/engine/checker.ts`,
  `doc-verify/src/engine/index.ts`):
  - add seven base facts (`item/5`, `item_depth/3`, `item_order/3`, `item_tag/3`, `item_text/3`,
    `item_checkbox/3`, `item_link/4`) and two derived facts (`item_child/3`, `item_descendant/3`)
    to `CORE_BASE` and `CORE_DERIVED`;
  - export `DocumentItem`, `DocumentFactsOptions`, `itemOwnEvidence`, `itemBodyEvidence`, and
    `itemUnionEvidence` from `doc-verify/src/engine/facts.ts`, and add `items: DocumentItem[]` to
    `DocumentFacts`;
  - accept `core.item_own(D, I)`, `core.item_body(D, I)`, and `core.item_union(D, L)` (refusing
    literal empty lists at call sites) in `doc-verify/src/engine/checker.ts`;
  - gate list-item extraction and fact emission in `doc-verify/src/engine/index.ts` on whether
    the compiled program references any `core::item*` predicate or item evidence form.
- **Oracles package** (`doc-verify/src/engine/oracles.ts`):
  - resolve `item_own`, `item_body`, and `item_union` evidence via the new extractors, reporting
    an item-specific unaskable finding when an item ID does not exist.
- **Kernel package** (`doc-verify/src/kernel/core.pl`, `doc-verify/src/kernel/kernel.ts`):
  - register all nine `core_item*` predicates in `:- dynamic`, `core_base/1`, and
    `SANDBOX_PRIMITIVES`.
- **Selection package** (`doc-verify/src/dependencies.ts`):
  - pass `{ includeItems: false }` to `documentFacts` inside `observeDocument` so dependency
    observation pays zero item-extraction cost.
- **Report package** (`doc-verify/src/checker.ts`):
  - in `bindingFinding`, match a violated binding's `missing` entries (exact, `not `-prefixed, or
    `choose`-label-extended) against oracle leaf atoms before section-level fallback so multiple
    failing items in one section keep their own spans.
- **Module documents** (updated ahead of code):
  - `docs/modules/language/contract.md`, `docs/modules/language/model.md`,
    `docs/modules/language/properties.md`, `docs/modules/language/verification.md`;
  - `docs/modules/oracles/model.md`.
- **Tests and mutations**:
  - unit tests in `doc-verify/tests/language/items.test.ts`;
  - native mutation table in `doc-verify/tests/mutate/typed-items.mutations.yaml`.

**Non-goals:**
- changing `core.ref/4`, `core.resolves/2`, `core.dangling/4`, `core.section_ref/5`, or any
  shipped library (`doc-verify:references`, `doc-verify:artifact`, `doc-verify:module-*`);
- adding `remark-gfm` or any new npm dependency;
- parsing YAML frontmatter into `core.*` facts (frontmatter stays excluded from item extraction);
- checking live external URI reachability (`nmem`, HTTP, `lody://` daemon resolution);
- enforcing prose style checks (word counts, timestamps, UUIDs, exact 2-space indent, bold
  lead-ins), which remain outside `doc-verify:core`.

## Rationale

### Fact vocabulary

All nine predicates mirror the section vocabulary and are registered in `CORE_BASE` /
`CORE_DERIVED` (`doc-verify/src/engine/facts.ts`), `:- dynamic` + `core_base/1`
(`doc-verify/src/kernel/core.pl`), and `SANDBOX_PRIMITIVES` (`doc-verify/src/kernel/kernel.ts`).

**Base facts (`CORE_BASE`):**
- `core.item(D, S, I, Parent, Line)`: list item `I` in document `D`, inside innermost section `S`
  (`@preamble` before the first heading), with parent item ID `Parent` (`root` for top-level
  items) and 1-based start line `Line` (bindable via constraint `line: Line`).
- `core.item_depth(D, I, Depth)`: 1-based list nesting depth (`1` when `Parent = root`,
  `parentDepth + 1` for children), matching 1-based `core.depth/3`.
- `core.item_order(D, I, Order)`: 1-based pre-order document index across all list items in `D`.
- `core.item_tag(D, I, Tag)`: one fact per distinct normalized `#tag` in item `I`'s own content
  (leading `#` stripped, ASCII-lowercased). Child item tags never leak onto `I`.
- `core.item_text(D, I, Text)`: item `I`'s own plain text (`mdast-util-to-string` over non-`list`
  children, including `inlineCode` and `link` labels, with any recognized leading checkbox marker
  stripped, whitespace collapsed to single spaces and trimmed, and `\x1d`/`\x1e`/`\x1f` stripped).
  Emitted once per item (`''` if empty) so `core.item_text` is total on items and cannot break the
  kernel's newline/`\x1f` report framing.
- `core.item_checkbox(D, I, State)`: emitted only for checkbox items; `State` is `unchecked`
  (`[ ]`), `checked` (`[x]`/`[X]`), `in_progress` (`[/]`), or `cancelled` (`[-]`). Plain bullets
  emit no fact, so `core.item_checkbox(D, I, _)` tests presence and `not core.item_checkbox(D, I, _)`
  tests plain bullets.
- `core.item_link(D, I, Scheme, Target)`: one fact per distinct `(I, Scheme, Target)` in item
  `I`'s own content (excluding nested lists).

**Derived facts (`CORE_DERIVED`), pre-computed in `documentFacts`:**
- `core.item_child(D, Parent, Child)`: direct child when `Parent \= root`.
- `core.item_descendant(D, Ancestor, Descendant)`: strict transitive closure of `item_child/3`.

Every `mdast` `listItem` (unordered `-`/`*`/`+` and ordered `1.`) outside YAML front matter
(`end.offset <= frontMatterEnd(markdown)`) and `code` blocks is extracted, tracking the enclosing
`listItem` across non-`code` containers (so a `list` inside a `blockquote` inside a `listItem`
creates child items of that outer item). Skipping front matter is required because `remark-parse`
without a frontmatter plugin parses YAML sequences (`tags:\n  - daily`) as list items.

### Item ID scheme and cache stability

Each item gets a deterministic, readable, section-scoped tree path ID:
- Top-level items (`Parent = root`) in section `S` are numbered `1, 2, ...` across all top-level
  lists in `S`: `I = "<S>#<k>"` (for example `decisions#1`, `parent/child#1`, `@preamble#1`).
- Direct children of `P` are numbered `1, 2, ...` across all nested lists under `P`:
  `I = "<P>.<k>"` (for example `decisions#1.1`, `decisions#1.2.1`).

Because `GithubSlugger` strips `#` from section slugs and `@preamble` has no `#`, `<S>` never
contains `#`; per-section root counters and per-parent child counters make IDs provably
collision-free across multi-list sections, duplicate headings (`s`, `s-1`), and identical bullet
text. Both TypeScript `quoteAtom` (`doc-verify/src/engine/terms.ts`) and Prolog `core_key_atom`
(`doc-verify/src/kernel/core.pl`) quote `I` identically as `'decisions#1'`, preserving
`oracleAtomKey` round-tripping and collision-free `evidenceKey` hashing.

In `doc-verify/src/engine/oracles.ts`, the main cache key hashes
`{ model, question, labels, evidence: sha256(evidence.text), policy }` (content-addressed, no
`I`). Thus edits in other sections never shift `I` at all; inserting a sibling bullet above an
unchanged item shifts `I` without busting the main cache as long as the oracle's `ask` template
does not interpolate `{I}`. Only `spanCacheKey` (for non-passing atoms' follow-up span) embeds
`evidenceKey(atomKey)`, so same-section positional shifts miss only that section's non-passing
span follow-up cache. Authors should omit `{I}` from `ask` templates to preserve cache reuse.

### Tag parsing over `mdast`

Tags come strictly from `mdast` `text` nodes in item `I`'s own content: the walk over
`listItem.children` skips `list`, `heading`, `code`, `inlineCode`, `html`, `link`, `image`, and
`definition`, while descending into phrasing nodes (`paragraph`, `emphasis`, `strong`,
`blockquote`). Child tags never leak onto parents; inline code (`` `#tag` ``), fenced code,
HTML, headings, link URLs (`#frag`), and link labels (`[issue #42](...)`) never emit tags.

Over each visited `text` node, any Obsidian wikilink or embed span (`/!?\[\[[^[\]\r\n]+?\]\]/g`)
is first masked with spaces so `[[#heading]]`, `[[Page|#tag]]`, and `![[Note#sec]]` never emit
spurious tags. Over the masked string, a `#tag` match requires:
1. **Left boundary:** start of `text` node, whitespace, or opening delimiter `( [ { " ' “ ‘ （ 【`
   (rejects `foo#bar`, `C#`, `https://example.com/#frag`, `https://example.com/?#frag`,
   `file.md#sec`, `&#123;`, `##heading`).
2. **Body:** `#` followed by `[A-Za-z][A-Za-z0-9_-]*(?:/[A-Za-z0-9][A-Za-z0-9_-]*)*` (first char
   ASCII letter rejects `#42`, `#000`, `#-a`, `#/a`; sub-segments allow digits such as `#q1/2026`).
3. **Right boundary:** end of `text` node, whitespace, or
   `. , ; : ! ? ) } ] " ' ” ’ ） 】 — – 。 ， 、 ； ： ！ ？`, and not `[.:]` followed by
   `[A-Za-z0-9]` (accepts `#decision.`, `#decision。`, `(#decision, #open)`, `#area/sub: note`;
   rejects `#area/`, `#foo#bar`, `#v1.2`, `#key:val`).
4. **Hex exclusion:** single-segment 3-, 6-, or 8-char pure hex
   (`/^[0-9a-fA-F]{3}(?:[0-9a-fA-F]{3}(?:[0-9a-fA-F]{2})?)?$/`) is excluded, rejecting `#fff`,
   `#FFF`, `#a1b2c3`, and `#deadbeef` (trading off all-hex words like `#add`/`#bad`/`#facade`)
   while allowing `#decision`, `#open`, `#feed`, `#area/sub`.

Matched tags strip `#`, ASCII-lowercase (`#Decision` -> `decision`), and deduplicate per item.

### Checkbox and link extraction

**Checkboxes (no `remark-gfm`).** Extraction honors boolean `listItem.checked` if present;
otherwise it checks `listItem.children[0]` and, when it is a `paragraph` whose first child is a
`text` node, matches `/^\[([ xX/-])\](?:\s+|$)/` (`' '` -> `unchecked`, `'x'`/`'X'` -> `checked`,
`'/'` -> `in_progress`, `'-'` -> `cancelled`). This handles `- [ ] task`, `- [x] done`,
`- [/] wip`, `- [-] dropped`, empty `- [ ]`, and `- [ ] [link](...)` while ignoring `[not-a-box]`,
`[[wikilink]]`, and `[link](url)`. The matched prefix is stripped before building `core.item_text`.

**Item-scoped links.** Walking item `I`'s own content (skipping `list`, `code`, `inlineCode`,
`html`):
- Each `link` node (Markdown links and `<autolinks>`) with non-empty trimmed `url` emits
  `core.item_link(D, I, Scheme, Target)`, where `Scheme` is the lowercased RFC 3986 scheme
  (`/^([A-Za-z][A-Za-z0-9+.-]*):/`, e.g. `nowledgemem`, `lody`, `https`, `mailto`), `fragment`
  for `#...`, `protocol_relative` for `//...`, or `relative` otherwise.
- Each Obsidian wikilink matching `/(?<!!)\[\[([^[\]|\r\n]+?)(?:\|[^[\]\r\n]*)?\]\]/g` in a
  visited `text` node (outside `link`, `inlineCode`, `code`; single-line, non-nested brackets;
  `![[embed]]` excluded) with non-empty trimmed `Target` emits `core.item_link(D, I, wikilink, Target)`.
- Bare URLs in plain text are not extracted (rules can match `://` on `core.item_text`). Links are
  deduplicated per `(I, Scheme, Target)` and never leak from child lists; subtree checks join via
  `core.item_descendant/3`.

### Item evidence extractors

Three extractors mirror `core.own`, `core.body`, and `core.union`:
- `core.item_own(D, I)` -> `itemOwnEvidence(document, itemId)`: raw Markdown from `startOffset`
  to the earliest descendant `list` start offset (or `endOffset`), trailing whitespace trimmed.
- `core.item_body(D, I)` -> `itemBodyEvidence(document, itemId)`: raw Markdown of item `I` and
  its full nested subtree (`markdown.slice(startOffset, endOffset)`).
- `core.item_union(D, L)` -> `itemUnionEvidence(document, itemIds)`: `item_body` slices of all
  listed IDs in `item_order`, dropping items whose ancestor is already in `L`. Returns `undefined`
  if `L` is empty or any ID is missing; `doc-verify/src/engine/checker.ts` statically refuses
  literal empty lists `[]` at call sites.

Each extractor returns an `EvidenceText` with `pieces` carrying `id: item.id` and
`startLine: item.startLine` (yielding exact item line spans in `sentenceSpans`/`sectionSpan`) and
`sections` set to the unique containing section ID(s) in document order (keeping `Finding.sections`
and `ProofOracle.sections` as valid section IDs). Missing item IDs record an unasked leaf with
`"its evidence names an item the document does not have"`. In `doc-verify/src/checker.ts`
(`bindingFinding`), span fallback matches `binding.missing` against `oracle.atom` (exact,
`"not "`-prefixed, or `choose`-label-extended `pred(args, label)`) before section-level
`onSections`, preventing multi-item sections from cross-contaminating spans.

### Demand-gated grounding

`documentFacts(document, options)` defaults to `includeItems = true` so direct callers and unit
tests receive the complete document dump. `observeDocument` (`doc-verify/src/dependencies.ts`)
passes `{ includeItems: false }`. In `runProgram` (`doc-verify/src/engine/index.ts`), the host
inspects the compiled, profile-filtered program (reachable rules, selected constraints including
`count` bodies, and oracle evidence forms):
1. When no `core::item*` predicate or item evidence form is referenced, `runProgram` passes
   `{ includeItems: false }`, skipping item extraction completely (zero AST walk, zero Prolog
   facts for existing modules).
2. When items are referenced, `documentFacts` extracts `items` (so evidence extractors work) and
   `runProgram` forwards only the `core::item*` predicates referenced by the program to
   `translateProgram` (avoiding consulting unreferenced `core_item_text` strings into Prolog).
   Because all `core_item*` predicates are declared `:- dynamic` and programs have no dynamic call
   construction, this preserves the exact well-founded model.

## Verification design

Each load-bearing claim maps to a Vitest test in `doc-verify/tests/language/items.test.ts`, a
mutation row in `doc-verify/tests/mutate/typed-items.mutations.yaml`, or an existing repo gate:

| Claim | Observable failure witness (seeded defect) | Deciding check / command |
|---|---|---|
| Nested item tree & line accuracy | Wrong `Parent`, `Depth`, `Order`, `S`, `Line`, or missing `item_child` / `item_descendant` across multi-section / multi-list docs | `npm test` (`doc-verify/tests/language/items.test.ts`: hierarchy, multi-list numbering, `line: Line` binding) |
| Frontmatter isolation | YAML frontmatter list (`tags:\n  - daily`) emits spurious `@preamble#1` item fact | `npm test` (`doc-verify/tests/language/items.test.ts`: frontmatter list test) |
| `#tag` grammar & non-leakage | URL `#frag`, hex `#fff`/`#deadbeef`, `[[#heading]]`/`[[Page|#tag]]`/`![[Note#sec]]`, inline code `` `#tag` ``, fenced code, heading, `#area/`, `#key:val`, or child `#evidence` leaks onto `core.item_tag`, or `#decision。` is missed | `npm test` (`doc-verify/tests/language/items.test.ts`: tag edge-case matrix and non-leakage) |
| Checkbox & link extraction | `[ ]`/`[x]`/`[X]`/`[/]`/`[-]` misclassified, plain bullet emits `item_checkbox`, prefix stays in `item_text`, or `nowledgemem://`/`lody://`/`https://`/`[[wikilink]]` missed or leaked | `npm test` (`doc-verify/tests/language/items.test.ts`: checkbox states and link schemes) |
| Type-theoretic rules & cardinality | Missing `#rationale` child under `#decision`, untyped child, forbidden child type, or `count/3` defect fails to flip NO-GO at exact bullet `Line` | `npm test` (`doc-verify/tests/language/items.test.ts`) and `npm run mutate` (`doc-verify/tests/mutate/typed-items.mutations.yaml`) |
| Item evidence & oracle/cache stability | `item_own` leaks children, `item_body` drops descendants, `item_union` duplicates nested items or accepts `[]`, sibling insertion busts cache on `{I}`-free `ask`, or two failing items in one section share one span | `npm test` (`doc-verify/tests/language/items.test.ts`: mock-judge evidence, cache hit, multi-item span, empty `item_union`) |
| Zero grounding overhead for non-item modules | Running a non-item module emits `core_item*` facts or slows existing suites | `npm test` (`doc-verify/tests/language/items.test.ts`: demand-gating check, plus full existing `npm test`) |
| Kernel sandbox & dynamic declarations | Dropping any `core_item*` from `core.pl` or `SANDBOX_PRIMITIVES` causes existence or `core_rejected(unsafe, ...)` failure | `npm test` (sandboxed `runProgram` over all nine predicates on item-rich and item-free docs) |
| Module docs & repo gates agree | Export mismatch in `docs/modules/language/contract.md`, missing `P-language-04` pairing, or broken reference stays green | `npm test` (`doc-verify/tests/docs/module-docs.test.ts`), `npm run typecheck`, `npm run lint`, `npm run mutate`, `node doc-verify/dist/cli.js check --all` |

## Status

ready
