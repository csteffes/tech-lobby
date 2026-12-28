"""Check publishing decisions without a remote or a working checkout."""
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import publish_refresh as publisher


class PublishRefreshTests(unittest.TestCase):
    def run_publish(self, *, remote="start", local="start", review=False):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            notes = root / ".cache/refresh/digest.md"
            notes.parent.mkdir(parents=True)
            notes.write_text("Test")
            report = dict(id="test", groups=["core"], held=[], failures=[], offline=False,
                          review=["Research records changed"] if review else [])
            env = dict(GITHUB_REF="refs/heads/main", GITHUB_EVENT_NAME="schedule", GITHUB_SHA="start",
                       GITHUB_RUN_ID="123", GITHUB_RUN_ATTEMPT="1", GITHUB_REPOSITORY="sample/sample",
                       GITHUB_OUTPUT=str(root / "outputs"))
            self.pushes = []

            def git(*args):
                if args[0] == "ls-remote":
                    return remote + "\trefs/heads/main"
                if args[0] == "rev-parse":
                    return local
                if args[0] == "diff":
                    return "data/release.json"
                if args[0] == "push":
                    self.pushes.append(args[-1])
                return ""

            with (patch.dict(os.environ, env, clear=True), patch.object(publisher, "ROOT", root),
                  patch.object(publisher, "read", return_value=report), patch.object(publisher, "git", git),
                  patch.object(publisher, "note"), patch.object(publisher, "verify", return_value="test"),
                  patch.object(publisher.subprocess, "run") as smoke):
                publisher.main()
                return (root / "outputs").read_text() if (root / "outputs").exists() else "", smoke.call_count

    def test_advanced_main_and_material_changes_open_review_branches_only(self):
        for changes in ({"remote": "new"}, {"review": True}, {"remote": "new", "review": True}):
            self.assertEqual(self.run_publish(**changes), ("review=true\n", 0))
            self.assertEqual(self.pushes, ["HEAD:refs/heads/data-review/123-1"])

    def test_dirty_revision_never_publishes(self):
        with self.assertRaises(SystemExit):
            self.run_publish(local="unexpected")
        self.assertFalse(self.pushes)

    def test_matching_main_still_publishes_and_checks_routine_exports(self):
        self.assertEqual(self.run_publish(), ("", 1))
        self.assertEqual(self.pushes, ["HEAD:refs/heads/main"])
