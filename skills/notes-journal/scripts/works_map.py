#!/usr/bin/env python3
"""Harvest daily Nowledge Mem (nmem) activity and lint works-map daily notes."""
from __future__ import annotations

import argparse
import datetime as dt
import json
import pathlib
import re
import subprocess
import sys
from typing import Any

LINK_RE = re.compile(r"\[([^\]]+)\]\(([^)]+)\)")
WIKILINK_RE = re.compile(r"\[\[([^\]|]+)(?:\|([^\]]+))?\]\]")
CHECKBOX_RE = re.compile(r"^\s*-\s+\[[ xX/-]\]\s+")
BULLET_RE = re.compile(r"^( *)(-\s+)(.+)$")
UUID_RE = re.compile(r"\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b", re.I)
RAW_NMEM_TAG_RE = re.compile(r"`?nmem:[A-Za-z0-9_-]+`?")
TIMESTAMP_RE = re.compile(r"(?<![\d./:])(?:[01]?\d|2[0-3]):[0-5]\d(?::[0-5]\d)?(?!\d)")
TOOL_USE_PREFIX_RE = re.compile(r"^\[Used tool:\s*[^\]]+\]")
WORK_MAP_HEADING = "## Work map"
WORK_ITEM_HEADING_PREFIX = "## Work item - "
WORK_ITEM_HEADING_RE = re.compile(r"^## Work item - (.+)$")
CHECKBOX_MARK_RE = re.compile(r"^\[[ xX/-]\]\s*")
BOLD_LEAD_IN_RE = re.compile(r"^\*\*[^*\n]+:\*\*")
BOLD_SPAN_RE = re.compile(r"\*\*[^*\n]+\*\*")
INLINE_EMPHASIS_RE = re.compile(r"(\*\*[^*\n]+\*\*|`[^`\n]+`|\*[^*\n]+\*|\$[^$\n]+\$)")
LODY_SESSION_RE = re.compile(
    r"^lody://session/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-"
    r"[0-9a-fA-F]{4}-[0-9a-fA-F]{12}(\?workspace=[A-Za-z0-9]+)?$"
)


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


def parse_frontmatter(text: str) -> tuple[dict[str, Any] | None, str, list[str]]:
    errors: list[str] = []
    if not text.startswith("---\n"):
        return None, text, ["Missing YAML frontmatter opening '---' on line 1"]
    end = text.find("\n---\n", 4)
    if end == -1:
        return None, text, ["Unterminated YAML frontmatter (missing closing '---')"]
    fm_raw = text[4:end]
    body = text[end + 5 :]

    fm: dict[str, Any] = {}
    current_list_key: str | None = None
    for idx, line in enumerate(fm_raw.splitlines(), start=2):
        if not line.strip() or line.lstrip().startswith("#"):
            continue
        if re.match(r"^\s*-\s+", line):
            if current_list_key is None:
                errors.append(f"Line {idx}: YAML list item without a parent key")
                continue
            val = re.sub(r"^\s*-\s+", "", line).strip().strip('"').strip("'")
            fm.setdefault(current_list_key, []).append(val)
            continue
        current_list_key = None
        if ":" not in line:
            errors.append(f"Line {idx}: Invalid YAML frontmatter line '{line}'")
            continue
        key, raw_val = line.split(":", 1)
        key = key.strip()
        val_s = raw_val.strip()
        if not val_s:
            fm[key] = []
            current_list_key = key
        elif val_s.startswith("[") and val_s.endswith("]"):
            items = [x.strip().strip('"').strip("'") for x in val_s[1:-1].split(",") if x.strip()]
            fm[key] = items
        else:
            is_quoted = (val_s.startswith('"') and val_s.endswith('"')) or (
                val_s.startswith("'") and val_s.endswith("'")
            )
            fm[key] = val_s[1:-1] if is_quoted else val_s
            fm[f"__quoted_{key}"] = is_quoted
    return fm, body, errors


def visible_text_and_links(bullet_content: str) -> tuple[str, list[tuple[str, str]]]:
    links = LINK_RE.findall(bullet_content)
    vis = LINK_RE.sub(r"\1", bullet_content)
    vis = WIKILINK_RE.sub(lambda m: m.group(2) or m.group(1), vis)
    return vis.strip(), links


def verify_nowledgemem_uri(uri: str) -> tuple[bool, str]:
    if not (
        uri.startswith("nowledgemem://thread/")
        or uri.startswith("nowledgemem://memory/")
        or uri.startswith("nowledgemem://source/")
    ):
        return False, f"Unsupported nowledgemem URI path '{uri}' (expected thread/<id>, memory/<id>, or source/<id>)"
    proc = run_nmem(["resources", "get", uri])
    if proc.returncode == 0 and proc.stdout.strip() and "not found" not in proc.stdout.lower()[:120]:
        return True, ""
    if uri.startswith("nowledgemem://memory/"):
        mid = uri.split("nowledgemem://memory/", 1)[1]
        mproc = run_nmem(["memories", "show", mid])
        if mproc.returncode == 0 and mproc.stdout.strip():
            return True, ""
    return False, (proc.stderr.strip() or proc.stdout.strip()[:120] or "resource lookup failed")


def lint_works_map(path: pathlib.Path, verify_uris: bool = False) -> tuple[list[str], list[str]]:
    errors: list[str] = []
    warnings: list[str] = []

    if not path.exists():
        return [f"File does not exist: {path}"], []

    text = path.read_text(encoding="utf-8")
    fm, body, fm_errors = parse_frontmatter(text)
    errors.extend(fm_errors)

    expected_date = path.stem if re.fullmatch(r"\d{4}-\d{2}-\d{2}", path.stem) else None
    if fm is not None:
        title = fm.get("title")
        date_val = fm.get("date")
        tags = fm.get("tags")
        if not title:
            errors.append("Frontmatter missing 'title'")
        elif expected_date and str(title) != expected_date:
            errors.append(f"Frontmatter title '{title}' does not match filename date '{expected_date}'")
        if fm.get("__quoted_title") is False and re.fullmatch(r"\d{4}-\d{2}-\d{2}", str(title or "")):
            errors.append("Frontmatter 'title' must be quoted (title: \"YYYY-MM-DD\") so YAML keeps it as a string")
        if not date_val or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", str(date_val)):
            errors.append(f"Frontmatter 'date' must be YYYY-MM-DD (got '{date_val}')")
        elif expected_date and str(date_val) != expected_date:
            errors.append(f"Frontmatter date '{date_val}' does not match filename date '{expected_date}'")
        tag_list = tags if isinstance(tags, list) else ([tags] if tags else [])
        if "daily" not in tag_list:
            errors.append("Frontmatter 'tags' must include 'daily'")

    fm_line_count = text[: text.find("\n---\n", 4) + 5].count("\n") if fm is not None else 0
    bullet_nodes: list[dict[str, Any]] = []
    prev_level = 0
    root_seen = False
    section: str | None = None
    section_bullet_seen = False
    work_map_seen = False
    seen_work_items: set[str] = set()
    current_section_heading: str | None = None
    current_section_lineno = 0

    def finalize_section() -> None:
        if section == "work_item" and not section_bullet_seen and current_section_heading:
            errors.append(f"Line {current_section_lineno}: '{current_section_heading}' has zero bullets")

    for offset_idx, raw_line in enumerate(body.splitlines(), start=1):
        lineno = fm_line_count + offset_idx
        stripped = raw_line.strip()
        if not stripped:
            continue
        if stripped.startswith("# ") and not root_seen:
            root_seen = True
            if expected_date and stripped != f"# {expected_date}":
                errors.append(f"Line {lineno}: H1 must be '# {expected_date}' to match the filename")
            continue
        if not root_seen:
            errors.append(f"Line {lineno}: Content appears before the required '# {expected_date or 'YYYY-MM-DD'}' root")
            continue

        if stripped == WORK_MAP_HEADING:
            finalize_section()
            if work_map_seen:
                errors.append(f"Line {lineno}: Duplicate '{WORK_MAP_HEADING}' section")
            work_map_seen = True
            section = "work_map"
            current_section_heading = stripped
            current_section_lineno = lineno
            prev_level = 0
            section_bullet_seen = False
            continue
        wi_match = WORK_ITEM_HEADING_RE.match(stripped)
        if wi_match:
            finalize_section()
            topic = wi_match.group(1).strip()
            if not topic:
                errors.append(f"Line {lineno}: '{WORK_ITEM_HEADING_PREFIX}<topic>' must have a non-empty topic")
            else:
                topic_key = topic.casefold()
                if topic_key in seen_work_items:
                    errors.append(f"Line {lineno}: Duplicate work item topic '{topic}'")
                seen_work_items.add(topic_key)
            if not work_map_seen:
                errors.append(f"Line {lineno}: '{stripped}' appears before '{WORK_MAP_HEADING}'")
            section = "work_item"
            current_section_heading = stripped
            current_section_lineno = lineno
            prev_level = 0
            section_bullet_seen = False
            continue
        if stripped.startswith("#"):
            finalize_section()
            section = None
            current_section_heading = None
            current_section_lineno = 0
            prev_level = 0
            section_bullet_seen = False
            continue
        if section is None:
            errors.append(f"Line {lineno}: Content is outside '{WORK_MAP_HEADING}' and '{WORK_ITEM_HEADING_PREFIX}<topic>'")
            continue
        if stripped.startswith(">"):
            errors.append(f"Line {lineno}: Callouts/blockquotes ('{stripped[:40]}') are not allowed in a works-map note")
            continue
        if stripped.startswith("|"):
            errors.append(f"Line {lineno}: Markdown tables are not allowed in a works-map note")
            continue
        if CHECKBOX_RE.match(raw_line) and section != "work_item":
            errors.append(
                f"Line {lineno}: Task checkboxes ('- [ ]' / '- [x]') are only allowed inside '{WORK_ITEM_HEADING_PREFIX}<topic>' sections"
            )
            continue

        m = BULLET_RE.match(raw_line)
        if not m:
            errors.append(f"Line {lineno}: Non-bullet prose line is not allowed ('{stripped[:60]}')")
            continue

        content_check = CHECKBOX_MARK_RE.sub("", m.group(3).strip()).strip() if section == "work_item" else m.group(3).strip()
        if re.match(r"^-\s", content_check):
            errors.append(
                f"Line {lineno}: Doubled bullet ('- - ...'); a single '-' carries the bullet, remove the extra one"
            )

        spaces = len(m.group(1))
        content = m.group(3).strip()
        if section == "work_item":
            content = CHECKBOX_MARK_RE.sub("", content).strip()

        if spaces == 0:
            level = 0
        else:
            if spaces % 2 != 0:
                errors.append(f"Line {lineno}: Indentation ({spaces} spaces) is not a multiple of 2")
            level = max(1, spaces // 2)
            if not section_bullet_seen:
                errors.append(f"Line {lineno}: First bullet in a section must be unindented")
            elif level > prev_level + 1:
                errors.append(f"Line {lineno}: Skipped indentation level from {prev_level} to {level}")
        if section == "work_map" and level > 1:
            errors.append(
                f"Line {lineno}: Work map bullet nested deeper than 2 levels (level {level}); "
                f"keep '{WORK_MAP_HEADING}' shallow (topic + key briefs) and put details in '{WORK_ITEM_HEADING_PREFIX}<topic>'"
            )
        prev_level = level
        section_bullet_seen = True

        if RAW_NMEM_TAG_RE.search(LINK_RE.sub(r"\1", content)):
            errors.append(
                f"Line {lineno}: Inline 'nmem:<id>' tag in visible text; use Markdown hyperlink '[keywords](nowledgemem://...)' instead"
            )

        vis, links = visible_text_and_links(content)
        if not vis:
            errors.append(f"Line {lineno}: Empty bullet label")
            continue

        if BOLD_LEAD_IN_RE.match(vis):
            errors.append(f"Line {lineno}: Bold lead-ins are not allowed; use a plain keyword or finding")
        else:
            bold_spans = BOLD_SPAN_RE.findall(vis)
            if len(bold_spans) > 2:
                warnings.append(
                    f"Line {lineno}: Bullet has {len(bold_spans)} bold spans (max 2; bold only key verdicts/keywords)"
                )
            elif len(bold_spans) == 1 and bold_spans[0] == vis and len(vis.split()) > 3:
                warnings.append(
                    f"Line {lineno}: Entire bullet is bolded; bold only the anchor keyword or verdict"
                )

        if UUID_RE.search(vis):
            errors.append(f"Line {lineno}: Raw UUID exposed in visible bullet text ('{vis[:60]}')")
        if "://" in vis:
            errors.append(
                f"Line {lineno}: Bare URL exposed in visible bullet text ('{vis[:60]}'); wrap in '[keywords](uri)'"
            )
        if TIMESTAMP_RE.search(vis):
            errors.append(f"Line {lineno}: Timestamp ('HH:MM') not allowed in works-map bullets: '{vis}'")

        words = [w for w in re.split(r"\s+", vis) if w]
        if section == "work_item":
            if len(words) > 30:
                errors.append(
                    f"Line {lineno}: Work-item bullet has {len(words)} words (max 30 for annotation clauses): '{vis}'"
                )
            elif len(words) > 20:
                warnings.append(f"Line {lineno}: Work-item bullet has {len(words)} words (prefer <=12 for facts/findings, <=20 for questions): '{vis}'")
        elif len(words) > 10:
            errors.append(
                f"Line {lineno}: Bullet has {len(words)} words (max 10 for keywords-lineage style): '{vis}'"
            )
        elif len(words) > 8:
            warnings.append(f"Line {lineno}: Bullet has {len(words)} words (prefer 2-8 words): '{vis}'")

        if section != "work_item" and vis.endswith(".") and not re.search(r"\.[a-z0-9]{1,5}$", vis):
            errors.append(f"Line {lineno}: Prose period at end of keyword bullet: '{vis}'")

        for label, target in links:
            if not label.strip():
                errors.append(f"Line {lineno}: Empty hyperlink label for target '{target}'")
            if target.startswith("nowledgemem://"):
                if not re.match(r"^nowledgemem://(thread|memory|source)/[A-Za-z0-9._~-]+$", target):
                    errors.append(f"Line {lineno}: Malformed nowledgemem URI '{target}'")
            elif target.startswith("lody://"):
                if section != "work_item":
                    errors.append(
                        f"Line {lineno}: 'lody://' links are only allowed inside '{WORK_ITEM_HEADING_PREFIX}<topic>' sections"
                    )
                elif not LODY_SESSION_RE.match(target):
                    errors.append(
                        f"Line {lineno}: Malformed lody session URI '{target}' "
                        f"(expected 'lody://session/<uuid>' or 'lody://session/<uuid>?workspace=<id>')"
                    )
            elif target.startswith("http://") or target.startswith("https://"):
                if section != "work_item":
                    warnings.append(f"Line {lineno}: External HTTP URL '{target}' used instead of 'nowledgemem://...'")
            elif section == "work_item":
                if not target.strip() or any(ch.isspace() for ch in target.strip()):
                    errors.append(f"Line {lineno}: Malformed hyperlink target '{target}'")
            else:
                errors.append(
                    f"Line {lineno}: Unexpected link target scheme '{target}' "
                    f"(expected 'nowledgemem://thread/<id>' / 'nowledgemem://memory/<id>', "
                    f"or clean hyperlinks inside '{WORK_ITEM_HEADING_PREFIX}<topic>')"
                )

        bullet_nodes.append(
            {
                "lineno": lineno,
                "level": level,
                "visible": vis,
                "links": links,
                "work_item": section == "work_item",
                "has_emphasis": bool(INLINE_EMPHASIS_RE.search(vis)),
            }
        )

    finalize_section()

    if not root_seen:
        errors.append(f"Missing required '# {expected_date or 'YYYY-MM-DD'}' root heading")
    if not any(not node["work_item"] for node in bullet_nodes):
        errors.append("Work map section has zero keyword bullets")
        return errors, warnings

    work_map_nodes = [node for node in bullet_nodes if not node["work_item"]]
    if len(work_map_nodes) >= 5 and not any(node["has_emphasis"] for node in work_map_nodes):
        warnings.append(
            "Work map uses no Markdown emphasis (**bold** keywords, `code` literals, *italic* caveats); "
            "highlight key anchors for 5-second scannability"
        )

    # Group into root trees (per section) and ensure each tree carries its section's link kind
    trees: list[list[dict[str, Any]]] = []
    for node in bullet_nodes:
        if node["level"] == 0 or not trees or trees[-1][0]["work_item"] != node["work_item"]:
            trees.append([node])
        else:
            trees[-1].append(node)

    seen_uris: set[str] = set()
    for tree in trees:
        root = tree[0]
        if root["work_item"]:
            # Work-item trees may be plain working-memory thoughts or link via any clean scheme;
            # still collect any nowledgemem:// URIs inside them for --verify-uris.
            seen_uris.update(
                target for n in tree for _, target in n["links"] if target.startswith("nowledgemem://")
            )
        else:
            tree_nmem_links = [
                target for n in tree for _, target in n["links"] if target.startswith("nowledgemem://")
            ]
            if not tree_nmem_links:
                errors.append(
                    f"Line {root['lineno']}: Root lineage '{root['visible']}' has no 'nowledgemem://' hyperlink on the root or any child bullet"
                )
            seen_uris.update(tree_nmem_links)

    if verify_uris and seen_uris:
        for uri in sorted(seen_uris):
            ok, reason = verify_nowledgemem_uri(uri)
            if not ok:
                errors.append(f"Unresolvable URI '{uri}': {reason}")

    return errors, warnings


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


def cmd_harvest(args: argparse.Namespace) -> int:
    try:
        data = harvest_day(
        date_str=args.date,
        tz_str=args.tz,
        thread_limit=args.thread_limit,
        memory_limit=args.memory_limit,
        tail_size=args.tail_size,
        )
    except RuntimeError as exc:
        print(f"ERROR: {exc}")
        return 2
    if args.json:
        print(json.dumps(data, ensure_ascii=False, indent=2))
        return 0
    print(format_harvest_text(data))
    return 0


def cmd_lint(args: argparse.Namespace) -> int:
    try:
        errors, warnings = lint_works_map(pathlib.Path(args.path), verify_uris=args.verify_uris)
    except RuntimeError as exc:
        print(f"ERROR: {exc}")
        return 2
    for w in warnings:
        print(f"WARN: {w}")
    for e in errors:
        print(f"ERROR: {e}")
    if errors:
        print(f"FAILED: {len(errors)} error(s), {len(warnings)} warning(s)")
        return 1
    print(f"OK: {args.path} passed works-map lint ({len(warnings)} warning(s))")
    return 0


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(description="Harvest nmem daily activity and lint works-map daily notes.")
    sub = p.add_subparsers(dest="cmd", required=True)

    ph = sub.add_parser("harvest", help="Harvest local-day threads and memories from nmem")
    ph.add_argument("--date", default=dt.date.today().isoformat(), help="Local date YYYY-MM-DD (default: today)")
    ph.add_argument("--tz", default=None, help="Explicit timezone offset like +08:00 (default: system local tz)")
    ph.add_argument("--thread-limit", type=int, default=30)
    ph.add_argument("--memory-limit", type=int, default=50)
    ph.add_argument("--tail-size", type=int, default=80)
    ph.add_argument("-j", "--json", action="store_true", help="Output raw JSON")
    ph.set_defaults(func=cmd_harvest)

    pl = sub.add_parser("lint", help="Validate a Daily/YYYY-MM-DD.md works-map note")
    pl.add_argument("path", help="Path to Markdown note")
    pl.add_argument("--verify-uris", action="store_true", help="Verify every nowledgemem:// URI resolves via nmem CLI")
    pl.set_defaults(func=cmd_lint)
    return p


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    return args.func(args)


if __name__ == "__main__":
    sys.exit(main())
