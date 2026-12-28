"""Use only synthetic source archives and an in-memory S3-compatible bucket."""
import base64
import hashlib
import io
import json
import os
import sys
import tempfile
import unittest
import zipfile
from contextlib import redirect_stdout
from datetime import date, timedelta
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import cloud_archive as cloud
import r2_budget


class FakeR2:
    def __init__(self):
        self.data = {}
        self.fail = self.corrupt = False
        self.puts = 0
        self.gets = []

    def list_objects_v2(self, *, Bucket, MaxKeys, ContinuationToken="0"):
        assert Bucket == "lobbied-sources"
        offset = int(ContinuationToken)
        keys = sorted(self.data)[offset:offset + MaxKeys]
        end = offset + len(keys)
        return dict(Contents=[dict(Key=k, Size=len(self.data[k])) for k in keys],
                    IsTruncated=end < len(self.data), NextContinuationToken=str(end))

    def put_object(self, *, Bucket, Key, Body, StorageClass, ContentMD5, IfMatch=None, IfNoneMatch=None):
        assert Bucket == cloud.BUCKET and StorageClass == "STANDARD"
        assert base64.b64decode(ContentMD5) == hashlib.md5(Body, usedforsecurity=False).digest()
        if IfNoneMatch == "*":
            assert Key not in self.data
        else:
            assert IfMatch == cloud.digest(self.data[Key])
        if self.fail:
            raise OSError("Synthetic upload failure")
        self.puts += 1
        self.data[Key] = b"!" * len(Body) if self.corrupt else Body

    def get_object(self, *, Bucket, Key):
        assert Bucket == cloud.BUCKET
        self.gets.append(Key)
        raw = self.data[Key]
        return dict(Body=io.BytesIO(raw), ETag=cloud.digest(raw))

    def delete_object(self, *, Bucket, Key):
        assert Bucket == cloud.BUCKET
        del self.data[Key]


@patch.dict(os.environ, {}, clear=True)
class CloudArchiveTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.cache = self.root / "cache"
        self.lda = self.cache / "lda"
        self.api = FakeR2()
        self.dest = self.root / "restored"
        self.name = "2025_1stQuarter_XML.zip"
        self.lda.mkdir(parents=True)
        self.zip = self.lda / self.name
        with zipfile.ZipFile(self.zip, "w") as archive:
            archive.writestr("123.xml", b"<filing/>")
        self.row = dict(id="2025-q1", sha256=cloud.checksum(self.zip), forms=1, held=0, published=1,
                        archive=cloud.HOUSE + self.name)
        self.coverage = dict(status="reconciled", unresolved=0, periods=[self.row], throughPeriod="2025-q1",
                             checkedAt="2025-06-01", apiWindow={"through":"2025-06-01"})
        self.pins = cloud.published_pins(self.coverage)
        self.fec = self.cache / "fec/2026/data.csv"
        for item in (self.fec, self.cache / "sources/state/sets.zip", self.cache / "congress/raw/first",
                     self.cache / "congress/refs/test/file.json", self.cache / "lda/archives.json",
                     self.cache / "lda/api/page.json", self.cache / "lda/ignore.log"):
            item.parent.mkdir(parents=True, exist_ok=True)
            item.write_bytes((item.name * 11).encode())

    def sync(self, release="first", scope="local-bootstrap"):
        return cloud.sync(cloud.Store(self.api), self.pins, self.lda, self.cache, release, scope)

    def historical_pins(self):
        for n in range(1, 7):
            name = cloud.archive_name(cloud.shift("2025-q1", n))
            path = self.lda / name
            with zipfile.ZipFile(path, "w") as archive:
                archive.writestr(f"{n}.xml", f"<filing id='{n}'/>")
            self.pins[name] = (cloud.checksum(path), 1)

    def verify_cli(self, release, *flags):
        output = io.StringIO()
        with (patch.object(sys, "argv", ["cloud_archive.py", "verify", *flags]),
              patch.object(cloud, "client", return_value=self.api),
              patch.object(cloud, "verify", return_value=release),
              patch.object(cloud, "published_pins", return_value=self.pins),
              patch.object(cloud, "house_files", side_effect=AssertionError("Unexpected House request")),
              redirect_stdout(output)):
            cloud.main()
        return json.loads(output.getvalue())

    def test_verify_requires_config_even_for_pins_only(self):
        with patch.object(sys, "argv", ["cloud_archive.py", "verify", "--pins-only"]):
            with self.assertRaisesRegex(ValueError, "configuration required"):
                cloud.main()

    def test_scheduled_jobs_require_credentials_even_for_the_initial_restore(self):
        with (patch.dict(os.environ, {"GITHUB_ACTIONS": "true"}),
              patch.object(sys, "argv", ["cloud_archive.py", "restore-lda"]),
              self.assertRaisesRegex(ValueError, "configuration required")):
            cloud.main()

    def test_request_reservations_cover_reads_writes_and_cross_month_failures(self):
        start = date(2026, 12, 31)
        def reserve(days, upload):
            cloud.Store(self.api).reserve(upload=upload, day=start + timedelta(days=days))
        reserve(0, True)
        reserve(1, False)
        self.assertEqual(json.loads(self.api.data[cloud.USAGE]), {
            "2026-12-31": [3 * (cloud.MAX_WRITES + cloud.MAX_PAGES), 3 * cloud.MAX_READS],
            "2027-01-01": [3 * (1 + cloud.MAX_PAGES), 3 * cloud.MAX_READS],
        })
        previous = self.api.data.copy()
        with patch.object(cloud, "CLASS_A_LIMIT", 2 * cloud.ATTEMPTS * cloud.MAX_WRITES):
            with self.assertRaisesRegex(ValueError, "request budget"):
                reserve(31, True)
            self.assertEqual(previous, self.api.data)
            reserve(32, True)
        self.assertNotIn("2026-12-31", json.loads(self.api.data[cloud.USAGE]))
        with (patch.object(cloud, "CLASS_B_LIMIT", 2 * cloud.ATTEMPTS * cloud.MAX_READS),
              self.assertRaisesRegex(ValueError, "request budget")):
            reserve(32, False)

    def test_corrupt_or_future_usage_never_resets_the_budget(self):
        for invalid in ({}, {"2027-01-01": [5, 10]}, {"2026-12-24": [0, -1]},
                        {"2026-12-25": [True, 0]}, {"2026-12-26": [7]}):
            self.api.data[cloud.USAGE] = json.dumps(invalid).encode()
            with self.assertRaises(ValueError):
                cloud.Store(self.api).reserve(upload=True, day=date(2026, 12, 27))
            self.assertEqual(self.api.puts, 0)

    def test_scheduled_sync_requires_all_pins_and_only_emits_matching_full_snapshot(self):
        output = self.root / "actions-output"
        with (patch.dict(os.environ, {"GITHUB_ACTIONS": "true", "GITHUB_OUTPUT": str(output)}),
              patch.object(sys, "argv", ["cloud_archive.py", "sync"]),
              patch.object(cloud, "client", return_value=self.api),
              patch.object(cloud, "verify", return_value="a" * 20),
              patch.object(cloud, "published_pins", return_value=self.pins),
              patch.object(cloud, "CACHE", self.cache)):
            self.zip.rename(self.root / self.name)
            with self.assertRaisesRegex(ValueError, "Incomplete LD-2"):
                cloud.main()
            self.assertFalse(output.exists())
            (self.root / self.name).rename(self.zip)
            cloud.main()
            self.assertFalse(output.exists())
            summary = dict(id="a" * 20, groups=list(cloud.GROUPS), offline=False, held=[], failures=[],
                           plan={"asOf": "2026-12-27"})
            (self.cache / "refresh").mkdir()
            (self.cache / "refresh/latest.json").write_text(json.dumps(summary))
            cloud.main()
            values = dict(line.split("=", 1) for line in output.read_text().splitlines())
            self.assertEqual(values["snapshot"], summary["id"])
            self.assertRegex(values["candidate"], r"^[a-f0-9]{64}$")
            self.assertIsNone(cloud.Store(self.api).current()[0]["snapshot"])

    def test_pending_review_promotes_only_against_the_exact_approved_release(self):
        self.historical_pins()
        prior, candidate = "a" * 20, "b" * 20
        self.sync(prior)
        active = self.api.data[cloud.HEAD]
        output = self.root / "actions-output"
        summary = dict(id=candidate, groups=list(cloud.GROUPS), offline=False, held=[], failures=[],
                       plan={"asOf": "2026-12-27"}, review=["Research records changed"])
        (self.cache / "refresh").mkdir()
        report = self.cache / "refresh/latest.json"
        with (patch.dict(os.environ, {"GITHUB_ACTIONS": "true", "GITHUB_OUTPUT": str(output)}),
              patch.object(cloud, "client", return_value=self.api),
              patch.object(cloud, "verify", return_value=candidate),
              patch.object(cloud, "published_pins", return_value=self.pins),
              patch.object(cloud, "CACHE", self.cache)):
            report.write_text(json.dumps(summary))
            with (patch.object(sys, "argv", ["cloud_archive.py", "sync"]),
                  self.assertRaisesRegex(ValueError, "separate staging")):
                cloud.main()
            with patch.object(sys, "argv", ["cloud_archive.py", "sync", "--pending-review"]):
                report.write_text(json.dumps({**summary, "failures": ["money"]}))
                cloud.main()
                self.assertNotIn(cloud.PENDING, self.api.data)
                report.write_text(json.dumps(summary))
                cloud.main()
            self.assertFalse(output.exists())
            self.assertEqual(active, self.api.data[cloud.HEAD])
            with self.assertRaisesRegex(ValueError, "checked-out release"):
                self.verify_cli(prior, "--promote", "reviewed")
            self.assertEqual(active, self.api.data[cloud.HEAD])
            self.assertTrue(self.verify_cli(candidate, "--promote", "reviewed")["promoted"])
            self.assertEqual(self.api.data[cloud.PENDING], self.api.data[cloud.HEAD])

    def test_only_a_verified_recovery_can_replace_the_last_good_snapshot(self):
        self.historical_pins()
        prior, candidate = "a" * 20, "b" * 20
        self.sync(prior)
        previous = self.api.data[cloud.HEAD]
        day = date(2026, 12, 27)
        self.fec.write_bytes(b"changed")
        staged = cloud.sync(cloud.Store(self.api), self.pins, self.lda, self.cache, candidate,
                            "all-groups", stage_for=day)
        self.assertEqual(self.api.data[cloud.HEAD], previous)
        key = cloud.BLOBS + cloud.digest(b"changed")
        self.api.data[key] = b"damaged"
        with self.assertRaises(cloud.CorruptBlob):
            self.verify_cli(candidate, "--promote", staged)
        self.assertEqual(self.api.data[cloud.HEAD], previous)
        self.assertEqual(cloud.restore(cloud.Store(self.api), self.dest)[0], prior)
        self.api.data[key] = b"changed"
        self.assertTrue(self.verify_cli(candidate, "--promote", staged)["promoted"])
        self.assertEqual(self.api.data[cloud.HEAD], staged.encode())
        self.assertTrue(self.verify_cli(candidate, "--promote", staged)["promoted"])
        index = cloud.Store(self.api).current()[0]
        self.assertFalse(cloud.needs_snapshot(index, day))
        self.assertFalse(cloud.needs_snapshot(index, date(2027, 1, 1)))
        self.assertTrue(cloud.needs_snapshot(index, date(2027, 1, 2)))
        self.assertTrue(cloud.needs_snapshot({"snapshot": None}, day))

    def test_late_candidate_cannot_overwrite_another_promotion(self):
        self.historical_pins()
        self.sync("a" * 20)
        candidate = "b" * 20
        staged = cloud.sync(cloud.Store(self.api), self.pins, self.lda, self.cache, candidate,
                            "all-groups", stage_for=date(2026, 12, 27))
        _, previous, etag = cloud.Store(self.api).current()
        newer = cloud.Store(self.api).index(previous)
        newer["release"] = "c" * 20
        next_hash = cloud.Store(self.api).blob(json.dumps(newer).encode())
        cloud.Store(self.api).put(cloud.HEAD, next_hash.encode(), etag)
        with self.assertRaisesRegex(ValueError, "Stale"):
            self.verify_cli(candidate, "--promote", staged)
        self.assertEqual(self.api.data[cloud.HEAD], next_hash.encode())

    def test_verify_restores_every_family_and_recovers_q2_again_in_an_empty_directory(self):
        release = "a" * 20
        self.historical_pins()
        self.sync(release, "all-groups")
        uploaded = self.api.data.copy()
        self.api.gets.clear()
        files = list(cloud.inputs(self.cache))
        q2 = cloud.archive_name("2025-q2")
        with patch.object(cloud, "restore_lda", wraps=cloud.restore_lda) as probe:
            summary = self.verify_cli(release)
        self.assertEqual(summary, dict(release=release, scope="all-groups", families=4, files=len(files),
                                       bytes=sum(path.stat().st_size for _, path in files), pins=7,
                                       pinBytes=sum((self.lda / n).stat().st_size for n in self.pins),
                                       coldQ2=1, coldQ2Bytes=(self.lda / q2).stat().st_size))
        for name, (sha, _) in self.pins.items():
            self.assertEqual(self.api.gets.count(cloud.BLOBS + sha), 2 if name == q2 else 1)
        self.assertFalse(probe.call_args.args[2].parent.exists())
        self.assertEqual(self.api.data, uploaded)

    def test_pins_only_can_be_newer_than_snapshot_but_must_match_checked_out_release(self):
        self.historical_pins()
        prior, active = "a" * 20, "b" * 20
        self.sync(prior)
        self.sync(active, None)
        with self.assertRaisesRegex(ValueError, "matching all-family"):
            self.verify_cli(active)
        with self.assertRaisesRegex(ValueError, "checked-out release"):
            self.verify_cli(prior, "--pins-only")
        # A lost non-House block must not prevent the independent pins proof.
        index = cloud.Store(self.api).current()[0]
        unrelated = next(s for s in index["snapshot"]["blocks"] if s not in index["pins"])
        del self.api.data[cloud.BLOBS + unrelated]
        summary = self.verify_cli(active, "--pins-only")
        self.assertEqual(summary["release"], active)
        self.assertEqual(summary["scope"], "pins-only")
        self.assertEqual(summary["pins"], 7)
        self.assertEqual(summary["coldQ2"], 1)
        self.assertNotIn("families", summary)

    def test_repin_checks_all_archives_without_replacing_the_monthly_snapshot(self):
        self.historical_pins()
        prior, active = "a" * 20, "b" * 20
        self.sync(prior)
        before = self.api.data.copy()
        index = cloud.Store(self.api).current()[0]
        result = cloud.repin(cloud.Store(self.api), self.pins, active, prior)
        self.assertEqual(result["checkedRelease"], prior)
        self.assertEqual(result["pins"], 7)
        self.assertEqual(result["coldQ2"], 1)
        self.assertEqual(cloud.Store(self.api).current()[0], dict(index, release=active))
        for key, data in before.items():
            if key != cloud.HEAD:
                self.assertEqual(self.api.data[key], data)
        self.assertEqual(self.verify_cli(active, "--pins-only")["pins"], 7)
        written = self.api.puts
        cloud.repin(cloud.Store(self.api), self.pins, active, prior)
        self.assertEqual(self.api.puts, written)

    def test_repin_preserves_last_index_on_wrong_parent_different_pins_or_corrupt_zip(self):
        self.historical_pins()
        prior, active = "a" * 20, "b" * 20
        self.sync(prior)
        written = self.api.puts
        with self.assertRaises(ValueError):
            cloud.repin(cloud.Store(self.api), self.pins, active, "c" * 20)
        changed = {**self.pins, self.name: ("d" * 64, 1)}
        with self.assertRaises(ValueError):
            cloud.repin(cloud.Store(self.api), changed, active, prior)
        self.api.data[cloud.BLOBS + self.pins[self.name][0]] = b"corrupt"
        with self.assertRaises(cloud.CorruptBlob):
            cloud.repin(cloud.Store(self.api), self.pins, active, prior)
        self.assertEqual(self.api.puts, written)

    def test_stored_drill_verifies_a_previous_full_snapshot_and_newer_pins_separately(self):
        self.historical_pins()
        prior, active = "a" * 20, "b" * 20
        self.sync(prior, "all-groups")
        self.assertEqual(self.verify_cli(prior, "--stored")["release"], prior)
        (self.lda / self.name).unlink()
        self.sync(active, None)
        uploaded = self.api.data.copy()
        summary = self.verify_cli(active, "--stored")
        self.assertEqual(summary["release"], prior)
        self.assertEqual(summary["pinRelease"], active)
        self.assertEqual(summary["coldQ2"], 1)
        self.assertEqual(summary["families"], 4)
        self.assertEqual(uploaded, self.api.data)
        with self.assertRaisesRegex(ValueError, "checked-out release"):
            self.verify_cli(prior, "--stored")
        old = cloud.Store(self.api).current()[0]
        block = next(s for s in old["snapshot"]["blocks"] if s not in old["pins"])
        self.api.data[cloud.BLOBS + block] = b"broken"
        with self.assertRaises(cloud.CorruptBlob):
            self.verify_cli(active, "--stored")

    def test_verify_rejects_missing_historical_pins_and_wrong_form_counts(self):
        release = "a" * 20
        self.sync(release)
        with self.assertRaisesRegex(ValueError, "historical"):
            self.verify_cli(release, "--pins-only")
        self.historical_pins()
        self.sync(release)
        self.pins[self.name] = self.pins[self.name][0], 2
        with self.assertRaisesRegex(ValueError, "ZIP contents"):
            self.verify_cli(release)

    def test_verify_fails_on_corrupt_cold_download_and_removes_restored_files(self):
        release = "a" * 20
        self.historical_pins()
        self.sync(release)
        q2 = cloud.BLOBS + self.pins[cloud.archive_name("2025-q2")][0]
        self.api.gets.clear()
        get = self.api.get_object

        def corrupt_second_read(**kwargs):
            obj = get(**kwargs)
            if kwargs["Key"] == q2 and self.api.gets.count(q2) == 2:
                obj["Body"] = io.BytesIO(b"corrupt")
            return obj

        with (patch.object(self.api, "get_object", side_effect=corrupt_second_read),
              patch.object(cloud, "restore_lda", wraps=cloud.restore_lda) as probe,
              self.assertRaises(cloud.CorruptBlob)):
            self.verify_cli(release)
        self.assertFalse(probe.call_args.args[2].parent.exists())

    def test_missing_and_partial_configuration(self):
        self.assertIsNone(cloud.client())
        os.environ["R2_ACCOUNT_ID"] = "a" * 32
        with self.assertRaises(ValueError):
            cloud.client()
        os.environ.update(R2_ACCOUNT_ID="untrusted.example.org", R2_ACCESS_KEY_ID="fake", R2_SECRET_ACCESS_KEY="fake")
        with self.assertRaises(ValueError):
            cloud.client()

    def test_budget_block_prevents_client_creation_before_any_bucket_listing(self):
        os.environ.update(R2_ACCOUNT_ID="a" * 32, R2_ACCESS_KEY_ID="fake", R2_SECRET_ACCESS_KEY="fake")
        with (patch.object(r2_budget, "check", side_effect=cloud.BudgetBlocked("blocked")),
              patch("boto3.client") as client):
            with self.assertRaises(cloud.BudgetBlocked):
                cloud.client()
            client.assert_not_called()

    def test_budget_block_stops_botocore_retry_during_initial_listing(self):
        from botocore.exceptions import EndpointConnectionError

        os.environ.update(R2_ACCOUNT_ID="a" * 32, R2_ACCESS_KEY_ID="fake", R2_SECRET_ACCESS_KEY="fake")
        with (patch.object(r2_budget, "time") as clock,
              patch.object(r2_budget, "check", side_effect=[None, cloud.BudgetBlocked("blocked")]) as check):
            clock.monotonic.return_value = 0
            api = cloud.client()
            self.addCleanup(api.close)

            def fail_first_send(request):
                clock.monotonic.return_value += r2_budget.RECHECK_SECONDS
                raise EndpointConnectionError(endpoint_url="https://example.invalid")

            with (patch.object(api._endpoint.http_session, "send", side_effect=fail_first_send) as send,
                  patch("botocore.endpoint.time.sleep"),
                  self.assertRaises(cloud.BudgetBlocked)):
                cloud.Store(api)
            send.assert_called_once()
            self.assertEqual(check.call_count, 2)

    def test_standard_sdk_retries_are_bounded_and_tls_verification_remains_on(self):
        os.environ.update(R2_ACCOUNT_ID="a" * 32, R2_ACCESS_KEY_ID="fake", R2_SECRET_ACCESS_KEY="fake")
        with patch.object(r2_budget, "check"), patch("boto3.client") as client:
            cloud.client()
        params = client.call_args.kwargs
        self.assertTrue(params.get("verify", True))
        self.assertTrue(params["endpoint_url"].startswith("https://"))
        self.assertEqual(params["config"].retries, {"mode": "standard", "total_max_attempts": 3})

    def test_pins_require_exact_quarter_url_digest_and_counts(self):
        for k, v in (("id", "2025-q2"), ("archive", "https://example.org/test.zip"),
                     ("sha256", "invalid"), ("forms", 0), ("held", 1), ("checkedAt", "2025-07-01")):
            with self.subTest(field=k), self.assertRaises(ValueError):
                cloud.published_pins(dict(self.coverage, periods=[{**self.row, k: v}]))

    @patch.object(cloud, "house_files")
    def test_restore_only_omitted_pins_never_overwrites(self, house):
        self.assertTrue(self.sync(scope=None))
        self.api.gets.clear()
        self.zip.unlink()
        house.return_value = {self.name}
        self.assertEqual(cloud.restore_lda(cloud.Store(self.api), self.pins, self.lda), 0)
        self.assertFalse(self.api.gets)
        house.return_value = set()
        with self.assertRaises(ValueError):
            cloud.restore_lda(cloud.Store(self.api), {self.name: (self.row["sha256"], 2)}, self.lda)
        self.assertFalse(self.zip.exists())
        self.assertEqual(cloud.restore_lda(cloud.Store(self.api), self.pins, self.lda), 1)
        self.assertEqual(cloud.checksum(self.zip), self.row["sha256"])
        self.zip.write_bytes(b"keep me")
        self.assertEqual(cloud.restore_lda(cloud.Store(self.api), self.pins, self.lda), 0)
        self.assertEqual(self.zip.read_bytes(), b"keep me")

    @patch.object(cloud, "BLOCK", 32)
    def test_chunked_round_trip_and_deduplication(self):
        self.assertTrue(self.sync())
        writes = self.api.puts
        self.assertTrue(self.sync())
        self.assertEqual(self.api.puts, writes)
        self.assertEqual(cloud.restore(cloud.Store(self.api), self.dest), ("first", "local-bootstrap"))
        for name, path in cloud.inputs(self.cache):
            self.assertEqual((self.dest / name).read_bytes(), path.read_bytes())
        self.assertFalse((self.dest / "lda/ignore.log").exists())
        with self.assertRaises(ValueError):
            cloud.restore(cloud.Store(self.api), self.dest)

    def test_partial_runs_do_not_promote_all_family_snapshot(self):
        self.assertFalse(cloud.full_run({"groups": []}, "first"))
        summary = dict(id="first", groups=list(cloud.GROUPS), offline=False, failures=[], held=[])
        self.assertTrue(cloud.full_run(summary, "first"))
        for changes in (dict(groups=["core"]), dict(offline=True), dict(failures=["votes"]),
                        dict(held=["pending"]), dict(id="other")):
            self.assertFalse(cloud.full_run({**summary, **changes}, "first"))
        self.sync(scope=None)
        with self.assertRaises(ValueError):
            cloud.restore(cloud.Store(self.api), self.dest)
        self.sync()
        before = self.fec.read_bytes()
        self.fec.write_bytes(b"partial run")
        self.sync("second", None)
        self.assertEqual(cloud.restore(cloud.Store(self.api), self.dest)[0], "first")
        self.assertEqual((self.dest / "fec/2026/data.csv").read_bytes(), before)

    def test_failed_or_corrupt_upload_cannot_replace_previous_release(self):
        self.sync()
        old = self.api.data[cloud.HEAD]
        self.fec.write_bytes(b"candidate")
        self.api.fail = True
        with self.assertRaises(OSError):
            self.sync("second")
        self.api.fail = False
        self.api.corrupt = True
        with self.assertRaises(ValueError):
            self.sync("second")
        self.assertEqual(self.api.data[cloud.HEAD], old)
        self.assertEqual(cloud.restore(cloud.Store(self.api), self.dest)[0], "first")
        self.api.corrupt = False
        self.assertTrue(self.sync("second"))

    def test_corrupt_restore_and_unsafe_paths_never_publish_a_tree(self):
        self.sync()
        key = cloud.BLOBS + self.row["sha256"]
        original = self.api.data[key]
        self.api.data[key] = b"x" * len(original)
        with self.assertRaises(ValueError):
            cloud.restore(cloud.Store(self.api), self.dest)
        self.assertFalse(self.dest.exists())
        self.api.data[key] = original
        index = cloud.Store(self.api).current()[0]
        index["snapshot"]["files"][0][0] = "lda/../../escape"
        raw = json.dumps(index).encode()
        self.api.data[cloud.BLOBS + cloud.digest(raw)] = raw
        self.api.data[cloud.HEAD] = cloud.digest(raw).encode()
        with self.assertRaises(ValueError):
            cloud.restore(cloud.Store(self.api), self.dest)
        self.assertFalse(self.dest.exists())
        self.assertFalse((self.root / "escape").exists())

    def test_limits_include_unrelated_objects_and_cleanup_is_scoped(self):
        for n in range(1001):
            self.api.data["foreign/" + str(n)] = b"x"
        self.api.data[cloud.BLOBS + "not-a-digest"] = b"protected"
        with patch.object(cloud, "LIMIT", 1100), self.assertRaises(ValueError):
            self.sync()
        self.assertNotIn(cloud.HEAD, self.api.data)
        self.sync()
        orphan = cloud.BLOBS + "a" * 64
        self.api.data[orphan] = b"old"
        self.sync()
        self.assertNotIn(orphan, self.api.data)
        self.assertEqual(self.api.data[cloud.BLOBS + "not-a-digest"], b"protected")
        self.assertEqual(self.api.data["foreign/1000"], b"x")

    def test_write_budget_fails_before_index_promotion(self):
        with patch.object(cloud, "MAX_WRITES", 3), self.assertRaises(ValueError):
            self.sync()
        self.assertNotIn(cloud.HEAD, self.api.data)
        self.assertLessEqual(self.api.puts, 3)

    def test_interrupted_bootstrap_can_retry_without_a_prior_pointer(self):
        self.api.corrupt = True
        with self.assertRaises(ValueError):
            self.sync()
        self.assertNotIn(cloud.HEAD, self.api.data)
        self.api.corrupt = False
        self.assertTrue(self.sync())
        self.assertEqual(cloud.restore(cloud.Store(self.api), self.dest)[0], "first")
