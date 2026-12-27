import json
import os
import subprocess
import tempfile
from pathlib import Path
from unittest import TestCase
from unittest.mock import patch
from urllib.parse import parse_qs, urlsplit

from scripts import regulations, source_io


DOCKET = "ED-2025-OS-0118"
FIRST, SECOND = DOCKET + "-0001", DOCKET + "-0002"


def hit(cid, withdrawn=False):
    return {"id": cid, "attributes": {"lastModifiedDate": "2026-04-30T11:00:00Z", "withdrawn": withdrawn}}


class RegulationsRefresh(TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.cache = Path(directory.name)
        self.enterContext(patch.dict(os.environ, REGULATIONS_API_KEY="test-regulations-key",
                                     DATA_GOV_API_KEY="", REGULATIONS_FULL_REFRESH="", INPUT_AS_OF="2026-05-01"))
        self.enterContext(patch.object(regulations, "PILOT", {DOCKET}))
        self.enterContext(patch.object(regulations, "CACHE", self.cache))
        self.enterContext(patch.object(regulations, "read", return_value=[]))
        self.enterContext(patch.object(regulations.time, "sleep"))
        self.network = self.enterContext(patch.object(source_io.subprocess, "run", side_effect=self.curl))
        self.docs = [{"id": did, "attributes": {"docketId": DOCKET, "objectId": oid}}
                     for did, oid in ((FIRST, "A"), (SECOND, "B"))]
        self.hits = {"A": [hit("org-1"), hit("person-1"), hit("withdrawn-1", True)], "B": [hit("org-2")]}
        self.details = {"org-1": {"organization": "Research Council"}, "org-2": {"organization": "Public Institute"},
                        "person-1": {"firstName": "Recipient", "organization": "Personal employer"}}
        self.lookups = []

    def curl(self, argv, **kwargs):
        # Exercise the real private cache, including offline integrity checks.
        parts = urlsplit(argv[-1])
        name = parts.path.removeprefix("/v4/")
        if name in ("documents", "comments"):
            rows = self.docs if name == "documents" else self.hits[parse_qs(parts.query)["filter[commentOnId]"][0]]
            response = {"data": rows, "meta": {"totalElements": len(rows)}}
        else:
            cid = name.removeprefix("comments/")
            self.lookups.append(cid)
            info = dict(docketId=DOCKET, postedDate="2026-04-28T11:00:00Z", comment="private free text",
                        email="private@example.org", **self.details[cid])
            response = {"data": {"id": cid, "attributes": info},
                        "included": [{"type": "attachments", "id": "file-1", "name": "private filename"}]}
        Path(argv[argv.index("-o") + 1]).write_text(json.dumps(response))
        return subprocess.CompletedProcess(argv, 0, "200")

    def update(self, day, previous=None, offline=False):
        self.lookups.clear()
        with patch.dict(os.environ, INPUT_AS_OF=day):
            return regulations.comments(offline, previous or {})

    def test_only_organization_records_and_inventory_digests_are_public(self):
        self.hits["A"].extend([hit("person-2"), hit("person-3"), hit("withdrawn-2")])
        self.details.update({"person-2": {"category": "Individual", "organization": "A Company"},
                             "person-3": {"organization": "user@example.org"},
                             "withdrawn-2": {"withdrawn": True, "organization": "Removed Company"}})
        first = self.update("2026-05-01")
        self.assertEqual([row["id"] for row in first["records"]], ["org-1", "org-2"])
        self.assertEqual(first["records"][0]["attachments"], ["file-1"])
        self.assertNotIn("withdrawn-1", self.lookups)
        self.assertEqual(sum(first["coverage"].values()), first["examined"])
        self.assertIsNone(regulations.organization_name({"organization": "On behalf of multiple organizations"}))
        for check in first["documentChecks"].values():
            self.assertEqual(set(check), {"sha256", "detailsCheckedAt"})
            self.assertRegex(check["sha256"], r"^[0-9a-f]{64}$")
        for text in ("person-", "withdrawn-", "private", "Recipient", "Personal employer", "@example.org"):
            self.assertNotIn(text, json.dumps(first))

    def test_unchanged_list_reuses_details_and_expires_at_thirty_days(self):
        first = self.update("2026-05-01")
        self.assertCountEqual(self.lookups, ["org-1", "org-2", "person-1"])
        self.hits["A"].reverse()
        self.network.reset_mock()
        same = self.update("2026-05-30", first)
        self.assertEqual(self.network.call_count, 3)  # One docket and both full comment inventories.
        self.assertFalse(self.lookups)
        self.assertEqual(same["checkedAt"], "2026-05-30")
        self.assertEqual(same["documentChecks"], first["documentChecks"])
        self.assertEqual(same["records"], first["records"])
        self.details["org-1"]["organization"] = "Updated Organization"
        due = self.update("2026-05-31", same)
        self.assertCountEqual(self.lookups, ["org-1", "org-2", "person-1"])
        self.assertEqual(due["documentChecks"][FIRST]["detailsCheckedAt"], "2026-05-31")
        self.assertEqual(due["records"][0]["organization"], "Updated Organization")

    def test_revision_withdrawal_and_new_comment_refresh_only_changed_document(self):
        first = self.update("2026-05-01")
        self.hits["A"][1]["attributes"]["lastModifiedDate"] = "2026-05-02T11:00:00Z"
        revised = self.update("2026-05-02", first)
        self.assertCountEqual(self.lookups, ["org-1", "person-1"])
        self.assertEqual(first["documentChecks"][SECOND], revised["documentChecks"][SECOND])
        self.hits["A"][0]["attributes"]["withdrawn"] = True
        withdrawn = self.update("2026-05-03", revised)
        self.assertEqual(self.lookups, ["person-1"])
        self.assertEqual([row["id"] for row in withdrawn["records"]], ["org-2"])
        self.hits["A"].append(hit("org-3"))
        self.details["org-3"] = {"organization": "Added Association"}
        added = self.update("2026-05-04", withdrawn)
        self.assertCountEqual(self.lookups, ["org-3", "person-1"])
        self.assertEqual([row["id"] for row in added["records"]], ["org-3", "org-2"])
        self.docs[0]["attributes"]["withdrawn"] = True
        removed = self.update("2026-05-05", added)
        self.assertNotIn(FIRST, removed["documentChecks"])
        self.assertEqual([row["id"] for row in removed["records"]], ["org-2"])

    def test_legacy_offline_rebuild_then_replay_without_detail_cache(self):
        first = self.update("2026-05-01")
        self.network.reset_mock()
        with patch.dict(os.environ, REGULATIONS_API_KEY=""):
            self.assertEqual(self.update("2026-08-01", {}, offline=True), first)
            legacy = {k: v for k, v in first.items() if k != "documentChecks"}
            self.assertEqual(self.update("2026-08-01", legacy, offline=True), first)
        self.network.assert_not_called()
        for ref in (self.cache / "regulations" / "index").glob("*.json"):
            if "/comments/" in json.loads(ref.read_text())["url"]:
                ref.rename(ref.with_suffix(".unused"))
        same = self.update("2026-05-02", first)
        self.assertFalse(self.lookups)
        self.network.reset_mock()
        with patch.dict(os.environ, REGULATIONS_API_KEY=""):
            self.assertEqual(self.update("2026-08-01", same, offline=True), same)
        self.network.assert_not_called()

    def test_forced_refresh_and_identity_validation(self):
        first = self.update("2026-05-01")
        with patch.dict(os.environ, REGULATIONS_FULL_REFRESH="1"):
            forced = self.update("2026-05-02", first)
            self.assertCountEqual(self.lookups, ["org-1", "person-1", "org-2"])
        self.assertEqual(forced["documentChecks"][SECOND]["detailsCheckedAt"], "2026-05-02")
        self.docs[0]["attributes"]["objectId"] = "new-A"
        self.hits["new-A"] = self.hits.pop("A")
        self.details["org-1"]["commentOnDocumentId"] = SECOND
        with self.assertRaisesRegex(ValueError, "identity mismatch"):
            self.update("2026-05-03", forced)

    def test_stale_private_details_do_not_verify_a_changed_inventory(self):
        first = self.update("2026-05-01")
        self.update("2026-05-02", first)
        with self.assertRaisesRegex(ValueError, "predate"):
            self.update("2026-05-02", {"checkedAt": first["checkedAt"]}, offline=True)

    def test_when_a_document_empties_remove_previous_records_and_refresh_its_digest(self):
        first = self.update("2026-05-01")
        self.hits["A"] = []
        empty = self.update("2026-05-02", first)
        self.assertFalse(self.lookups)
        self.assertNotEqual(empty["documentChecks"][FIRST]["sha256"], first["documentChecks"][FIRST]["sha256"])
        self.assertEqual(empty["documentChecks"][FIRST]["detailsCheckedAt"], "2026-05-02")
        self.assertEqual([row["id"] for row in empty["records"]], ["org-2"])

    def test_changed_result_count_during_pagination_blocks_partial_inventory(self):
        def changing(_, params):
            page = params["page[number]"]
            return {"data": [hit(f"id-{page}")], "meta": {"totalElements": 3 - page}}
        with self.assertRaisesRegex(ValueError, "result count changed"):
            regulations.pages(changing, "comments", {}, page_size=1)
