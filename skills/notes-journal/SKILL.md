---
name: notes-journal
description: >-
  Author and maintain Obsidian daily journal notes (Daily/YYYY-MM-DD.md) as a
  dated, co-authored map of work and intent, with a single required `## Work map`
  listing every topic with key briefs linked to Nowledge Mem (nmem) and zero or
  more trailing `## Work item - <topic>` sections for info + `AGENT:` updates
  with hyperlink offloading. Use when creating, refreshing, co-authoring, or reorganizing a daily
  journal or works-map note in the notes vault from ongoing nmem or session
  activity, or converting verbose daily logs into a concise work map plus per-topic
  work items; not
  for long-form Research/ notes, general nmem memory curation, or prose meeting
  minutes.
---

# Notes Journal

A daily journal is a **dated, co-authored map of work and intent**, not a transcript, status report, or raw archive. It splits cleanly into two non-overlapping layers:

- **`## Work map`** — a single high-level index of every substantive topic with **key briefs only**, answering within five seconds what mattered and where it stands.
- **`## Work item - <topic>`** — zero or more per-topic sections for live **info + updates** (human framing, questions, session links, and `AGENT:` findings), keeping details offloaded behind clean hyperlinks.

Never duplicate blow-by-blow findings between `## Work map` and `## Work item - <topic>`. Keep `## Work map` brief and shallow; put ongoing context, diagnostics, and `AGENT:` updates inside the topic's `## Work item - <topic>` section. Omit greetings, tool noise, repeated attempts that add no meaning, and material better kept in Research or project notes.

## Workflow

1. **Harvest the local day's `nmem` activity** (handles UTC-to-local day boundaries, paginates to the tail of long-lived agent threads instead of reading stale `--offset 0` messages, strips tool-call noise, suppresses stale titles/summaries, and surfaces unsynced CLI/MCP memories):

   ```bash
   python3 scripts/populate_from_nmem.py --date YYYY-MM-DD [--tz +08:00] [--json]
   ```

   Run that from this skill directory, or pass the path to `scripts/populate_from_nmem.py`.

2. **Read `Daily/YYYY-MM-DD.md` if it already exists.** Preserve user-authored topics, wording, questions, indentation, and checkboxes verbatim; attach new briefs or `AGENT:` updates in place rather than clobbering manual structure.

3. **Synthesize the single `## Work map`** following the section rules below (every topic with key briefs only; max 2 bullet levels).

4. **Maintain the `## Work item - <topic>` sections** following [references/work-items-section.md](references/work-items-section.md) and the style corpus in [references/corpus/](references/corpus/). Reconcile strictly: keep human wording, questions, indentation, and checkboxes verbatim; never re-indent untouched siblings.

5. **Run the `doc-verify` gate** from the vault and fix every error before finishing:

   ```bash
   doc-verify check --paths Daily/YYYY-MM-DD.md --profile draft
   doc-verify check --paths Daily/YYYY-MM-DD.md --profile promotion
   ```

   `doc-verify` runs in the vault against the vault's configured copy of `modules/daily.yaml` (see [Validation ownership](#validation-ownership)).

The Obsidian scaffold is [templates/Daily Note.md](templates/Daily%20Note.md). Copy it to the vault's `Templates/Daily Note.md`.

## Document identity and hierarchy

```markdown
---
title: "2026-11-25"
date: 2026-11-25
tags:
  - daily
---

# 2026-11-25

## Work map

- **expose `edge`** via tunnel [mem](nowledgemem://memory/00000000-0000-4000-8000-000000000001)
  - tunnel and `datapath` **fixed**
  - `build-host` `5.15` runbook fix [thread](nowledgemem://thread/00000000-0000-4000-8000-000000000002)
- **`board-a`** `6.6` BTF kernel build [thread](nowledgemem://thread/00000000-0000-4000-8000-000000000003)
  - **rebuilt** with datapath config, *rollback staged*

## Work item - board kernel upgrade

- [@Prepare 6.6 BTF kernel install](lody://session/00000000-0000-4000-8000-000000000004?workspace=localworkspace)
  - [x] AGENT: **rebuilt** with `net_cls_act`, `cls_bpf`, `sch_ingress`; *rollback staged*

## Work item - memory auto-capture

- revisit memory auto-capture policy later
```

### Document rules

- **Frontmatter**: `title: "YYYY-MM-DD"` (quoted string matching filename), `date: YYYY-MM-DD` matching the filename, and `tags` including `daily`.
- **Root**: exactly one `# YYYY-MM-DD` H1 matching the filename. No nonblank content may appear between frontmatter and the root except blank lines.
- **Sections**: exactly one required `## Work map` child first, followed by zero or more optional `## Work item - <topic>` children (each with a unique, non-empty `<topic>`). No other headings or heading levels are allowed.
- **Body**: each section contains `- ` bullet lists. Indent child bullets by exactly 2 spaces per level (`- `, `  - `, `    - `) with no skipped levels. Every section must contain at least one bullet.
- **Forbidden elements everywhere**: no callouts/blockquotes, Markdown tables, bold lead-ins (`**Status:**`), `HH:MM` timestamps, bare URLs, bare UUIDs, or inline `nmem:<id>` tags in visible text.
- **Section boundaries**: checkboxes and `lody://` links are allowed only inside `## Work item - <topic>` sections. `## Work map` must contain at least one root topic independently of work items.

## Work map

The single `## Work map` is the **topic index with key briefs only**: every substantive workstream from the day, distilled to what it is and its headline outcome or open check.

### Work-map rules

1. **Group by workstream intent, never by agent seat.**
   - Split unrelated tasks from a long-lived agent thread into separate root topics. For threads created before the target date, use only that day's `day_highlights`; never copy stale topics from the old title or summary.
   - When multiple threads contribute to one workstream, combine them under one root topic and link each brief to its respective thread.
   - Drop pure chatter. For memories saved today that backfill earlier work, use a concise curation lineage such as `grok memory curation` or omit purely archival items.
2. **Keep it shallow — key briefs only (max 2 levels).**
   - Level 0 (`- `): the topic / workstream.
   - Level 1 (`  - `): 1–3 concise key briefs (verdict, key change, or open blocker).
   - Do not nest deeper than level 1 (`    - ` is a lint error in `## Work map`). Detailed findings, metrics, and diagnostic steps belong in the topic's `## Work item - <topic>` section, not duplicated here.
3. **Link evidence with `nowledgemem://`.**
   - Primary: `[keywords](nowledgemem://thread/<thread-id>)`. Link the root when one thread owns the tree; link child bullets when sub-steps belong to different threads.
   - Fallback for unsynced CLI/MCP/Library workflows: `[keywords](nowledgemem://memory/<memory-id>)`. Do not invent a thread URI.
   - Every root topic must contain at least one Nowledge Mem link on the root or a key brief child, pointing to a valid `nowledgemem://thread/<id>`, `nowledgemem://memory/<id>`, or `nowledgemem://source/<id>` URI.
4. **Write lowercase keyword phrases**, normally 2–8 words with a hard limit of 10. Use no sentence-ending period. Keep uncertainty and open checks visible rather than narrating them as completed work.
5. **Never point with a line number or an index range.** A line number is not a name, and it moves. Point with a section name, a symbol name, or a content digest. Measurements stay (`10–15%`, `30B`). `L27–L54` failed; **shared middle layers** was already enough.

### Markdown primitive palette (scannable visual hierarchy)

Richly leverage Markdown primitives so the eye snaps straight to keywords, literals, caveats, and provenance instead of reading flat walls of text. Give each primitive **one job**:

- **`**bold**`** — core keyword, verdict, or root cause (max 2 spans per bullet; never bold an entire bullet, and never use `**Label:**` lead-ins).
- **`` `inline code` ``** — exact technical literals: commands, flags, interfaces, error codes, versions, filenames, commits (`end0`, `status 708`, `http 200`, `d765af0`, `--staged`).
- **Denotational hyperlinks** — prefer compact `[mem](nowledgemem://memory/...)`, `[thread](nowledgemem://thread/...)`, `[drops](...)`, or `[@session](lody://...)` pointers over wrapping an entire sentence in one giant blue link so bold/code/italic stay visually distinct.
- **`*italic*`** — uncertainty, caveats, or open states (*unverified*, *still open*, *not range*, *stalled on permissions*).
- **`$inline math$`** — only for real quantitative or structural relations (`$\text{RSSI} \approx -30\text{ dBm}$`, `$480\text{B} / 28\text{B}$`); keep fenced code blocks out of `## Work map`.

Apply this palette to `## Work map` and to `AGENT:` lines in `## Work item - <topic>`. Never restyle human-authored lines.

**Failure mode (flat, uniform blue links — hard to scan):**
```markdown
- [model reliability failures](nowledgemem://thread/00000000-0000-4000-8000-000000000005)
  - [extraction skips fixed by reasoning effort low](nowledgemem://memory/00000000-0000-4000-8000-000000000006)
  - [5 hour cap 1308 shared across seats](nowledgemem://memory/00000000-0000-4000-8000-000000000007)
```

**Good (distinct landmarks + compact denotational links):**
```markdown
- **`model` reliability** failures [thread](nowledgemem://thread/00000000-0000-4000-8000-000000000005)
  - `kg_extraction` skips **fixed** via `reasoning_effort=low` [mem](nowledgemem://memory/00000000-0000-4000-8000-000000000006)
  - **5h cap `1308`** shared across seats, *still open* [mem](nowledgemem://memory/00000000-0000-4000-8000-000000000007)
```

## Work item - `<topic>`

Each `## Work item - <topic>` section records **info + updates** for one active topic: the human's live context, mental models, open questions, and session links paired with concise `AGENT:` findings and outcomes.

### Work-item rules

- **One section per active topic**: name it `## Work item - <topic>` (concise, unique within the note). Bullets start at level 0 inside the section.
- **Human writes** info, thoughts, questions, session links, and work framing. Preserve these verbatim during reconciliation.
- **Agent writes** concise updates — findings, verification results, concrete outcomes, and backing links — prefixed `AGENT:` and nested under the owning info/session bullet (or at level 0 if it applies to the whole work item).
- **Checkboxes stay sparse and owned**: bare `[x]` / `[ ]` is human-owned; `[x] AGENT:` / `[ ] AGENT:` is agent-flagged. Put the checkbox before `AGENT:`.
- **Use dense, specific language**: name contextually well-known specifics, avoid orphaned shorthand and unanchored counts, and target at most 12 words for facts and findings (`modules/daily.yaml` errors above 30 words).
- **Fold detail behind clean hyperlinks** of any clean scheme (`lody://`, `nowledgemem://`, `https://`, `file://`, relative paths, or wikilinks). Plain-text human thoughts need no link.
- Follow [references/work-items-section.md](references/work-items-section.md) for the full co-authorship and style contract.

## Validation ownership

The skill is the policy source; `modules/daily.yaml` (`notes-journal.daily`, verified by `daily.mutations.yaml`) is the sole automated validator, while `scripts/populate_from_nmem.py` handles local-day `nmem` harvesting only:

- **`notes-journal.daily` (`modules/daily.yaml`)** extends `doc-verify:references` and uses `doc-verify`'s `core.item*` and `matches/2` primitives to own:
  - **Heading hierarchy & uniqueness**: exactly one ISO-dated `# YYYY-MM-DD` H1, one `## Work map`, zero or more trailing unique `## Work item - <topic>` sections, no deeper headings or stray H2s.
  - **Bullet-tree invariants (`core.item*`)**: no bullets outside `Work map`/`Work item`, non-empty sections, `Work map` max depth ≤ 2, root-tree `nowledgemem://` link coverage, and checkboxes and `lody://` links restricted to `Work item - <topic>`.
  - **Inline hygiene & URI shape (`core.item_text`, `core.item_link`, `matches/2`)**: no empty bullets, raw UUIDs, bare URLs, `HH:MM` clock timestamps, inline `nmem:<id>` tags, or `Work map` prose periods; word caps (≤ 10 in `Work map`, ≤ 30 in `Work item`); valid `nowledgemem://` and `lody://` URI shapes and allowed `Work map` link schemes.
  - **Repository references & promotion oracles**: link/path resolution via `doc-verify:references`, plus `work_map_briefs` and `work_item_outline` judge oracles on `--profile promotion`.

A vault selects it with a repository-local path in `.doc-verify.yaml` (copying `modules/daily.yaml` into `doc-verify/modules/daily.yaml` when the skill does not live in the vault):

```yaml
- pattern: Daily/[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9].md
  artifact_kind: daily
  modules: [doc-verify/modules/daily.yaml]
```

Promotion-profile oracles additionally require an available judge; draft verification checks every deterministic rule above without calling the judge.
