import json
import re
import unittest

from scripts.ingest_fec import ROOT, add_employer_receipt, authorized_campaigns


class EmployerGiving(unittest.TestCase):
    def test_linkage_rejects_joint_fundraising_and_ambiguous_ids(self):
        links = [
            ("H1", "", "2026", "C1", "H", "P"),
            ("S1", "", "2026", "C2", "S", "A"),
            ("H2", "", "2026", "C3", "H", "J"),
            ("H3", "", "2026", "C4", "H", "P"),
            ("H4", "", "2026", "C4", "H", "A"),
            ("S2", "", "2026", "C5", "H", "A"),
            ("S2", "", "2024", "C6", "S", "P"),
        ]
        self.assertEqual(authorized_campaigns(links), {"C1": "H1", "C2": "S1"})

    def test_recipient_side_only_with_signed_adjustments_and_no_individual_data(self):
        totals = {}
        def send(kind="15", memo="", amount="100", donor_type="IND", cid="C1", date="01022025"):
            row = [""] * 21
            row[0], row[5], row[6], row[7], row[11] = cid, kind, donor_type, "PRIVATE NAME", "APPLE"
            row[13], row[14], row[18] = date, amount, memo
            add_employer_receipt(totals, {"C1": "H1"}, "apple", row)
        send()
        send("15E")
        send(amount="-40")
        send("24T")
        send("15I")
        send("15", memo="X")
        send(donor_type="ORG")
        send(date="11052024")
        send(cid="C7")
        self.assertEqual(list(totals), [("apple", "C1")])
        result = totals["apple", "C1"]
        self.assertEqual((result["amount"], result["count"]), (160, 3))
        self.assertNotIn("PRIVATE NAME", str(result))

    def test_exact_employers_keep_similar_names_and_related_companies_separate(self):
        companies = json.loads((ROOT / "data/entities.json").read_text())
        def owners(name):
            return [c["slug"] for c in companies if c.get("employerMatch") and
                    re.fullmatch(c["employerMatch"], name, re.I)]
        for name in ("Apple", "APPLE, INC.", "Apple Inc", "APPLE., INC."):
            self.assertEqual(owners(name), ["apple"])
        for name in ("X.AI LLC", "XAI", "SpaceXAI LLC", "SpaceX Super Intelligence LLC", "SpaceXSI"):
            self.assertEqual(owners(name), ["xai"])
        self.assertEqual(owners("SpaceX"), ["spacex"])
        for name in ("Apple Bank", "Apple Ford Lincoln", "X Corp", "Xaira", "Nvidia reseller"):
            self.assertEqual(owners(name), [])
