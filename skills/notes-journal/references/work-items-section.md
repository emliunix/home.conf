# Work item sections (`## Work item - <topic>`)

Each `## Work item - <topic>` section is a **co-authored info + updates outliner** for
one active topic: a calm, high-density, 5-second-scannable tree of human context,
questions, session links, and `AGENT:` updates. It complements the preceding single
`## Work map` section — `Work map` lists every topic with key briefs only, while each
`## Work item - <topic>` holds the live working memory, key info, and updates for that
topic and offloads verbose backing material behind clean hyperlinks.

## Co-authorship model

- **One H2 per active topic**: `## Work item - <topic>` with a concise, unique topic
  name. Bullets inside the section start at level 0.
- **Human writes (info)**: thoughts, mental models, open questions, rough work framing,
  and session links.
- **Agent writes (updates)**: findings, verification results, concrete outcomes, and
  backing links — prefixed with `AGENT:`, nested under the owning human bullet (or at
  level 0 when updating the work item as a whole).
  - When combining a checkbox and an agent update, put the checkbox first so Markdown
    renders it: `- [x] AGENT: ...` or `- [ ] AGENT: ...`.
  - Checkbox ownership is explicit: bare `- [x]` / `- [ ]` is **human-owned** (the agent never
    adds or flips it); `- [x] AGENT:` / `- [ ] AGENT:` is an **agent-closed/flagged** state.
  - `AGENT:` lines use the **exact same** high-density, low-ceremony register as human lines.
- **Reconcile, never rewrite**: keep human wording, questions, indentation, and checkbox
  states verbatim. Never paraphrase an active human question into stiff AI label-speak, and
  never re-indent untouched sibling bullets.

## Skeleton

```markdown
## Work item - <topic>

- [@Session Title](lody://session/<session-id>?workspace=<workspace-id>)
  - short human thought or open question
  - AGENT: concrete finding naming well-known specifics; [backing log](https://...)
  - [x] AGENT: [@Child Session Title](lody://session/<child-id>?workspace=<workspace-id>)

## Work item - <plain-text topic>

- follow up: plain-text thought with no link yet
- AGENT: specific outcome or next blocker; [runbook](file:///path/to/runbook.md)
```

## Style rules (working-memory outliner)

1. **Word density & well-known specifics**:
   - Every word carries concrete signal; strip narration (`agent investigated`, `successfully
     completed`, `key findings`, `waiting for user`).
   - Name **well-known specifics** whenever possible — specific, non-prose terms that are
     immediately unambiguous in context (`end0`, `cls_bpf`, `extlinux`, `sch_ingress`).
   - **No orphaned shorthand codes**: avoid opaque IDs like `A1`, `T3`, or `case 2` unless
     their definition is right there in sight nearby (same subtree / adjacent sibling).
   - **No unanchored bare counts**: avoid `17 errors` or `3 failures` without naming what
     actually failed; name the specific cause and fold raw counts/logs behind a link.
2. **Structure, markup & symbols encode meaning**:
   - Let indentation carry lineage, drill-down, recall breadcrumbs, and organic branches.
   - Let markup and symbols replace prose connectors: `[handle](uri)` (folded detail),
     `AGENT:` (agent update), `[x]` / `[ ]` (sparse, earned action state), `:` (cue),
     `()` (inline gloss), `@` (session/entity handle), `/` (compact pairing).
   - On `AGENT:` lines, use Markdown primitives with one job each: `**bold**` for the core
     keyword/verdict (max 2 spans per bullet; never `**Label:**`), `` `code` `` for exact
     literals (`end0`, `status 708`, `sender.py`, `d765af0`), `*italic*` for caveats/open
     states (*unverified*, *still open*), and compact denotational links (`[mem](...)`,
     `[drops](...)`, `[thread](...)`) to carry backing IDs without drowning the line in blue.
     Never restyle human lines.
3. **5-second vertical scannability**:
   - Uniform outline rhythm; one atomic thought or finding per line.
   - Target `<= 12` words for facts, specs, and `AGENT:` findings (natural human questions
     up to `20` words are fine; linter warns `> 20`, errors `> 30`).
   - Zero visual chrome: no tables, callouts (`> [!...]`), extra headings, bold lead-ins
     (`**Status:**`), `HH:MM` timestamps, bare URLs, or raw UUIDs in visible text.
4. **Active cognitive state, not post-hoc reporting**:
   - Keep live mental models, unresolved uncertainties, concrete specs, and verified results;
     never turn the section into a third-person status changelog.
5. **Hyperlink offloading (hide verbosity, scheme-agnostic)**:
   - Hyperlinks exist to **hide verbose backing material** (sessions, threads, error dumps,
     docs, diffs) behind a compact clickable phrase so the outline stays distraction-free.
   - Any clean scheme is valid: `lody://session/<uuid>[?workspace=<wid>]`,
     `nowledgemem://...`, `https://...`, `file://...`, relative paths, or `[[wikilink]]`.
   - **Handles stay descriptive even inside a link**: prefer `[failover run](...)` over opaque
     codes like `[suite B4](...)` — the no-orphaned-shorthand rule applies to link labels too.
   - Plain-text human items without a link are valid — never force boilerplate links.
6. **Placement**: zero or more `## Work item - <topic>` headings per note, all following
   the single required `## Work map` section under the same dated H1. Each heading must
   have a unique, non-empty `<topic>` and at least one bullet.

## Harvesting Lody sessions (when syncing session activity)

- Query Lody MCP `lody_session_list` with `updatedAfter` set to the `UTC window:` start
  printed by `works_map.py harvest` (e.g., CST `00:00` = prior day `16:00Z`), paginating
  `nextCursor`; pull individual session findings with `lody_session_history`.
- When linking a Lody session, prefer `[@Session Title](lody://session/<uuid>?workspace=<wid>)`
  when the workspace id is known (e.g. from existing links in the vault);
  `lody://session/<uuid>` without `?workspace=` is also valid per `works_map.py lint`.
- `--verify-uris` resolves `nowledgemem://` URIs, including any inside `## Work item - <topic>` sections.
  `lody://` URIs are format-checked only.

## Style corpus

`references/corpus/` holds renderings in this style, all verified by `test_works_map.py`:

- `work-items-compact.md` — minimal floor: tight handles + concrete anchors + plain-text item.
- `work-items-annotated.md` — authentic human working-memory voice (mental models, open questions, recall breadcrumbs).
- `work-items-coauthored.md` — co-authored human thoughts + nested `AGENT:` findings, `- [x] AGENT:` closures, well-known specifics, and scheme-agnostic link offloading.
