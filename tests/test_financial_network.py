import unittest

from scripts.financial_network import candidate_index, expenditure_candidate, spending
from scripts.ingest_fec import authorized_campaigns, campaign_pacs, iso


class FinancialNetwork(unittest.TestCase):
    def test_obsolete_id_uses_only_unique_authorized_committee(self):
        links = authorized_campaigns([
            ("H1", "", "2026", "C1", "H", "P"),
            ("H1", "", "2026", "C2", "H", "A"),
            ("H2", "", "2026", "C2", "H", "P"),
            ("H2", "", "2026", "C3", "H", "J"),
        ])
        candidates = {key: dict(name="Test Member", party="DEM", state="AZ", district="01", office="H")
                      for key in ("H1", "H2")}

        def row(committee, reported, amount="100", memo=""):
            r = [""] * 22
            r[0], r[5], r[13], r[14], r[15], r[16], r[19] = "PAC", "24K", "01022025", amount, committee, reported, memo
            return r

        gifts, entries = campaign_pacs([
            row("C1", "H0"), row("C1", "H0", "-30"), row("C1", ""), row("C1", "H2"),
            row("C2", "H0"), row("C1", "S0"), row("C3", "H0"), row("C1", "H0", memo="X"),
        ], {"PAC": {"slug": "test"}}, candidates, links)
        self.assertEqual([(g["candidateId"], g["amount"]) for g in gifts], [("H1", 170), ("H2", 100)])
        self.assertEqual([r["reported"] for r in entries], ["H0", "H0", "", "H2"])

    def test_independent_reports_require_a_unique_full_race_match(self):
        candidate = ["H1", "SMITH, JANE A.", "", "", "AZ", "H", "01"]
        entry = dict(cand_id="", cand_name="SMITH, JANE A", can_office_state="AZ", can_office="H", can_office_dis="1")
        index = candidate_index([candidate])
        self.assertEqual(expenditure_candidate(entry, index), "H1")
        for field, value in (("cand_name", "SMITH, JOHN"), ("cand_name", "SMITH"), ("can_office_state", "AL"),
                             ("can_office", "S"), ("can_office_dis", "02")):
            self.assertFalse(expenditure_candidate({**entry, field: value}, index))
        ambiguous = candidate_index([candidate, ["H2"] + candidate[1:]])
        self.assertFalse(expenditure_candidate(entry, ambiguous))
        self.assertEqual(expenditure_candidate({**entry, "cand_id": "H3"}, index), "H3")

    def test_amendments_signed_amounts_and_distinct_sides(self):
        def report(file, amount, side="S", previous=""):
            return dict(file_num=file, prev_file_num=previous, exp_amo=amount, sup_opp=side,
                        cand_id="H1", spe_id="PAC", dissem_dt="", exp_date="13-MAY-26", image_num=file)
        rows = [report("1", "999"), report("2", "777", previous="1"), report("3", "80.80", previous="2"),
                report("4", "-1.05"), report("5", "50.25", "O")]
        result = list(spending(rows, {}, iso))
        self.assertEqual([(r["side"], r["amount"], r["count"]) for r in result], [("O", 50.25, 1), ("S", 79.75, 2)])
