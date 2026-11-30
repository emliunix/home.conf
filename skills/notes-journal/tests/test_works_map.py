#!/usr/bin/env python3
"""Unit tests for works_map.py."""
from __future__ import annotations

import importlib.util
import pathlib
import tempfile
import unittest

SCRIPT = pathlib.Path(__file__).resolve().parents[1] / "scripts" / "works_map.py"
spec = importlib.util.spec_from_file_location("works_map", SCRIPT)
assert spec and spec.loader
wm = importlib.util.module_from_spec(spec)
spec.loader.exec_module(wm)


def write_note(tmpdir: str, name: str, content: str) -> pathlib.Path:
    p = pathlib.Path(tmpdir) / name
    p.write_text(content, encoding="utf-8")
    return p


VALID_NOTE = """---
title: "2026-11-25"
date: 2026-11-25
tags:
  - daily
---

# 2026-11-25

## Work map

- **expose `edge-host`** via cloudflare tunnel [mem](nowledgemem://memory/00000000-0000-4000-8000-000000000001)
  - cloudflare and `cilium` **fixed**
  - `build-host` `5.15` runbook fix [thread](nowledgemem://thread/codex-00000000-0000-4000-8000-000000000002)
- **`shell-config` configs** change [mem](nowledgemem://memory/00000000-0000-4000-8000-000000000003)
  - map current `shell-config` config organization
  - add model providers from `edge-host`
"""


class TimezoneBoundsTest(unittest.TestCase):
    def test_cst_bounds(self):
        start_utc, end_utc, _ = wm.local_day_utc_bounds("2026-11-25", "+08:00")
        self.assertEqual(start_utc.isoformat(), "2026-11-24T16:00:00+00:00")
        self.assertEqual(end_utc.isoformat(), "2026-11-25T16:00:00+00:00")


class HarvestFormatTest(unittest.TestCase):
    def test_long_lived_thread_suppresses_stale_summary(self):
        sample = {
            "date": "2026-11-25",
            "timezone": "UTC+08:00",
            "window_utc": {"start": "2026-11-24T16:00:00+00:00", "end": "2026-11-25T16:00:00+00:00"},
            "thread_count": 1,
            "threads": [
                {
                    "thread_id": "claude-code-old",
                    "uri": "nowledgemem://thread/claude-code-old",
                    "title": "old september firmware work",
                    "source": "claude-code",
                    "created_at": "2026-09-10T15:10:06Z",
                    "updated_at": "2026-11-25T03:41:26Z",
                    "is_long_lived": True,
                    "total_messages": 793,
                    "summary": "",
                    "stale_summary_omitted": True,
                    "day_message_count": 1,
                    "day_highlights": [
                        {"timestamp": "2026-11-25T03:41:09+00:00", "role": "assistant", "snippet": "welcomed whale"}
                    ],
                }
            ],
            "memory_count": 0,
            "memories": [],
        }
        rendered = wm.format_harvest_text(sample)
        self.assertIn("LONG-LIVED created 2026-09-10", rendered)
        self.assertIn("welcomed whale", rendered)

    def test_select_day_highlights_strips_tool_noise_and_keeps_head_tail(self):
        msgs = [
            {"timestamp": "2026-11-25T01:00:00+00:00", "role": "assistant", "snippet": "early kernel runbook fix"},
            *[
                {"timestamp": f"2026-11-25T02:{i:02d}:00+00:00", "role": "assistant", "snippet": f"[Used tool: Bash] cmd {i}"}
                for i in range(15)
            ],
            *[
                {"timestamp": f"2026-11-25T03:{i:02d}:00+00:00", "role": "assistant", "snippet": f"mid message {i}"}
                for i in range(25)
            ],
            {"timestamp": "2026-11-25T04:00:00+00:00", "role": "assistant", "snippet": "late digest verification"},
        ]
        selected = wm.select_day_highlights(msgs, max_items=10)
        self.assertEqual(len(selected), 10)
        self.assertEqual(selected[0]["snippet"], "early kernel runbook fix")
        self.assertEqual(selected[-1]["snippet"], "late digest verification")
        self.assertFalse(any(m["snippet"].startswith("[Used tool:") for m in selected))


class LintWorksMapTest(unittest.TestCase):
    def test_valid_note_passes(self):
        with tempfile.TemporaryDirectory() as td:
            p = write_note(td, "2026-11-25.md", VALID_NOTE)
            errors, warnings = wm.lint_works_map(p, verify_uris=False)
            self.assertEqual(errors, [])
            self.assertEqual(warnings, [])

    def test_rejects_callouts_checkboxes_and_raw_tags(self):
        bad = """---
title: "2026-11-25"
date: 2026-11-25
tags: [daily]
---

# 2026-11-25

## Work map

> [!tldr] Summary
> Prose summary.

- [ ] finish kernel build `nmem:0b0afa21`
"""
        with tempfile.TemporaryDirectory() as td:
            p = write_note(td, "2026-11-25.md", bad)
            errors, _ = wm.lint_works_map(p, verify_uris=False)
            joined = "\n".join(errors)
            self.assertIn("Callouts/blockquotes", joined)
            self.assertIn("Task checkboxes", joined)

    def test_rejects_unlinked_root_tree(self):
        unlinked = """---
title: "2026-11-25"
date: 2026-11-25
tags:
  - daily
---

# 2026-11-25

## Work map

- expose edge-host via cloudflare tunnel
  - cloudflare fix
"""
        with tempfile.TemporaryDirectory() as td:
            p = write_note(td, "2026-11-25.md", unlinked)
            errors, _ = wm.lint_works_map(p, verify_uris=False)
            self.assertTrue(any("has no 'nowledgemem://' hyperlink" in e for e in errors))

    def test_rejects_verbose_prose_and_trailing_period(self):
        prose = """---
title: "2026-11-25"
date: 2026-11-25
tags:
  - daily
---

# 2026-11-25

## Work map

- [agent investigated the gateway timeout and deployed a thirty minute wrapper fix](nowledgemem://thread/codex-00000000-0000-4000-8000-000000000002).
"""
        with tempfile.TemporaryDirectory() as td:
            p = write_note(td, "2026-11-25.md", prose)
            errors, _ = wm.lint_works_map(p, verify_uris=False)
            self.assertTrue(any("max 10" in e for e in errors))
            self.assertTrue(any("Prose period" in e for e in errors))

    def test_rejects_timestamps_but_allows_ports(self):
        ts_note = """---
title: "2026-11-25"
date: 2026-11-25
tags:
  - daily
---

# 2026-11-25

## Work map

- [11:48 dima edge-host port 3425 config](nowledgemem://thread/codex-00000000-0000-4000-8000-000000000004)
  - verify 192.168.50.11:3425 endpoint
"""
        with tempfile.TemporaryDirectory() as td:
            p = write_note(td, "2026-11-25.md", ts_note)
            errors, _ = wm.lint_works_map(p, verify_uris=False)
            self.assertEqual(len(errors), 1)
            self.assertIn("Timestamp", errors[0])

    def test_allows_filename_extension_at_end(self):
        note = """---
title: "2026-11-25"
date: 2026-11-25
tags:
  - daily
---

# 2026-11-25

## Work map

- [markdown diagram rendering check](nowledgemem://memory/00000000-0000-4000-8000-000000000005)
  - pele render inline svg
  - check pele-artifact-test.md
"""
        with tempfile.TemporaryDirectory() as td:
            p = write_note(td, "2026-11-25.md", note)
            errors, _ = wm.lint_works_map(p, verify_uris=False)
            self.assertEqual(errors, [])

    def test_child_links_satisfy_root_tree_requirement(self):
        note = """---
title: "2026-11-25"
date: 2026-11-25
tags:
  - daily
---

# 2026-11-25

## Work map

- bub-gateway financial-digest timeout
  - [extend scheduler timeout to 30m](nowledgemem://thread/codex-00000000-0000-4000-8000-000000000002)
  - [verify wrapper across sibling timers](nowledgemem://thread/claude-code-00000000-0000-4000-8000-000000000006)
"""
        with tempfile.TemporaryDirectory() as td:
            p = write_note(td, "2026-11-25.md", note)
            errors, _ = wm.lint_works_map(p, verify_uris=False)
            self.assertEqual(errors, [])


class DocumentContractLintTest(unittest.TestCase):
    def lint(self, body: str, title: str = '"2026-11-25"'):
        content = f"""---
title: {title}
date: 2026-11-25
tags: [daily]
---

{body}"""
        with tempfile.TemporaryDirectory() as td:
            p = write_note(td, "2026-11-25.md", content)
            return wm.lint_works_map(p, verify_uris=False)

    def test_rejects_unquoted_date_title(self):
        errors, _ = self.lint(
            "# 2026-11-25\n\n## Work map\n\n- [linked root](nowledgemem://memory/00000000-0000-4000-8000-000000000001)\n",
            title="2026-11-25",
        )
        self.assertTrue(any("must be quoted" in e for e in errors))

    def test_rejects_wrong_h1_date(self):
        errors, _ = self.lint("# 2026-11-24\n\n## Work map\n\n- [linked root](nowledgemem://memory/00000000-0000-4000-8000-000000000001)\n")
        self.assertTrue(any("H1 must be '# 2026-11-25'" in e for e in errors))

    def test_rejects_content_before_root_and_outside_sections(self):
        before, _ = self.lint("- stray\n# 2026-11-25\n\n## Work map\n\n- [linked root](nowledgemem://memory/00000000-0000-4000-8000-000000000001)\n")
        outside, _ = self.lint("# 2026-11-25\n\n- stray\n\n## Work map\n\n- [linked root](nowledgemem://memory/00000000-0000-4000-8000-000000000001)\n")
        self.assertTrue(any("before the required" in e for e in before))
        self.assertTrue(any("outside '## Work map'" in e for e in outside))

    def test_rejects_three_space_indentation(self):
        errors, _ = self.lint("# 2026-11-25\n\n## Work map\n\n- [linked root](nowledgemem://memory/00000000-0000-4000-8000-000000000001)\n   - three space child\n")
        self.assertTrue(any("not a multiple of 2" in e for e in errors))

    def test_rejects_bold_lead_ins_in_both_sections(self):
        errors, _ = self.lint("# 2026-11-25\n\n## Work map\n\n- [linked root](nowledgemem://memory/00000000-0000-4000-8000-000000000001)\n  - **Status:** open\n\n## Work item - sample\n\n- human topic\n  - **Result:** done\n")
        self.assertEqual(sum("Bold lead-ins" in e for e in errors), 2)

    def test_requires_nonempty_work_map(self):
        errors, _ = self.lint("# 2026-11-25\n\n## Work map\n\n## Work item - sample\n\n- plain human thought\n")
        self.assertTrue(any("Work map section has zero keyword bullets" in e for e in errors))

    def test_rejects_deep_nesting_in_work_map(self):
        errors, _ = self.lint(
            "# 2026-11-25\n\n## Work map\n\n"
            "- [linked root](nowledgemem://memory/00000000-0000-4000-8000-000000000001)\n"
            "  - key brief\n"
            "    - too deep for work map\n"
        )
        self.assertTrue(any("nested deeper than 2 levels" in e for e in errors))

    def test_rejects_duplicate_and_empty_work_items_and_order(self):
        errors, _ = self.lint(
            "# 2026-11-25\n\n## Work item - early\n\n- note\n\n## Work map\n\n"
            "- [linked root](nowledgemem://memory/00000000-0000-4000-8000-000000000001)\n\n"
            "## Work item - alpha\n\n## Work item - Alpha\n\n- note\n"
        )
        joined = "\n".join(errors)
        self.assertIn("appears before '## Work map'", joined)
        self.assertIn("has zero bullets", joined)
        self.assertIn("Duplicate work item topic", joined)

    def test_warns_on_bold_spam_and_flat_work_map(self):
        errors, warnings = self.lint(
            "# 2026-11-25\n\n## Work map\n\n"
            "- [one topic](nowledgemem://memory/00000000-0000-4000-8000-000000000001)\n"
            "  - plain brief one\n"
            "  - plain brief two\n"
            "- [two topic](nowledgemem://memory/00000000-0000-4000-8000-000000000001)\n"
            "  - plain brief three\n"
        )
        self.assertEqual(errors, [])
        self.assertTrue(any("uses no Markdown emphasis" in w for w in warnings))

        errors2, warnings2 = self.lint(
            "# 2026-11-25\n\n## Work map\n\n"
            "- [**a** **b** **c** topic](nowledgemem://memory/00000000-0000-4000-8000-000000000001)\n"
            "  - **entire bullet bolded for no reason**\n"
        )
        self.assertEqual(errors2, [])
        joined_w = "\n".join(warnings2)
        self.assertIn("3 bold spans", joined_w)
        self.assertIn("Entire bullet is bolded", joined_w)


NOTE_HEAD = """---
title: "2026-11-25"
date: 2026-11-25
tags:
  - daily
---

# 2026-11-25

## Work map

- [works map anchor lineage](nowledgemem://memory/00000000-0000-4000-8000-000000000001)

"""

WORK_ITEMS_BODY = """
## Work item - concise reporting skill

- [@Concise Reporting Skill: Creation, Eval, Review](lody://session/00000000-0000-4000-8000-000000000007?workspace=localworkspace)
  - where the skill we created, how it's evaled, my review
  - [x] check the skill now
  - [@Check note sync between machines via Gitea](lody://session/00000000-0000-4000-8000-000000000008?workspace=localworkspace)

## Work item - board kernel upgrade

- follow up: board kernel upgrade
  - [@Prepare 6.6 BTF kernel install for board-a](lody://session/00000000-0000-4000-8000-000000000009?workspace=localworkspace)
"""


class WorkItemsSectionTest(unittest.TestCase):
    def lint(self, body: str):
        with tempfile.TemporaryDirectory() as td:
            p = write_note(td, "2026-11-25.md", NOTE_HEAD + body)
            return wm.lint_works_map(p, verify_uris=False)

    def test_valid_work_items_section_passes(self):
        errors, warnings = self.lint(WORK_ITEMS_BODY)
        self.assertEqual(errors, [])
        self.assertEqual(warnings, [])

    def test_rejects_checkbox_and_lody_link_outside_section(self):
        errors, _ = self.lint("- [x] premature checkbox\n- [@link outside](lody://session/00000000-0000-4000-8000-000000000010?workspace=localworkspace)\n")
        joined = "\n".join(errors)
        self.assertIn("Task checkboxes", joined)
        self.assertIn("only allowed inside '## Work item - <topic>' sections", joined)

    def test_allows_plain_text_work_item_and_scheme_agnostic_links(self):
        body = (
            "\n## Work item - plain thought\n\n"
            "- plain human thought with no link yet\n"
            "  - AGENT: concrete finding with [docs](https://example.com/guide) and [[Related Note]]\n"
            "  - [x] AGENT: verified on board-a; [runbook](file:///tmp/INSTALL-6.6.md)\n"
            "  - I'm not sure it's session fork and is session goes with timeline or timeline is completely a new thing.\n"
        )
        errors, warnings = self.lint(body)
        self.assertEqual(errors, [])
        self.assertEqual(warnings, [])

    def test_rejects_bare_url_inside_work_items(self):
        errors, _ = self.lint("\n## Work item - sentinel\n\n- check https://valkey.io/topics/sentinel/\n")
        self.assertTrue(any("Bare URL" in e for e in errors))

    def test_warns_on_long_work_items_line_over_20_words(self):
        words_22 = "word " * 22
        errors, warnings = self.lint(f"\n## Work item - long line\n\n- {words_22.strip()}\n")
        self.assertEqual(errors, [])
        self.assertTrue(any("22 words" in w for w in warnings))

    def test_rejects_malformed_lody_uri_and_empty_bullet(self):
        errors, _ = self.lint("\n## Work item - bad links\n\n- [@bad](lody://session/not-a-uuid)\n- [x]\n")
        joined = "\n".join(errors)
        self.assertIn("Malformed lody session URI", joined)
        self.assertIn("Empty bullet label", joined)

    def test_rejects_doubled_bullets(self):
        body = (
            "\n## Work item - doubled\n\n"
            "- [@item](lody://session/00000000-0000-4000-8000-000000000010?workspace=localworkspace)\n"
            "  - - [ ] open thing\n"
            "  - - [x] AGENT: closed thing\n"
        )
        errors, _ = self.lint(body)
        doubled = [e for e in errors if "Doubled bullet" in e]
        self.assertEqual(len(doubled), 2)
        # single-dash bullets must not false-positive
        errors2, _ = self.lint("\n## Work item - ok\n\n- [@item](lody://session/00000000-0000-4000-8000-000000000010?workspace=localworkspace)\n  - [x] AGENT: fine\n")
        self.assertFalse(any("Doubled bullet" in e for e in errors2))

    def test_rejects_overlong_annotation(self):
        long_line = "word " * 31
        errors, _ = self.lint(f"\n## Work item - overlong\n\n- [@item](lody://session/00000000-0000-4000-8000-000000000010?workspace=localworkspace)\n  - {long_line.strip()}\n")
        self.assertTrue(any("max 30" in e for e in errors))

    def test_corpus_fragments_pass_lint(self):
        corpus_dir = pathlib.Path(__file__).resolve().parents[1] / "references" / "corpus"
        fragments = sorted(corpus_dir.glob("*.md"))
        self.assertGreaterEqual(len(fragments), 3)
        for fragment in fragments:
            with self.subTest(fragment=fragment.name):
                errors, warnings = self.lint("\n" + fragment.read_text(encoding="utf-8"))
                self.assertEqual(errors, [])
                self.assertEqual(warnings, [])


if __name__ == "__main__":
    unittest.main()
