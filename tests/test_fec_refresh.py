import hashlib
import http.client
import io
import json
import os
from pathlib import Path
import re
import tempfile
import unittest
import zipfile
from unittest.mock import Mock, patch

from scripts import fec_sources as source
from scripts import ingest_fec
from scripts.build_nonprofit_election import electioneering
from scripts.fec_discovery import committee_leads, corroborate
from scripts.fec_schedule import cents, current_reports, effective_notices, receipt_class, reconcile, schedule_e
from scripts.financial_network import with_committee_transfers
from scripts.ingest_fec import (PendingCycle, daily, executive_identity, iso, publish_cycle, publish_report_index,
                                schedule_a_receipts, unique_match)


class FilingReview(unittest.TestCase):
    def test_current_schedule_a_controls_and_transfer_identity(self):
        # A current amendment contains a transfer, a similarly named outside
        # donor, a personal gift, interest, a refund and a repeated memo.
        cid, payer = "C00928374", "C00930503"
        cover = [""] * 53
        cover[0], cover[1], cover[30], cover[44] = "F3XA", cid, "1.25", "212.48"

        def row(tx, line, kind, name, amount, donor_id="", purpose="Contribution"):
            fields = [""] * 44
            fields[0:3], fields[5:7] = [line, cid, tx], [kind, name]
            fields[19:21], fields[22], fields[25] = ["20261026", amount], purpose, donor_id
            return fields

        transfer = row("T", "SA12", "PAC", "PUBLIC FIRST", "100", payer)
        org = row("O", "SA17", "ORG", "Public First Action, Inc.", "50.10")
        org[12], org[15], org[16] = "1930 18th St NW Ste B2", "DC", "20009"
        gift = row("I", "SA11AI", "IND", "", "50")
        gift[7], gift[8], gift[12] = "Smith", "Example", "Private address"
        interest = row("B", "SA17", "ORG", "Bank", "3.11", purpose="Interest income")
        refund = row("R", "SA15", "ORG", "Vendor", "8.02", purpose="Refund")
        memo = transfer.copy()
        memo[42] = "X"
        rows = [["HDR", "FEC", "8.5"], cover, transfer, org, gift, refund, interest, memo]
        pacs = {cid: dict(committeeId=cid, slug="recipient", name="Recipient", receipts=212.48),
                payer: dict(committeeId=payer, slug="public-first-pac", name="Public First", receipts=0)}
        report = dict(file="100", archive="20261203", sha256="verified", start="2026-10-01",
                      end="2026-11-23", committee=cid)
        coverage = {cid: dict(through="2026-11-23", reports=[report]),
                    payer: dict(through="2026-11-23", reports=[])}

        def parse():
            raw = "\n".join("\x1c".join(r) for r in rows).encode()
            src = Mock(cutoff="2026-12-28")
            src.form.return_value = raw
            result = schedule_a_receipts(src, pacs, coverage, {"100": "https://www.fec.gov/data/filings/"})
            src.form.assert_called_once_with("100", "20261203", "verified")
            return result

        receipts, public, checks = parse()
        self.assertEqual(checks[cid], dict(outside=10010, transfers=10000, otherIncome=311,
                                           offsets=802, unitemized=125))
        self.assertEqual(len(receipts), 3)
        self.assertEqual({r["id"] for r in public}, {"T", "O"})
        self.assertNotIn("Private address", json.dumps([receipts, public]))
        self.assertTrue(all(row["reports"] == ["100"] for row in receipts))
        self.assertTrue(all(row["sourceUrls"] == {"100": row["sourceUrl"]} for row in receipts))
        self.assertEqual(receipts[0]["kind"], "tracked-committee")
        self.assertEqual(receipts[0]["contributorId"], payer)
        self.assertEqual(receipts[1]["contributor"], "Public First Action")
        self.assertEqual(receipts[1]["kind"], "organization")
        direct = [dict(name="PAC", committeeId=payer)]
        data = dict(superPacs=list(pacs.values()), superPacReceipts=receipts)
        paths = with_committee_transfers(data, direct)
        self.assertEqual(len(paths), 2)
        self.assertEqual(paths[-1]["transferUrls"], receipts[0]["sourceUrls"])
        self.assertEqual(with_committee_transfers(data, paths), paths)
        self.assertEqual(with_committee_transfers({**data, "superPacReceipts": []}, paths), direct)
        transfer[25] = ""
        with self.assertRaisesRegex(ValueError, "donor identity"):
            parse()
        transfer[25] = payer
        cover[44] = "212.49"
        with self.assertRaisesRegex(ValueError, "line 19"):
            parse()
        cover[44] = "212.48"
        pacs[cid]["receipts"] = 150
        with self.assertRaisesRegex(ValueError, "committee summary"):
            parse()
        rows.append(gift)
        with self.assertRaisesRegex(ValueError, "Unverified Schedule A"):
            parse()

    def test_keep_reconciled_pointers_without_private_fields(self):
        with tempfile.TemporaryDirectory() as folder:
            work = Path(folder)
            cached, target = work / "periodic.json", work / "fec-sources.json"
            row = dict(committee="C00550970", archive="20260331", file="1456789", sha256="a" * 64)
            source.write_json(target, {"2024": ["earlier cycle"]})
            source.write_json(cached, [row])
            publish_report_index(cached, target, 2026)
            saved = json.loads(target.read_bytes())
            self.assertEqual(saved, {"2024":["earlier cycle"], "2026":[row]})
            for bad in ([], [row, row], [dict(row, address="unexpected")], [dict(row, archive="../invalid")]):
                source.write_json(cached, bad)
                with self.assertRaises(ValueError):
                    publish_report_index(cached, target, 2026)
                self.assertEqual(json.loads(target.read_bytes()), saved)


    @staticmethod
    def report(number, version=0, committee="C1", amount="12.98"):
        entry = [""] * 44
        entry[0], entry[1], entry[2] = "SE", committee, "SE1"
        entry[19], entry[20] = "20260301", amount
        entry[26], entry[27], entry[33] = "S", "H1", "H"
        return dict(committee=committee, form="F3XA" if version else "F3XN", family="10",
                    version=version, file=number, start="2026-01-01", end="2026-03-31",
                    rows=[entry], independentCents=cents(amount))

    def test_latest_version_scope_memo_and_sign(self):
        expected = self.report("12", 2)
        old = self.report("10", 0)
        other = self.report("21", 1, "C2")
        result = current_reports([old, expected, self.report("11", 1), other])
        self.assertEqual(set(result), {"12", "21"})
        self.assertEqual(result["12"]["replaces"], ["10", "11"])
        memo = expected["rows"][0].copy()
        memo[42] = "X"
        expected["rows"].append(memo)
        self.assertEqual(len(schedule_e(expected)), 1)
        with self.assertRaises(ValueError):
            current_reports([old, self.report("99")])
        with self.assertRaises(ValueError):
            current_reports([old, {**self.report("99"), "family": "99"}])
        with self.assertRaises(ValueError):
            schedule_e({**old, "independentCents": 1000})
        with self.assertRaises(ValueError):
            cents("1.005")
        self.assertEqual(cents(-45.17), -4517)

    def test_only_newer_notices_are_provisional_and_zero_gap_required(self):
        def notice(file, day, prev="", received=""):
            return dict(spe_id="C1", file_num=file, prev_file_num=prev, tran_id="A",
                        dissem_dt=day, exp_date="", receipt_dat=received)
        notices = [notice("20", "31-MAR-26"), notice("21", "01-APR-26"), notice("22", "01-APR-26", "21"),
                   notice("23", "01-APR-26", "22", "01-MAY-26"), notice("24", "01-MAY-26")]
        reports = {"10": self.report("10")}
        def verify(total):
            return reconcile(reports, notices, {"C1": dict(through="2026-03-31", independentExpenditures=total)},
                             "2026-04-30", iso)
        regular, early, coverage = verify(12.98)
        self.assertEqual([r["file_num"] for r in regular], ["10"])
        self.assertEqual([r["file_num"] for r in early], ["22"])
        self.assertTrue(coverage["C1"]["reconciled"])
        regular, early, coverage = verify(12.99)
        self.assertEqual(regular, [])
        self.assertEqual(coverage["C1"]["gap"], 0.01)
        self.assertFalse(coverage["C1"]["reconciled"])
        with self.assertRaises(ValueError):
            effective_notices([notice("1", "", "2"), notice("2", "", "1")])
        with self.assertRaises(ValueError):
            effective_notices([notice("1", "", "2"), notice("3", "", "2")])

    def test_receipt_classification_preserves_line_17_contributions(self):
        for purpose, expected in (
            ("Ad Revenue; Non-Contribution Account", "advertising revenue"),
            ("Non-Contribution Account - Ad Revenue", "advertising revenue"),
            ("DIGITAL REVENUE", "platform revenue"),
            ("Social media content monetization earnings", "platform revenue"),
            ("Non-Contribution Account", "purpose review"),
            ("CONTRIBUTION NON CONTRIBUTION ACCOUNT", "contribution"),
            ("IN KIND OFFSET: LEGAL CONSULTING", "offset"),
            ("IN-KIND CONTRIBUTION", "in-kind"),
            ("Transfer", "transfer"), ("Refund", "refund or rebate"),
            ("Loan", "other income or loan"), ("", "purpose review"),
        ):
            self.assertEqual(receipt_class("SA17", purpose, False, "ORG"), expected)
        self.assertEqual(receipt_class("SA11AI", "CONTRIBUTION", True, "ORG"), "memo")
        self.assertEqual(receipt_class("SA11AI", "", False, "IND"), "identity review")

    def test_generic_names_occupations_and_shared_employer_aliases_do_not_suffice(self):
        officers = json.loads((Path(__file__).resolve().parents[1] / "data" / "executives.json").read_text())
        brockman = next(r for r in officers if r["slug"] == "greg-brockman")
        matcher = re.compile(brockman["match"], re.I)
        self.assertTrue(matcher.match("BROCKMAN, GREGORY"))
        self.assertFalse(matcher.match("BROCKMAN, ANNA"))
        self.assertNotIn("spouse", brockman.get("note", ""))

        def greg(name, employer):
            return executive_identity({"slug": "greg-brockman"}, name, employer, "PRESIDENT", re.compile("."))
        self.assertTrue(greg("BROCKMAN, GREG", "OPENAI"))
        self.assertFalse(greg("BROCKMAN, ANNA", "OPENAI"))
        self.assertFalse(greg("BROCKMAN, GREG", ""))
        self.assertFalse(greg("BROCKMAN, GREG", "SELF EMPLOYED"))
        self.assertIsNone(unique_match([(1, re.compile("ABC")), (2, re.compile("ABC"))], "ABC", True))

    def test_pac_discovery_and_ld203_never_infer_ambiguous_or_individual_transactions(self):
        committee = ["C1", "ACME PAC"] + [""] * 12
        committee[9], committee[13] = "Q", "Acme LLC"
        profile = dict(name="Acme Inc.", slug="acme", orgType="tech-company")
        self.assertEqual(list(committee_leads([profile], {"C1": committee}, set(), 2026))[0]["status"], "Review only")
        self.assertEqual(list(committee_leads([profile] * 2, {"C1": committee}, set(), 2026)), [])
        claim = dict(type="FECA", date="02/20/2026", contributor="Acme PAC", payee="Example", amount=10)
        report = dict(role="organization", houseDocument="x", noContributions=False, pacs=["Acme PAC"], items=[claim])
        checks = {("C1", "2026-02-20", 1000, "EXAMPLE"): [("10", "A1", "C2")]}
        def match(reports):
            return list(corroborate(reports, {"C1": committee}, checks))
        self.assertEqual(match([report])[0]["transactionId"], "A1")
        self.assertEqual(match([report, report]), [])
        self.assertEqual(match([{**report, "role": "lobbyist"}]), [])
        next(iter(checks.values())).append(("11", "A1", "C2"))
        self.assertEqual(match([report]), [])

    def test_one_communication_with_two_candidates_is_one_disbursement(self):
        ad = dict(committee_id="C30003586", file_number=2, sb_link_id="T1", number_of_candidates=2,
                  candidate_id="A", candidate_name="SMITH, ALICE", public_distribution_date="2026-01-05",
                  amendment_indicator="N", sb_image_num="001", payee_name="Payee", purpose_description="Notice",
                  disbursement_amount=100.34, disbursement_date="2026-01-01")
        with tempfile.TemporaryDirectory() as temp:
            s = source.Sources(temp, 2026, True)
            s.cutoff = "2026-06-30"
            s.pages = lambda *args: [ad, {**ad, "candidate_id": "B", "candidate_name": "SMITH, BOB"}]
            results = electioneering(s)
            self.assertEqual(len(results), 1)
            self.assertEqual(len(results[0]["candidates"]), 2)
            s.pages = lambda *args: [ad]
            with self.assertRaises(ValueError):
                electioneering(s)


class Response(io.BytesIO):
    def __init__(self, body, expected=None):
        super().__init__(body)
        self.status = 200
        self.headers = {"Content-Length": str(len(body) if expected is None else expected),
                        "Last-Modified": "Sat, 26 Dec 2026 08:00:00 GMT", "ETag": "test"}


class NetworkRecovery(unittest.TestCase):
    @patch("scripts.fec_sources.time.sleep")
    def test_bulk_retry_preserves_verified_cache_on_exhaustion(self, sleep):
        with tempfile.TemporaryDirectory() as temp:
            src = source.Sources(temp, 2026)
            src.cutoff = "2026-12-27"
            with patch.object(source, "request", side_effect=[Response(b"abc", 12), Response(b"correct")]):
                path = src.bulk("test.csv")
            self.assertEqual(path.read_bytes(), b"correct")
            prior = (src.cache / "test.csv.json").read_bytes()
            with patch.object(source, "request", side_effect=lambda *a: Response(b"x", 12)) as req:
                with self.assertRaisesRegex(ValueError, "Incomplete FEC source"):
                    src.bulk("test.csv")
                self.assertEqual(req.call_count, 3)
            self.assertEqual(path.read_bytes(), b"correct")
            self.assertEqual((src.cache / "test.csv.json").read_bytes(), prior)
            self.assertFalse(list(src.cache.glob("*.partial")))

    @patch("scripts.fec_sources.time.sleep")
    def test_incomplete_api_response_retries_same_page(self, sleep):
        class Interrupted(Response):
            def read(self, *args):
                raise http.client.IncompleteRead(b"partial")
        with tempfile.TemporaryDirectory() as temp, patch.dict(os.environ, FEC_API_KEY="test-fixture"):
            src = source.Sources(temp, 2026)
            page = Response(b'{"pagination":{"count":1,"pages":1},"results":[1]}')
            with patch.object(source, "request", side_effect=[Interrupted(b""), page]) as req:
                self.assertEqual(list(src.pages("filings", {})), [1])
                self.assertEqual(req.call_args_list[0], req.call_args_list[1])

    @patch("scripts.fec_sources.time.sleep")
    def test_cold_unkeyed_daily_run_with_truncated_electronic_archive(self, sleep):
        def zipped(name, body):
            stream = io.BytesIO()
            with zipfile.ZipFile(stream, "w") as archive:
                archive.writestr(name, body)
            return stream.getvalue()

        summary = ["C1"] + [""] * 22 + ["12.98", "03/31/2026"]
        cover = [""] * 53
        cover[0], cover[1], cover[9] = "F3XN", "C1", "Q1"
        cover[13], cover[14], cover[52] = "20260101", "20260331", "12.98"
        form = "\n".join("\x1c".join(row) for row in [
            ["HDR", "FEC", "8.5", "", "", "", "0"], cover, FilingReview.report("10")["rows"][0]
        ]).encode()
        bodies = {
            "cm26.zip": zipped("cm.txt", "C1|Committee"),
            "cn26.zip": zipped("cn.txt", "H1|DOE, JANE|DEM||OH|H|01"),
            "webk26.zip": zipped("webk.txt", "|".join(summary)),
            "independent_expenditure_2026.csv": b"spe_id,file_num,prev_file_num\n",
            "20260415.zip": zipped("10.fec", form),
        }
        ranges = []
        def fetch(req, **kwargs):
            name = req.full_url.rsplit("/", 1)[-1]
            if req.get_method() == "HEAD":
                response = Response(b"", len(bodies.get(name, b"")))
                response.url = req.full_url
                return response
            payload = bodies[name]
            if name != "20260415.zip":
                return Response(payload)
            ranges.append(req.get_header("Range"))
            response = Response(payload if len(ranges) > 1 else payload[:2], len(payload))
            response.status = 206
            response.headers["Content-Range"] = f"bytes 0-{len(payload)-1}/{len(payload)}"
            return response

        source.remote_archive.cache_clear()
        self.addCleanup(source.remote_archive.cache_clear)
        with tempfile.TemporaryDirectory() as temp, patch.dict(os.environ, FEC_API_KEY=""):
            work = Path(temp)
            src = source.Sources(work / "cache", 2026)
            src.cutoff = "2026-12-27"
            old = {n: dict(sourceDate="2026-12-20", etag="test") for n in source.download_list(2026)}
            prior = dict(cycle=2026, receiptClassifications={}, superPacs=[dict(committeeId="C1", slug="test")],
                         companyPacSummaries=[], bulkDates={n: v["sourceDate"] for n, v in old.items()},
                         unverifiedExecutiveMatches=0, orgGifts=[])
            proof = dict(cycle=2026, asOf="2026-12-20", inputs=old, receiptChecks=[], receiptClassifications={})
            publish_cycle(work, prior, dict(cycle=2026, funding=[], pacGifts=[]), proof)
            source.write_json(work / "fec-sources.json", {"2026": [dict(committee="C1", archive="20260415",
                              file="10", sha256=hashlib.sha256(form).hexdigest())]})
            with patch("scripts.ingest_fec.DATA", work), patch("urllib.request.urlopen", side_effect=fetch):
                daily(src, work)
            self.assertEqual(len(ranges), 2)
            self.assertEqual(ranges[0], ranges[1])
            latest = json.loads((work / "fec.json").read_text())
            self.assertEqual(latest["independentExpenditures"][0]["amount"], 12.98)
            self.assertEqual(latest["bulkDates"]["indiv26.zip"], "2026-12-20")


class Refresh(unittest.TestCase):
    def test_verified_cache_rejects_corruption_and_future_source_dates(self):
        with tempfile.TemporaryDirectory() as temp:
            src = source.Sources(temp, 2026, True)
            src.cutoff = "2026-10-01"
            path = src.cache / "example.csv"
            path.write_bytes(b"records")
            meta = dict(bytes=7, url=source.BULK + "2026/example.csv",
                        sha256=hashlib.sha256(b"records").hexdigest(), sourceDate="2026-10-01")
            source.write_json(src.cache / "example.csv.json", meta)
            self.assertEqual(src.bulk(path.name), path)
            src.cutoff = "2026-09-30"
            with self.assertRaises(ValueError):
                src.bulk(path.name)
            src.cutoff = "2026-10-01"
            path.write_bytes(b"RECORDS")
            with self.assertRaises(ValueError):
                src.bulk(path.name)

    def test_keyset_pagination_checks_cursor_replay_and_secret_redaction(self):
        def page(results, cursor):
            return io.BytesIO(json.dumps(dict(results=results, pagination=dict(
                count=3, is_count_exact=True, last_indexes={"last_index": cursor}))).encode())
        secret = "private-test-access"
        with tempfile.TemporaryDirectory() as temp, patch.dict(os.environ, FEC_API_KEY=secret):
            src = source.Sources(temp, 2026)
            args = "schedules/schedule_a", {"committee_id": "C1"}
            with patch.object(source, "request", side_effect=[page([1, 2], "abc"), page([3], "def")]) as fetch:
                self.assertEqual(list(src.pages(*args, keyset=True)), [1, 2, 3])
                self.assertIn("last_index=abc", fetch.call_args.args[0])
                self.assertNotIn(secret, fetch.call_args.args[0])
            for f in (src.cache / "pages").iterdir():
                self.assertNotIn(secret, f.read_text())
            self.assertEqual(list(source.Sources(temp, 2026, True).pages(*args, keyset=True)), [1, 2, 3])
            with patch.object(source, "request", side_effect=[page([1], "abc"), page([2], "abc")]):
                with self.assertRaisesRegex(ValueError, "Stalled"):
                    list(src.pages(*args, keyset=True))

    def test_daily_reuses_weekly_ledger_and_only_fetches_small_inputs(self):
        with tempfile.TemporaryDirectory() as temp:
            work = Path(temp)
            src = source.Sources(temp, 2026, True)
            src.cutoff = "2026-12-27"
            with self.assertRaises(PendingCycle):
                daily(src, work)
            old = {name: dict(sourceDate="2026-12-20") for name in source.download_list(2026)}
            prior = dict(cycle=2026, receiptClassifications={}, superPacs=[], companyPacSummaries=[],
                         bulkDates={name: info["sourceDate"] for name, info in old.items()})
            prior_proof = dict(cycle=2026, asOf="2026-12-20", inputs=old, receiptChecks=[], receiptClassifications={})
            publish_cycle(work, prior, dict(cycle=2026, funding=[], pacGifts=[{"pac": "retained"}]), prior_proof)
            def fetch(name):
                src.loaded[name] = dict(sourceDate="2026-12-27")
                return name
            def records(name):
                if name == "webk26.zip":
                    return [["C1"] + [""] * 22 + ["0", "12/24/2026"]]
                return [["H1", "DOE, JANE", "DEM", "", "OH", "H", "01"]]
            with patch.object(src, "bulk", side_effect=fetch) as download, \
                    patch("scripts.ingest_fec.rows", side_effect=records), \
                    patch("scripts.ingest_fec.finish_spending") as finish:
                daily(src, work)
                self.assertEqual([c.args[0] for c in download.call_args_list], [
                    "cm26.zip", "cn26.zip", "webk26.zip", "independent_expenditure_2026.csv"])
                self.assertEqual(finish.call_args.args[2]["bulkDates"]["indiv26.zip"], "2026-12-20")
                self.assertEqual(finish.call_args.args[2]["bulkDates"]["webk26.zip"], "2026-12-27")
                self.assertEqual(finish.call_args.args[3], [{"pac": "retained"}])
                self.assertEqual(finish.call_args.args[-1]["cm26.zip"]["sourceDate"], "2026-12-20")

    def test_2028_publication_preserves_history_and_2026_archive(self):
        with tempfile.TemporaryDirectory() as temp:
            dest = Path(temp)
            publish_cycle(dest, {"cycle": 2026}, {"tag": 1}, {"tag": 2})
            publish_cycle(dest, {"cycle": 2028}, {"tag": 3}, {"tag": 4})
            self.assertEqual(json.loads((dest / "fec.json").read_text()), {"cycle": 2026})
            self.assertEqual(json.loads((dest / "fec-cycles.json").read_text()), {"2028": {"cycle": 2028}})
            self.assertEqual(json.loads((dest / "elections/2028/financial-network.json").read_text()), {"tag": 3})
            self.assertEqual(source.cycle_dates(2028), ("2027-01-01", "2028-12-31"))
            with self.assertRaises(ValueError):
                source.cycle_dates(2027)

    def test_2027_rollover_waits_then_refreshes_next_cycle_without_replacing_history(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            data = root / "data"
            publish_cycle(data, {"cycle": 2026}, {"tag": 1}, {"tag": 2})
            source.write_json(data / "nonprofit-election.json", {"cycle": 2026, "receipts": ["preserve"]})
            history = {p: p.read_bytes() for p in data.glob("*.json") if p.name != "fec-cycles.json"}
            src = source.Sources(root / "cache", 2028, True)
            src.cutoff = "2027-04-21"
            source.write_json(data / "entities.json", [
                dict(fec=["C1"], type="super-pac", name="Example", slug="example"),
                dict(fec=["C00800186"], type="company", name="Inactive", slug="inactive")])
            source.write_json(data / "executives.json", [])
            summary = ["C1"] + [""] * 22 + ["12.98", "03/31/2027"]
            cover = [""] * 53
            cover[0], cover[1], cover[9] = "F3XN", "C1", "Q1"
            cover[13], cover[14], cover[52] = "20270101", "20270331", "12.98"
            spending = FilingReview.report("10")["rows"][0]
            spending[19] = "20270301"
            form = "\n".join("\x1c".join(r) for r in [["HDR", "FEC", "8.5", "", "", "", "0"], cover, spending]).encode()
            source.write_json(data / "fec-sources.json", {"2028": [
                dict(committee="C1", archive="20270415", file="10", sha256=hashlib.sha256(form).hexdigest())]})
            (src.cache / "forms").mkdir()
            (src.cache / "forms/20270415-10.fec").write_bytes(form)
            inputs = {"cm28.zip": "C1|Example" + "|" * 13, "webk28.zip": "|".join(summary),
                      "cn28.zip": "H1|DOE, JANE|DEM||OH|H|01", "ccl28.zip": "H1||2028|C2|H|P",
                      "independent_expenditure_2028.csv": "spe_id,file_num,prev_file_num\n"}
            args = ["ingest_fec.py", "--cache", str(src.cache.parent), "--output-dir", str(data),
                    "--cycle", "2028", "--offline", "--allow-pending"]
            with patch.object(ingest_fec, "ROOT", root), patch.object(ingest_fec, "DATA", data), \
                    patch.object(ingest_fec, "index_individuals", return_value=[]), \
                    patch.dict(os.environ, INPUT_AS_OF=src.cutoff), patch("sys.argv", args):
                ingest_fec.main()
                self.assertIn("2028", json.loads((data / "fec-pending.json").read_text()))
                self.assertEqual(json.loads((data / "fec-cycles.json").read_text()), {})
                for name in source.download_list(2028):
                    path = src.cache / name
                    if name.endswith(".zip"):
                        with zipfile.ZipFile(path, "w") as archive:
                            archive.writestr("file.txt", inputs.get(name, ""))
                    else:
                        path.write_text(inputs[name])
                    source.write_json(src.cache / (name + ".json"), dict(
                        bytes=path.stat().st_size, sha256=source.digest(path), sourceDate=src.cutoff,
                        url=source.BULK + "2028/" + name))
                ingest_fec.main()
                self.assertEqual(json.loads((data / "fec-pending.json").read_text()), {})
                args.append("--daily")
                ingest_fec.main()
                path = data / "elections/2028/fec.json"
                snapshot = json.loads(path.read_text())
                inactive = snapshot["companyPacSummaries"][0]
                self.assertIsNone(inactive["candidateNet"])
                # Missing committee is only permissible while unreported.
                inactive["through"] = "2027-03-31"
                source.write_json(path, snapshot)
                with self.assertRaisesRegex(ValueError, "regressing summary for C00800186"):
                    ingest_fec.main()
                inactive.pop("through")
                source.write_json(path, snapshot, indent=None)
            current = json.loads((data / "fec-cycles.json").read_text())["2028"]
            self.assertEqual(current["independentExpenditures"][0]["amount"], 12.98)
            self.assertEqual(json.loads((data / "elections/2028/fec.json").read_text()), current)
            self.assertEqual(history, {p: p.read_bytes() for p in history})


if __name__ == "__main__":
    unittest.main()
