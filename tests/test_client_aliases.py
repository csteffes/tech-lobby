import json
import unittest

from scripts.build_snapshot import ROOT, annotate, canonicalize_company, quarter_total


class ReviewedClientNames(unittest.TestCase):
    def filing(self, raw, previous, **amounts):
        return annotate({
            "client_name": raw, "filing_year": 2026, "filing_period": "third_quarter",
            "previous_slug": previous, "previous_name": "Former label", "previous_type": "other",
            **amounts,
        }, {})

    def test_reviewed_names_agree_on_first_import_and_repeat_refreshes(self):
        profiles = json.loads((ROOT / "lib" / "reviewed-clients.json").read_text())
        aliases = [alias for p in profiles for alias in p["aliases"]]
        self.assertEqual(len(aliases), len(set(aliases)))
        self.assertTrue({p["old"] for p in profiles}.isdisjoint(p["slug"] for p in profiles))
        for p in profiles:
            for raw in p["aliases"]:
                with self.subTest(client=raw):
                    self.assertEqual(canonicalize_company(raw.lower()), (p["slug"], p["name"], p["orgType"]))
                    for previous in (None, p["old"], p["slug"]):
                        row = self.filing(raw, previous)
                        self.assertEqual(row["client_name"], raw)
                        self.assertEqual(row["company_slug"], p["slug"])
                        self.assertEqual(row["company_display"], p["name"])
                        self.assertEqual(row["forced_type"], p["orgType"])

    def test_historical_spelling_does_not_add_fees_to_in_house_expenses(self):
        expense = self.filing("THE AI POLICY NETWORK INC.", "the-ai-policy-network", expenses="543600")
        fee = self.filing("AI POLICY NETWORK INC.", "ai-policy-network", income="45000")
        self.assertEqual(expense["company_slug"], fee["company_slug"])
        self.assertEqual(quarter_total([expense, fee]), (543600, "expenses", 1))
        self.assertEqual(quarter_total([fee]), (45000, "income", 1))

    def test_similar_names_and_unrelated_assignments_stay_separate(self):
        self.assertEqual(canonicalize_company("AI POLICY NETWORK ACTION")[0], "ai-policy-network-action")
        self.assertNotEqual(canonicalize_company("The AI Policy Network Foundation")[0], "ai-policy-network")
        self.assertNotEqual(canonicalize_company("Center for AI Safety, Inc.")[0], "center-for-ai-safety-action-fund")
        self.assertNotEqual(canonicalize_company("Lionheart Ventures, LLC")[0], "ai-policy-network")
        row = self.filing("TD BANK, N.A.", "unrelated-reviewed-profile")
        self.assertEqual(row["company_slug"], "unrelated-reviewed-profile")
        self.assertEqual(row["company_display"], "Former label")
