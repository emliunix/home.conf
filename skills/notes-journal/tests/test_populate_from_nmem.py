#!/usr/bin/env python3
"""Unit tests for populate_from_nmem.py."""
from __future__ import annotations

import importlib.util
import pathlib
import unittest

SCRIPT = pathlib.Path(__file__).resolve().parents[1] / "scripts" / "populate_from_nmem.py"
spec = importlib.util.spec_from_file_location("populate_from_nmem", SCRIPT)
assert spec and spec.loader
pop = importlib.util.module_from_spec(spec)
spec.loader.exec_module(pop)


class TimezoneBoundsTest(unittest.TestCase):
    def test_cst_bounds(self):
        start_utc, end_utc, _ = pop.local_day_utc_bounds("2026-11-25", "+08:00")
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
        rendered = pop.format_harvest_text(sample)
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
        selected = pop.select_day_highlights(msgs, max_items=10)
        self.assertEqual(len(selected), 10)
        self.assertEqual(selected[0]["snippet"], "early kernel runbook fix")
        self.assertEqual(selected[-1]["snippet"], "late digest verification")
        self.assertFalse(any(m["snippet"].startswith("[Used tool:") for m in selected))


if __name__ == "__main__":
    unittest.main()
