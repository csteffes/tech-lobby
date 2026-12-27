import unittest

from scripts.build_snapshot import canonicalize_company, annotate, excerpt_for
from scripts.ingest_fec import committee_summary


class DisclosureReview(unittest.TestCase):
    def test_cash_is_not_debt(self):
        row = [""] * 28
        for index, value in [(5, "1100"), (12, "800"), (19, "300"), (20, "15"), (23, "633"), (-1, "11232026")]:
            row[index] = value
        self.assertEqual(committee_summary(row), {
            "receipts": 1100, "disbursements": 800, "cashOnHand": 300,
            "through": "2026-11-23", "independentExpenditures": 633,
        })
        row[19] = ""
        self.assertIsNone(committee_summary(row)["cashOnHand"])

    def test_match_is_in_the_issue_not_the_client_description(self):
        filing = {"filing_year": 2026, "filing_period": "third_quarter",
                  "client_description": "AI company", "activities": [{"description": "Cybersecurity"}]}
        self.assertEqual(annotate(filing, {})["categories"], [])
        filing["activities"].append({"description": "policy " * 90 + "machine learning requirements"})
        result = annotate(filing, {})
        self.assertEqual(result["categories"], ["ai"])
        self.assertIn("machine learning", excerpt_for(result, result["categories"]))

    def test_mcentee_display_name_and_slug_survive_refresh(self):
        for raw in ("THE MCENTEE GROUP, LLC", "The McEntee Group", "THE MCENTEE GROUP LLC"):
            with self.subTest(raw=raw):
                self.assertEqual(canonicalize_company(raw), ("the-mcentee-group", "The McEntee Group", "other"))

    def test_display_names_keep_the_original_client_and_profile_key(self):
        for raw, slug, name in [
            ("FEDEX CORPORATION", "fedex", "FedEx"),
            ("LOWE'S COMPANIES INC.", "lowe-s-companies", "Lowe's Companies"),
            ("DEERE & COMPANY", "deere", "Deere & Company"),
            ("ELI LILLY AND COMPANY", "eli-lilly-and", "Eli Lilly and Company"),
            ("NATIONAL WHISLEBLOWER CENTER", "national-whisleblower-center", "National Whistleblower Center"),
        ]:
            with self.subTest(raw=raw):
                result = annotate({"client_name": raw, "filing_year": 2026, "filing_period": "third_quarter"}, {})
                self.assertEqual((result["company_slug"], result["company_display"]), (slug, name))
                self.assertEqual(result["client_name"], raw)

    def test_names_resolve_to_one_profile(self):
        for left, right in [
            ("SIIA", "Software & Information Industry Association"),
            ("BSA Business Software Alliance", "BSA | The Software Alliance"),
            ("ASCAP", "American Society of Composers, Authors and Publishers"),
        ]:
            self.assertEqual(canonicalize_company(left)[0], canonicalize_company(right)[0])

    def test_tech_company_aliases_survive_refresh(self):
        for names, expected in [
            (("DUCK DUCK GO, INC.", "DUCKDUCKGO"), ("duckduckgo", "DuckDuckGo", "tech-company")),
            (("X CORP. (FORMERLY TWITTER, INC.)", "X, INC. F/K/A TWITTER, INC."), ("x-corp", "X Corp.", "tech-company")),
        ]:
            for raw in names:
                self.assertEqual(canonicalize_company(raw), expected)
        self.assertNotEqual(canonicalize_company("X, INC.")[0], "x-corp")
        self.assertNotEqual(canonicalize_company("Duck Duck Goose")[0], "duckduckgo")
