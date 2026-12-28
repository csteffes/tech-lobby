import io
import json
import tempfile
import zipfile
from datetime import date
from pathlib import Path
from unittest import TestCase
from unittest.mock import patch

from scripts import build_ld203, build_snapshot, lda_history
from scripts.lda_sources import digest, save


class ContributionHistory(TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.root = Path(directory.name)
        self.public = self.root / "ld203.json"
        self.held = self.root / "LC" / "held.json"
        save(self.root / "snapshot.json", {"filings": [{"registrantId": 42, "registrantName": "Firm"}]})
        self.enterContext(patch.object(build_ld203, "DATA", self.root))
        self.enterContext(patch.object(build_ld203, "CACHE", self.root))
        self.enterContext(patch.object(build_ld203, "as_of", return_value=date(2025, 9, 1)))
        self.a = ("1", "A", False)
        self.b = ("2", "B", False)
        self.amendment = ("3", "A", True)

    def refresh(self, *forms):
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w") as archive:
            for doc, filer, amendment in forms:
                archive.writestr(f"{doc}.xml", f"""<root>
                  <reportYear>2025</reportYear><reportType>MM</reportType>
                  <filerType>L</filerType><organizationName>Firm</organizationName>
                  <senateRegID>42</senateRegID><houseRegID>24</houseRegID>
                  <lobbyistLastName>{filer}</lobbyistLastName>
                  <signedDate>07/0{doc}/2025 01:22:00 PM</signedDate>
                  <amendment>{amendment}</amendment><noContributions>true</noContributions></root>""")
        raw = buf.getvalue()
        meta = dict(url="archive", checkedAt="2025-09-01", sha256=digest(raw))
        with patch.object(build_ld203, "read_sources", return_value=[("2025-h1", raw, meta)]):
            build_ld203.build(offline=True)
        return json.loads(self.public.read_text())

    def test_same_count_substitution_does_not_replace_prior_release_or_hold_queue(self):
        self.refresh(self.a, self.b)
        previous = self.public.read_bytes(), self.held.read_bytes()
        with self.assertRaisesRegex(ValueError, "LD-203 2025-h1 lost .*including 1"):
            self.refresh(("4", "C", False), self.b)
        self.assertEqual((self.public.read_bytes(), self.held.read_bytes()), previous)

    def test_superseded_and_held_forms_are_accounted_for(self):
        self.refresh(self.a, self.b)
        updated = self.refresh(self.a, self.b, self.amendment)
        self.assertEqual(updated["reports"][0]["replaces"], ["1"])
        with self.assertRaisesRegex(ValueError, "lost .*including 1"):
            self.refresh(self.b, self.amendment, ("4", "C", False))
        reviewed = self.refresh(self.a, self.b, self.amendment, ("4", "A", False))
        self.assertEqual([r["houseDocument"] for r in reviewed["reports"]], ["2"])
        self.assertEqual(json.loads(self.held.read_text()), {"2025-h1": ["1", "3", "4"]})
        with self.assertRaisesRegex(ValueError, "matched version count"):
            self.refresh(self.b)

    def test_only_a_documented_correction_for_this_archive_allows_removal(self):
        prior = self.refresh(self.a, self.b)
        revision = prior["periods"][0]["sha256"]
        exceptions = {("LD-203 2025-h1", "older", "1"): "Different release",
                      ("LD-203 2025-h2", revision, "1"): "Different period",
                      ("LD-203 2025-h1", revision, "1"): " "}
        with patch.dict(lda_history.REVIEWED_REMOVALS, exceptions):
            with self.assertRaisesRegex(ValueError, "lost .*including 1"):
                self.refresh(self.b)
            lda_history.REVIEWED_REMOVALS["LD-203 2025-h1", revision, "1"] = "Source confirms withdrawal of 1"
            self.assertEqual(len(self.refresh(self.b)["reports"]), 1)

    def test_previous_period_cannot_vanish(self):
        previous = self.refresh(self.a)
        with self.assertRaisesRegex(ValueError, "missing half-year 2025-h1"):
            lda_history.check_contributions(previous, [], {})


class RegistrationHistory(TestCase):
    prior = {"checkedAt": "2025-12-20", "records": [{"houseDocument": "1", "formType": "RR"}]}
    amended = {"houseDocument": "2", "formType": "RA"}

    def test_registration_amendment_is_an_additional_event(self):
        original = self.prior["records"][0]
        lda_history.check_registrations(self.prior, [original, self.amended])
        with self.assertRaisesRegex(ValueError, "LD-1 lost"):
            lda_history.check_registrations(self.prior, [self.amended])
        with self.assertRaisesRegex(ValueError, "duplicate"):
            lda_history.check_registrations(self.prior, [original, original])
        removal = {("LD-1", self.prior["checkedAt"], "1"): "Source confirms withdrawal of 1"}
        with patch.dict(lda_history.REVIEWED_REMOVALS, removal):
            lda_history.check_registrations(self.prior, [self.amended])

    def test_replaying_a_truncated_cache_cannot_overwrite_the_snapshot(self):
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp)
            raw = path / "filings.jsonl"
            raw.write_bytes(b"")
            coverage = dict(status="reconciled", throughPeriod=build_snapshot.PERIODS[-1][0], registrations=1)
            save(path / "meta.json", dict(sha256=digest(b""), coverage=coverage))
            save(path / "lda-registrations.json", self.prior)
            save(path / "registrations.json", {"records": [self.amended]})
            with patch.multiple(build_snapshot, CACHE=path, OUT_PATH=path / "snapshot.json",
                                RAW_PATH=raw, META_PATH=path / "meta.json", BILLS_PATH=path / "bills.json"):
                with self.assertRaisesRegex(ValueError, "LD-1 lost"):
                    build_snapshot.main()
                save(path / "registrations.json", {"records": []})
                with self.assertRaisesRegex(ValueError, "registration count"):
                    build_snapshot.main()
            self.assertFalse((path / "snapshot.json").exists())
            self.assertEqual(json.loads((path / "lda-registrations.json").read_text()), self.prior)
