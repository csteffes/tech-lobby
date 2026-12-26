"""Run with python3 -B -m unittest discover -s tests -p test_bill_references.py."""
import unittest

from scripts.bill_references import review_refs
from scripts.ingest_congress import AI_TITLE, chamber_since


class BillReferenceTests(unittest.TestCase):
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
