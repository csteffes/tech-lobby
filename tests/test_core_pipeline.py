"""Independent source rollback, provenance and quarter-close regression tests."""
import json
import shutil
import subprocess
import tempfile
import unittest
import urllib.error
import urllib.request
from contextlib import redirect_stderr
from io import StringIO
from pathlib import Path
from unittest.mock import Mock, patch

from scripts import congress_sources, core_pipeline as core, ingest_congress as congress


class CorePipelineTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.work = Path(temp.name)
        self.data = self.work / "data"
        self.data.mkdir()
        self.fail = set()
        self.calls = []
        self.write("congress-sources.json", {})
        for files in [*(files for files, _ in congress.STAGES.values()), core.TEXT_OUTPUTS, core.LOBBYING_OUTPUTS]:
            for name in files:
                self.write(name, "prior")

    def write(self, name, value):
        (self.data / name).write_text(json.dumps(value))

    def read(self, name):
        return json.loads((self.data / name).read_bytes())

    def script(self, name, *args, fetch=False):
        self.assertEqual(fetch, name in ("ingest_congress", "build_migration", "ingest_lda"))
        if name == "ingest_congress":
            self.assertEqual(args[0], "--only")
            name = args[1]
            self.write("congress-sources.json", {**self.read("congress-sources.json"), name: "new"})
            for filename in congress.STAGES[name][0]:
                self.write(filename, "new")
        elif name == "build_migration":
            for filename in core.TEXT_OUTPUTS:
                self.write(filename, "new")
        elif name == "build_snapshot":
            for filename in core.LOBBYING_OUTPUTS:
                self.write(filename, "new")
            self.write("snapshot.json", {"retrievedAt": "today", "filings": [{"uuid": "current"}]})
        elif name == "build_measure_references":
            self.write("filing-measures.json", {"scanned": 1, "held": {}, "citations": {"hr1": ["current"]}})
        elif name == "build_firm_bills":
            self.write("firm-filing-bills.json", {"current": ["hr1"]})
            self.write("held-bill-references.json", {})
        elif name == "build_network_evidence":
            uid = "old" if "mismatch" in self.fail else "current"
            self.write("network-evidence.json", {"retrievedAt": "today", "reports": {uid: [1]}})
        self.calls.append(name)
        if name in self.fail:
            raise subprocess.CalledProcessError(1, name)

    def refresh(self, *fail):
        self.fail = set(fail)
        with patch.object(core, "validate_core", lambda data: self.read("snapshot.json")), redirect_stderr(StringIO()):
            return core.run_core(self.work, self.script, lambda: self.script("insights"))

    def test_outages_retain_only_the_failed_sources(self):
        status = self.refresh("catalog", "rules", "build_migration")
        self.assertEqual({k for k, ok in status.items() if not ok}, {"catalog", "rules", "legislation"})
        self.assertEqual(self.read("congress-sources.json"), {"rosters": "new", "votes": "new", "hearings": "new", "publications": "new"})
        self.assertEqual(self.read("bills.json"), "prior")
        self.assertEqual(self.read("register-review.json"), "prior")
        self.assertEqual(self.read("votes.json"), "new")
        self.assertTrue(all(self.read(name) == "prior" for name in core.TEXT_OUTPUTS))
        self.assertEqual(self.calls[-1], "insights")

    def test_lobbying_failure_rolls_back_all_related_files(self):
        for failure in ("ingest_lda", "build_snapshot", "build_measure_references",
                        "build_firm_bills", "build_network_evidence", "mismatch", "insights"):
            with self.subTest(failure=failure):
                status = self.refresh(failure)
                self.assertEqual([k for k, ok in status.items() if not ok], ["lobbying"])
                self.assertTrue(all(self.read(name) == "prior" for name in core.LOBBYING_OUTPUTS))
                self.assertEqual(self.read("migrations.json"), "new")
                self.assertEqual(self.read("bills.json"), "new")

    def test_held_quarter_keeps_independent_refreshes(self):
        (self.data / "lda-retired-profiles.json").unlink()
        saved = self.work / "saved"
        shutil.copytree(self.data, saved)
        self.assertTrue(all(self.refresh().values()))
        core.restore_lobbying(self.data, saved)
        self.assertFalse((self.data / "lda-retired-profiles.json").exists())
        self.assertEqual(self.read("snapshot.json"), "prior")
        self.assertEqual(self.read("filing-measures.json"), "prior")
        self.assertEqual(self.read("network-evidence.json"), "prior")
        self.assertEqual(self.read("legislators.json"), "new")

    def test_catalog_refresh_preserves_other_provenance_and_vote_date(self):
        prior = {"status": {"checkedAt": "2026-12-20", "votes": 7},
                 "sources": {"BILLSTATUS/old": {}, "votes/v": {}, "roster/person": {}}}
        self.write("congress-sources.json", prior)
        self.write("legislators.json", [{"id": "p1"}])
        self.write("bills.json", {"bills": [{"slug": "s1"}]})
        source = Mock(used={"BILLSTATUS/new": {}})
        source.checked.return_value = "2026-12-27"
        records = ([{"slug": "s1", "sponsor": "p1"}], [{"slug": "s1", "hasText": True}])
        with patch.object(congress, "DATA", self.data), patch.object(congress, "collect_bills", return_value=records):
            congress.build(source, "catalog")
        manifest = self.read("congress-sources.json")
        self.assertEqual(set(manifest["sources"]), {"BILLSTATUS/new", "votes/v", "roster/person"})
        self.assertEqual(manifest["status"]["checkedAt"], "2026-12-27")
        self.assertEqual(manifest["status"]["votesCheckedAt"], "2026-12-20")
        self.assertEqual(manifest["status"]["votes"], 7)

    def test_key_loss_does_not_replace_inventory_with_two_pilot_records(self):
        self.write("congress-sources.json", {"status": {}, "sources": {}})
        self.write("bills.json", {"bills": []})
        self.write("committee-meetings.json", {"coverage": "inventory", "meetings": [{"id": "one"}]})
        pilot = {"coverage": "pilot", "pending": 0, "meetings": []}
        with patch.object(congress, "DATA", self.data), patch.object(congress, "collect_meetings", return_value=pilot):
            with self.assertRaisesRegex(ValueError, "inventory"):
                congress.build(Mock(), "hearings")
        self.assertEqual(self.read("committee-meetings.json")["coverage"], "inventory")


class CongressCredentialTests(unittest.TestCase):
    url = "https://api.congress.gov/v3/committee-meeting/119?offset=0"
    token = "SYNTHETIC_TOKEN"

    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.cache = Path(temp.name)
        opener = patch.object(congress_sources.urllib.request, "urlopen")
        self.open = opener.start()
        self.addCleanup(opener.stop)
        self.response = self.open.return_value.__enter__.return_value
        self.response.geturl.return_value = self.url
        self.response.read.return_value = b'{"ok":true}'
        self.response.headers.get_content_type.return_value = "application/json"
        self.response.headers.get.return_value = None

    def request(self, url=None):
        return congress_sources.Sources(cache=self.cache).json(
            "meeting-list/119/0", url or self.url, headers={"X-Api-Key": self.token})

    def test_key_not_forwarded_to_redirect_or_written_to_disk(self):
        self.assertEqual(self.request(), {"ok": True})
        request = self.open.call_args.args[0]
        self.assertEqual(request.get_header("X-api-key"), self.token)
        redirect = urllib.request.HTTPRedirectHandler().redirect_request(
            request, None, 302, "", {}, "https://example.org")
        self.assertFalse(redirect.has_header("X-api-key"))
        self.assertTrue(all(self.token.encode() not in f.read_bytes() for f in self.cache.rglob("*") if f.is_file()))

    def test_reject_untrusted_hosts_and_url_credentials_before_contact(self):
        for url in ("https://example.org/", self.url + "&API%5FKEY=private"):
            with self.assertRaises(ValueError):
                self.request(url)
        self.open.assert_not_called()

    def test_echoes_and_redirects_never_replace_a_good_cache(self):
        self.request()
        original = {f: f.read_bytes() for f in self.cache.rglob("*") if f.is_file()}
        for body, etag, destination in [
            (json.dumps({"next": self.token}).encode(), None, self.url),
            (b'{"next":"SYNTHETIC\\u005fTOKEN"}', None, self.url),
            (b'{}', self.token, self.url),
            (b'{}', None, "https://example.org/"),
        ]:
            self.response.read.return_value = body
            self.response.headers.get.return_value = etag
            self.response.geturl.return_value = destination
            with self.assertRaises(ValueError) as exc:
                self.request()
            self.assertNotIn(self.token, str(exc.exception))
            self.assertEqual(original, {f: f.read_bytes() for f in self.cache.rglob("*") if f.is_file()})

    def test_provider_errors_do_not_print_reflected_credentials(self):
        self.open.side_effect = urllib.error.HTTPError(self.url, 403, self.token, {}, None)
        with self.assertRaisesRegex(ValueError, "HTTP 403") as exc:
            self.request()
        self.assertNotIn(self.token, str(exc.exception))
        self.assertTrue(exc.exception.__suppress_context__)
