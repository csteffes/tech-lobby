"""Compare selected records with the last approved release before publishing."""
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from scripts.release import review_changes

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import publish_refresh


class HearingReviewTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.old, self.new = (Path(temp.name) / name for name in ("old", "new"))
        self.event = dict(id="119-house-11", bills=["hr1", "hr2"], committees=["a", "b"])
        self.volume = dict(id="119-house-22", meeting=self.event["id"], committees=["House Committee"])
        self.write(self.old)

    def write(self, path, events=None, volumes=None):
        path.mkdir(exist_ok=True)
        files = {
            "committee-meetings": {"meetings": events if events is not None else [self.event]},
            "printed-hearings": {"volumes": volumes if volumes is not None else [self.volume]},
            "snapshot": {"companies": [], "periods": []},
            "bills": {"bills": []}, "fec": {"orgGifts": []},
            "federal-register": [{"id": "1"}], "evidence": {"claims": []},
        }
        for name, data in files.items():
            (path / f"{name}.json").write_text(json.dumps(data))

    def test_same_count_replacement_requires_review_only_until_approved(self):
        self.write(self.new, [dict(self.event, id="119-house-1")], [dict(self.volume, id="119-house-2")])
        changes = review_changes(self.old, self.new)
        self.assertEqual(len(changes), 2)
        self.assertIn(self.event["id"], changes[0])
        self.assertIn(self.volume["id"], changes[1])
        self.assertEqual(review_changes(self.new, self.new), [])

    def test_association_changes_require_review(self):
        self.write(self.new, [dict(self.event, bills=["hr2"], committees=["b"])],
                   [dict(self.volume, meeting=None, committees=["Other Committee"])])
        changes = review_changes(self.old, self.new)
        self.assertEqual(len(changes), 4)
        for field in ("bills", "committees", "meeting"):
            self.assertTrue(any(f"revised {field} " in change for change in changes))
        self.write(self.new, volumes=[dict(self.volume, meeting="119-senate-11")])
        self.assertEqual(len(review_changes(self.old, self.new)), 1)

    def test_new_selections_metadata_and_ordering_stay_automatic(self):
        event = dict(self.event, bills=["hr2", "hr1"], committees=["b", "a"], status="Updated")
        self.write(self.new, [dict(event, id="119-house-33"), event],
                   [dict(self.volume, id="119-house-44"), dict(self.volume, pdf="new")])
        self.assertEqual(review_changes(self.old, self.new), [])


class ReviewAlertTests(unittest.TestCase):
    def test_normal_quarter_close_hold_does_not_mark_review(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            digest = root / ".cache/refresh/digest.md"
            digest.parent.mkdir(parents=True)
            digest.write_text("Checked")
            output = root / "outputs"
            report = dict(id="id", offline=False, groups=["core"], failures=[], review=[],
                          held=["New quarter awaits two live checks and the seven-day close window"])
            env = dict(GITHUB_REF="refs/heads/main", GITHUB_EVENT_NAME="schedule", GITHUB_SHA="main",
                       GITHUB_OUTPUT=str(output))
            with (patch.dict(os.environ, env, clear=True), patch.object(publish_refresh, "ROOT", root),
                  patch.object(publish_refresh, "read", return_value=report), patch.object(publish_refresh, "note"),
                  patch.object(publish_refresh, "verify", return_value="id"),
                  patch.object(publish_refresh, "git", return_value="main") as git,
                  patch.object(publish_refresh.subprocess, "run") as smoke):
                git.side_effect = lambda *args: "data/release.json" if args[0] == "diff" else "main"
                publish_refresh.main()
            self.assertFalse(output.exists())
            self.assertTrue(any(c.args == ("push", "origin", "HEAD:refs/heads/main") for c in git.call_args_list))
            smoke.assert_called_once()

    def test_alert_names_this_attempt_after_staging(self):
        with (patch.dict(os.environ, GITHUB_RUN_ID="123", GITHUB_RUN_ATTEMPT="2"),
              patch.object(publish_refresh, "git", side_effect=["", "staged", "prior"]),
              patch("builtins.print") as message, self.assertRaises(SystemExit) as error):
            publish_refresh.check_review()
        self.assertEqual(error.exception.code, 1)
        self.assertIn("data-review/123-2", message.call_args.args[0])

    def test_approval_during_backup_does_not_trigger_alert(self):
        with (patch.object(publish_refresh, "git", side_effect=["", "staged", "staged"]) as git,
              patch.object(publish_refresh, "note") as note):
            publish_refresh.check_review()
        self.assertEqual(git.call_args.args, ("rev-parse", "FETCH_HEAD:data"))
        note.assert_called_once()
