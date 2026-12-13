"""Read and validate a local, human-reviewed TEST pilot summary."""

from __future__ import annotations

import json
import re
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

DEFAULT_SUMMARY_PATH = Path(__file__).with_name("pilot_report_summary.json")

REPORT_DISABLED = "Özel pilot raporu şu anda kapalı."
REPORT_MISSING = "CIO tarafından gözden geçirilmiş yerel özet bulunamadı; rapor gösterilmedi."
REPORT_STALE = "Yerel pilot özetinin geçerlilik süresi dolmuş; rapor gösterilmedi."
REPORT_FUTURE = "Yerel pilot özetinin inceleme tarihi gelecekte; rapor gösterilmedi."
REPORT_DUPLICATE = "Yerel pilot özeti yinelenen içerik taşıyor; rapor gösterilmedi."
REPORT_INVALID = "Yerel pilot özeti geçersiz veya hassas içerik taşıyor; rapor gösterilmedi."

_EXPECTED_KEYS = {"reviewed_by", "reviewed_at", "valid_until", "items"}
_EMAIL_RE = re.compile(r"\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b", re.IGNORECASE)
_URL_RE = re.compile(r"(?:https?://|www\.)", re.IGNORECASE)
_SECRET_RE = re.compile(
    r"\b(?:api[_ -]?key|token|secret|password|parola|şifre|bearer)\b\s*[:= ]",
    re.IGNORECASE,
)
_BOT_TOKEN_RE = re.compile(r"\b\d{6,12}:[A-Za-z0-9_-]{20,}\b")
_LONG_NUMBER_RE = re.compile(r"(?<!\d)\+?\d[\d\s().-]{6,}\d(?!\d)")
_CLERK_ID_RE = re.compile(r"\buser_[A-Za-z0-9]{8,}\b", re.IGNORECASE)
_HANDLE_RE = re.compile(r"(?<!\w)@[A-Za-z][A-Za-z0-9_]{4,}\b")


class _DuplicateSummary(Exception):
    pass


def _unique_object(pairs: list[tuple[str, Any]]) -> dict[str, Any]:
    result: dict[str, Any] = {}
    for key, value in pairs:
        if key in result:
            raise _DuplicateSummary
        result[key] = value
    return result


def _parse_timestamp(value: Any) -> datetime:
    if not isinstance(value, str):
        raise ValueError("timestamp must be a string")
    timestamp = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if timestamp.tzinfo is None:
        raise ValueError("timestamp must include a timezone")
    return timestamp.astimezone(timezone.utc)


def _contains_sensitive_text(value: str) -> bool:
    return any(
        pattern.search(value)
        for pattern in (
            _EMAIL_RE,
            _URL_RE,
            _SECRET_RE,
            _BOT_TOKEN_RE,
            _LONG_NUMBER_RE,
            _CLERK_ID_RE,
            _HANDLE_RE,
        )
    )


def _validate_summary(data: Any, now: datetime) -> tuple[datetime, datetime, list[str]]:
    if not isinstance(data, dict) or set(data) != _EXPECTED_KEYS:
        raise ValueError("unexpected summary shape")
    if data["reviewed_by"] != "CIO":
        raise ValueError("summary is not marked as CIO reviewed")

    reviewed_at = _parse_timestamp(data["reviewed_at"])
    valid_until = _parse_timestamp(data["valid_until"])
    if reviewed_at > now:
        raise OverflowError("review timestamp is in the future")
    if valid_until <= reviewed_at:
        raise ValueError("invalid validity interval")
    if valid_until <= now:
        raise TimeoutError("summary is stale")

    items = data["items"]
    if not isinstance(items, list) or not 1 <= len(items) <= 6:
        raise ValueError("summary must contain 1 to 6 items")

    normalized_items: set[str] = set()
    safe_items: list[str] = []
    total_length = 0
    for item in items:
        if not isinstance(item, str):
            raise ValueError("summary item must be text")
        cleaned = " ".join(item.split())
        if not cleaned or len(cleaned) > 220 or any(ord(char) < 32 for char in cleaned):
            raise ValueError("invalid summary item")
        if _contains_sensitive_text(cleaned):
            raise ValueError("sensitive content")
        normalized = cleaned.casefold()
        if normalized in normalized_items:
            raise _DuplicateSummary
        normalized_items.add(normalized)
        safe_items.append(cleaned)
        total_length += len(cleaned)
    if total_length > 1200:
        raise ValueError("summary is too long")
    return reviewed_at, valid_until, safe_items


def get_pilot_report_text(
    *,
    enabled: bool,
    path: Path = DEFAULT_SUMMARY_PATH,
    now: datetime | None = None,
) -> str:
    """Return a safe local status message; this function performs no network I/O."""
    if not enabled:
        return REPORT_DISABLED

    current_time = (now or datetime.now(timezone.utc)).astimezone(timezone.utc)
    try:
        with path.open("r", encoding="utf-8") as summary_file:
            data = json.load(summary_file, object_pairs_hook=_unique_object)
        reviewed_at, valid_until, items = _validate_summary(data, current_time)
    except FileNotFoundError:
        return REPORT_MISSING
    except _DuplicateSummary:
        return REPORT_DUPLICATE
    except OverflowError:
        return REPORT_FUTURE
    except TimeoutError:
        return REPORT_STALE
    except (OSError, UnicodeError, json.JSONDecodeError, TypeError, ValueError):
        return REPORT_INVALID

    reviewed_label = reviewed_at.strftime("%Y-%m-%d %H:%M UTC")
    valid_label = valid_until.strftime("%Y-%m-%d %H:%M UTC")
    lines = [
        "MMT GLOBAL — ÖZEL TEST PİLOTU RAPORU",
        "Tarihli yerel özet; canlı sistem durumu değildir.",
        f"CIO incelemesi: {reviewed_label}",
        f"Geçerlilik sonu: {valid_label}",
        "",
        *[f"• {item}" for item in items],
    ]
    return "\n".join(lines)
