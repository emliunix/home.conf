#!/usr/bin/env python3
"""Harvest a local day's Nowledge Mem (nmem) threads and memories to populate Daily/YYYY-MM-DD.md."""
from __future__ import annotations

import argparse
import datetime as dt
import json
import re
import subprocess
import sys
from typing import Any

TOOL_USE_PREFIX_RE = re.compile(r"^\[Used tool:\s*[^\]]+\]")


def parse_iso_utc(ts: str) -> dt.datetime | None:
    if not ts or not isinstance(ts, str):
        return None
    s = ts.strip()
    if not s:
        return None
    if s.endswith("Z"):
        s = s[:-1] + "+00:00"
    try:
        parsed = dt.datetime.fromisoformat(s)
    except ValueError:
        return None
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=dt.timezone.utc)
    return parsed.astimezone(dt.timezone.utc)


def local_day_utc_bounds(date_str: str, tz_str: str | None = None) -> tuple[dt.datetime, dt.datetime, dt.tzinfo]:
    day = dt.date.fromisoformat(date_str)
    if tz_str:
        m = re.fullmatch(r"([+-])(\d{2}):?(\d{2})", tz_str.strip())
        if not m:
            raise ValueError(f"Invalid --tz offset '{tz_str}'; expected +HH:MM or -HH:MM")
        sign = 1 if m.group(1) == "+" else -1
        offset = dt.timedelta(hours=int(m.group(2)), minutes=int(m.group(3))) * sign
        tz: dt.tzinfo = dt.timezone(offset)
    else:
        tz = dt.datetime.now().astimezone().tzinfo or dt.timezone.utc
    start_local = dt.datetime(day.year, day.month, day.day, 0, 0, 0, tzinfo=tz)
    end_local = start_local + dt.timedelta(days=1)
    return start_local.astimezone(dt.timezone.utc), end_local.astimezone(dt.timezone.utc), tz


def run_nmem(args: list[str], timeout: int = 15) -> subprocess.CompletedProcess[str]:
    try:
        return subprocess.run(["nmem", *args], capture_output=True, text=True, timeout=timeout)
    except FileNotFoundError:
        raise RuntimeError("nmem CLI not found on PATH") from None


def parse_resource_card_frontmatter(raw: str) -> dict[str, str]:
    meta: dict[str, str] = {}
    if not raw.startswith("---\n"):
        return meta
    end = raw.find("\n---\n", 4)
    if end == -1:
        return meta
    for line in raw[4:end].splitlines():
        if ":" not in line:
            continue
        k, v = line.split(":", 1)
        meta[k.strip()] = v.strip().strip('"')
    return meta


def clean_msg_snippet(text: str, limit: int = 260) -> str:
    s = (text or "").replace("\n", " ").strip()
    if "<memory-index" in s:
        idx = s.find("</memory-index>")
        if idx != -1:
            s = s[idx + len("</memory-index>") :].strip()
    if "<raft-standing-prompt-update>" in s:
        return ""
    s = re.sub(r"\s+", " ", s)
    return s[:limit]


def select_day_highlights(messages: list[dict[str, str]], max_items: int = 20) -> list[dict[str, str]]:
    """Prioritize substantive turns over tool-call traces and keep both early & late day turns."""
    substantive = [m for m in messages if not TOOL_USE_PREFIX_RE.match(m.get("snippet", ""))]
    pool = substantive if substantive else messages
    if len(pool) <= max_items:
        return pool
    head_n = max_items // 2
    tail_n = max_items - head_n
    return pool[:head_n] + pool[-tail_n:]


def harvest_day(
    date_str: str,
    tz_str: str | None = None,
    thread_limit: int = 30,
    memory_limit: int = 50,
    tail_size: int = 80,
) -> dict[str, Any]:
    start_utc, end_utc, tz = local_day_utc_bounds(date_str, tz_str)

    # 1. Threads
    p_threads = run_nmem(["-j", "threads", "list", "-n", str(thread_limit)])
    if p_threads.returncode != 0:
        raise RuntimeError(f"nmem threads list failed: {p_threads.stderr.strip()}")
    tdata = json.loads(p_threads.stdout)
    raw_threads = tdata.get("threads", tdata if isinstance(tdata, list) else [])

    active_threads: list[dict[str, Any]] = []
    for t in raw_threads:
        tid = t.get("id")
        if not tid:
            continue
        card_proc = run_nmem(["resources", "get", f"nowledgemem://thread/{tid}"])
        card_meta = parse_resource_card_frontmatter(card_proc.stdout) if card_proc.returncode == 0 else {}
        upd_dt = parse_iso_utc(card_meta.get("updated_at", ""))
        cre_dt = parse_iso_utc(card_meta.get("created_at", ""))
        latest_dt = upd_dt or cre_dt

        if latest_dt and latest_dt < start_utc:
            continue

        # Fetch tail messages to capture only messages inside [start_utc, end_utc)
        head_proc = run_nmem(["-j", "threads", "show", tid, "-n", "1"])
        total_msgs = 0
        if head_proc.returncode == 0:
            try:
                head_json = json.loads(head_proc.stdout)
                total_msgs = int(head_json.get("total_messages") or card_meta.get("message_count") or 0)
            except Exception:
                total_msgs = int(card_meta.get("message_count") or 0)

        offset = max(0, total_msgs - tail_size)
        tail_proc = run_nmem(
            ["-j", "threads", "show", tid, "--offset", str(offset), "-n", str(tail_size), "--content-limit", "350"]
        )
        day_messages: list[dict[str, str]] = []
        if tail_proc.returncode == 0:
            try:
                tail_json = json.loads(tail_proc.stdout)
                for m in tail_json.get("messages") or []:
                    mts = parse_iso_utc(str(m.get("timestamp") or m.get("created_at") or ""))
                    if mts and not (start_utc <= mts < end_utc):
                        continue
                    snippet = clean_msg_snippet(str(m.get("content") or ""))
                    if not snippet:
                        continue
                    day_messages.append(
                        {
                            "timestamp": mts.isoformat() if mts else "",
                            "role": str(m.get("role") or ""),
                            "snippet": snippet,
                        }
                    )
            except Exception:
                pass

        in_window = bool(day_messages) or (latest_dt is not None and start_utc <= latest_dt < end_utc)
        if not in_window:
            continue

        is_long_lived = cre_dt is not None and cre_dt < start_utc
        active_threads.append(
            {
                "thread_id": tid,
                "uri": f"nowledgemem://thread/{tid}",
                "title": t.get("title") or card_meta.get("title") or "",
                "source": t.get("source") or card_meta.get("source") or "",
                "created_at": card_meta.get("created_at") or str(t.get("created_at") or ""),
                "updated_at": card_meta.get("updated_at") or "",
                "is_long_lived": is_long_lived,
                "total_messages": total_msgs,
                "summary": "" if is_long_lived else (card_meta.get("summary") or ""),
                "stale_summary_omitted": is_long_lived and bool(card_meta.get("summary")),
                "day_message_count": len(day_messages),
                "day_highlights": select_day_highlights(day_messages, max_items=20),
            }
        )

    # 2. Memories in [start_utc, end_utc)
    p_mems = run_nmem(["-j", "memories", "list", "-n", str(memory_limit)])
    if p_mems.returncode != 0:
        raise RuntimeError(f"nmem memories list failed: {p_mems.stderr.strip()}")
    mdata = json.loads(p_mems.stdout)
    raw_mems = mdata.get("memories", mdata if isinstance(mdata, list) else [])

    day_memories: list[dict[str, Any]] = []
    for m in raw_mems:
        mid = m.get("id")
        cts = parse_iso_utc(str(m.get("created_at") or m.get("updated_at") or ""))
        if not mid or not cts:
            continue
        if not (start_utc <= cts < end_utc):
            continue
        show_proc = run_nmem(["-j", "memories", "show", str(mid)])
        full = m
        if show_proc.returncode == 0:
            try:
                full = json.loads(show_proc.stdout)
            except Exception:
                full = m
        src = str(full.get("source") or "")
        snippet_limit = 550 if src != "agent" else 280
        day_memories.append(
            {
                "memory_id": mid,
                "uri": f"nowledgemem://memory/{mid}",
                "title": full.get("title") or m.get("title") or "",
                "unit_type": full.get("unit_type") or m.get("unit_type") or "",
                "source": src,
                "created_at": cts.isoformat(),
                "snippet": re.sub(r"\s+", " ", str(full.get("content") or "")).strip()[:snippet_limit],
            }
        )

    return {
        "date": date_str,
        "timezone": str(tz),
        "window_utc": {"start": start_utc.isoformat(), "end": end_utc.isoformat()},
        "thread_count": len(active_threads),
        "threads": active_threads,
        "memory_count": len(day_memories),
        "memories": day_memories,
    }


def format_harvest_text(data: dict[str, Any]) -> str:
    lines: list[str] = []
    lines.append(
        f"Date: {data['date']} ({data['timezone']})  UTC window: {data['window_utc']['start']} .. {data['window_utc']['end']}"
    )
    lines.append(f"\n=== Synced Threads Active on {data['date']} ({data['thread_count']}) ===")
    for t in data["threads"]:
        if t.get("is_long_lived"):
            created_day = str(t.get("created_at") or "")[:10]
            lines.append(
                f"- [LONG-LIVED created {created_day} — title/summary may be stale; use ONLY day_highlights below] {t['title']}"
            )
        else:
            lines.append(f"- {t['title']}")
        lines.append(
            f"  URI: {t['uri']}  (source={t['source']}, total_msgs={t['total_messages']}, day_msgs={t['day_message_count']}, updated={t['updated_at']})"
        )
        if t["summary"] and not t.get("is_long_lived"):
            lines.append(f"  Summary: {t['summary'][:360]}")
        highlights = t.get("day_highlights") or []
        shown = highlights[:12] if t.get("is_long_lived") else highlights[:10]
        for h in shown:
            lines.append(f"    [{h['timestamp']}] {h['role']}: {h['snippet'][:220]}")

    lines.append(f"\n=== Memories Created on {data['date']} ({data['memory_count']}) ===")
    for m in data["memories"]:
        lines.append(f"- [{m['unit_type']}|src={m['source']}] {m['title']}")
        lines.append(f"  URI: {m['uri']}  ({m['created_at']})")
        if m["snippet"]:
            lines.append(f"  Snippet: {m['snippet'][:360]}")
    return "\n".join(lines)


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(
        description="Harvest local-day Nowledge Mem (nmem) threads and memories to populate Daily/YYYY-MM-DD.md."
    )
    p.add_argument("--date", default=dt.date.today().isoformat(), help="Local date YYYY-MM-DD (default: today)")
    p.add_argument("--tz", default=None, help="Explicit timezone offset like +08:00 (default: system local tz)")
    p.add_argument("--thread-limit", type=int, default=30)
    p.add_argument("--memory-limit", type=int, default=50)
    p.add_argument("--tail-size", type=int, default=80)
    p.add_argument("-j", "--json", action="store_true", help="Output raw JSON")
    return p


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    try:
        data = harvest_day(
            date_str=args.date,
            tz_str=args.tz,
            thread_limit=args.thread_limit,
            memory_limit=args.memory_limit,
            tail_size=args.tail_size,
        )
    except RuntimeError as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 2
    if args.json:
        print(json.dumps(data, ensure_ascii=False, indent=2))
        return 0
    print(format_harvest_text(data))
    return 0


if __name__ == "__main__":
    sys.exit(main())
