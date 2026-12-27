"""Run with python3 -B -m unittest discover -s tests -p test_bill_references.py."""
import unittest

from scripts.bill_references import bill_refs, review_refs
from scripts.ingest_congress import AI_TITLE, chamber_since


class BillReferenceTests(unittest.TestCase):
    def test_senate_citation_variants_and_false_matches(self):
        known = {"s2750", "hr2750", "sres2750"}
        for citation in ["S 2750", "S2750", "S.2750", "S. 2750", "S-2750", "S‑2750", "s\u00a02750"]:
            with self.subTest(citation=citation):
                self.assertEqual(bill_refs(f"({citation}) - SANDBOX Act", known), ["s2750"])
        self.assertEqual(bill_refs("S 2750/H.R. 2750, S.Res. 2750, S.2750", known),
                         ["s2750", "hr2750", "sres2750"])
        for text in ["US 2750", "U.S. 2750", "agency's 2750", "agency’s 2750",
                     "S 2750A", "S 27500", "S 2750...", "S 2750…", "S 2750.5", "S 2750/12"]:
            with self.subTest(text=text):
                self.assertEqual(bill_refs(text, known), [])

    def test_undotted_citations_still_require_matching_dates_congress_and_title(self):
        bills = {"s2750": {"title": "SANDBOX Act", "introduced": "2025-09-10"}}

        def check(text, posted="2025-10-01", quarter="2025-q3"):
            return review_refs(text, bills, posted, quarter)["s2750"]

        self.assertIsNone(check("S 2750 - SANDBOX Act"))
        self.assertEqual(check("S 2750", posted=None), "Date unavailable")
        self.assertEqual(check("S 2750", posted="2025-09-31"), "Date unavailable")
        self.assertEqual(check("S 2750", quarter="2025-q5"), "Date unavailable")
        self.assertEqual(check("S 2750", posted="2025-09-09"), "Posted before introduction")
        self.assertEqual(check("S 2750", quarter="2025-q2"), "Reporting period before introduction")
        self.assertEqual(check("118th Congress: S 2750"), "Different Congress named")
        self.assertEqual(check("S 2750 (118th Congress)"), "Different Congress named")
        self.assertEqual(check("S 2750, DITCH Act"), "Different title in the filing")
        self.assertIsNone(check("S 2750, Precision Agriculture Loan Program Act of 2021 and S 2750, SANDBOX Act"))

    def test_context_and_dates(self):
        bills = {
            "s2714": {"title": "CHAT Act", "introduced": "2025-09-04"},
            "hr2714": {"title": "Other act", "introduced": "2025-01-01"},
            "hres2714": {"title": "Resolution", "introduced": "2025-01-01"},
        }
        def check(text, posted="2025-10-05", quarter="2025-q3"):
            return review_refs(text, bills, posted, quarter)

        self.assertEqual(check("S. 2714, CHAT Act"), {"s2714": None})
        self.assertEqual(check("H.Res. 2714 and H.R. 2714"), {"hres2714": None, "hr2714": None})
        self.assertEqual(check("H.R. 2714..."), {})
        self.assertEqual(check("S. 2714", "2025-09-03")["s2714"], "Posted before introduction")
        self.assertEqual(check("S. 2714", quarter="2025-q2")["s2714"], "Reporting period before introduction")
        self.assertTrue(check("S. 2714 (118th Congress)")["s2714"])
        self.assertTrue(check("S.2714, CREATE AI Act of 2023")["s2714"])
        self.assertEqual(check("S.2714, CREATE AI Act of 2023 and S.2714, CHAT Act"), {"s2714": None})

    def test_generating_power_and_regeneration_are_not_ai_keywords(self):
        for term in ["regenerative", "neurodegenerative", "generative energy"]:
            self.assertIsNone(AI_TITLE.search(term))
        self.assertIsNotNone(AI_TITLE.search("generative artificial intelligence"))

    def test_chamber_changes_and_breaks(self):
        terms = [
            {"type": "rep", "start": "2007-01-03", "end": "2013-07-15"},
            {"type": "sen", "start": "2013-07-16", "end": "2015-01-03"},
            {"type": "sen", "start": "2015-01-06", "end": "2021-01-03"},
        ]
        self.assertEqual(chamber_since(terms), "2013")
        self.assertEqual(chamber_since(terms + [{"type": "sen", "start": "2025-01-03"}]), "2025")
