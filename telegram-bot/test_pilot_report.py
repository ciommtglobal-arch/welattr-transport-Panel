import json
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path

from pilot_report import (
    REPORT_DISABLED,
    REPORT_DUPLICATE,
    REPORT_FUTURE,
    REPORT_INVALID,
    REPORT_MISSING,
    REPORT_STALE,
    get_pilot_report_text,
)


class PilotReportTests(unittest.TestCase):
    def setUp(self):
        self.now = datetime(2026, 12, 13, 0, 0, tzinfo=timezone.utc)
        self.temp_dir = tempfile.TemporaryDirectory()
        self.path = Path(self.temp_dir.name) / "summary.json"

    def tearDown(self):
        self.temp_dir.cleanup()

    def summary(self, **overrides):
        data = {
            "reviewed_by": "CIO",
            "reviewed_at": (self.now - timedelta(hours=1)).isoformat(),
            "valid_until": (self.now + timedelta(hours=1)).isoformat(),
            "items": ["Test pilot remains non-live."],
        }
        data.update(overrides)
        return data

    def write(self, text):
        self.path.write_text(text, encoding="utf-8")

    def render(self, data=None, raw=None):
        if raw is not None:
            self.write(raw)
        elif data is not None:
            self.write(json.dumps(data))
        return get_pilot_report_text(enabled=True, path=self.path, now=self.now)

    def test_disabled_by_default_message_does_not_read_summary(self):
        self.assertEqual(
            get_pilot_report_text(enabled=False, path=self.path, now=self.now),
            REPORT_DISABLED,
        )
        self.assertFalse(self.path.exists())

    def test_missing_summary_is_explicit(self):
        self.assertEqual(self.render(), REPORT_MISSING)

    def test_stale_summary_is_not_shown(self):
        data = self.summary(valid_until=(self.now - timedelta(seconds=1)).isoformat())
        self.assertEqual(self.render(data), REPORT_STALE)

    def test_future_review_date_is_not_shown(self):
        data = self.summary(reviewed_at=(self.now + timedelta(seconds=1)).isoformat())
        self.assertEqual(self.render(data), REPORT_FUTURE)

    def test_invalid_or_sensitive_summary_is_not_shown(self):
        invalid_reviewer = self.summary(reviewed_by="unknown")
        self.assertEqual(self.render(invalid_reviewer), REPORT_INVALID)
        sensitive = self.summary(items=["Contact person: test@example.com"])
        self.assertEqual(self.render(sensitive), REPORT_INVALID)

    def test_duplicate_summary_content_is_not_shown(self):
        repeated = self.summary(items=["Same status.", " same   status. "])
        self.assertEqual(self.render(repeated), REPORT_DUPLICATE)

    def test_duplicate_json_fields_are_not_shown(self):
        raw = (
            '{"reviewed_by":"CIO","reviewed_by":"CIO",'
            '"reviewed_at":"2026-12-12T23:00:00+00:00",'
            '"valid_until":"2026-12-13T01:00:00+00:00",'
            '"items":["Safe status."]}'
        )
        self.assertEqual(self.render(raw=raw), REPORT_DUPLICATE)

    def test_success_is_dated_and_explicitly_not_live(self):
        text = self.render(self.summary())
        self.assertIn("2026-12-12 23:00 UTC", text)
        self.assertIn("2026-12-13 01:00 UTC", text)
        self.assertIn("canlı sistem durumu değildir", text)
        self.assertIn("Test pilot remains non-live.", text)


if __name__ == "__main__":
    unittest.main()
