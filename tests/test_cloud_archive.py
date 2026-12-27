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
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import cloud_archive as cloud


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

    def test_missing_and_partial_configuration(self):
        self.assertIsNone(cloud.client())
        os.environ["R2_ACCOUNT_ID"] = "a" * 32
        with self.assertRaises(ValueError):
            cloud.client()
        os.environ.update(R2_ACCOUNT_ID="untrusted.example.org", R2_ACCESS_KEY_ID="fake", R2_SECRET_ACCESS_KEY="fake")
        with self.assertRaises(ValueError):
            cloud.client()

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
        with patch.object(cloud, "MAX_OBJECTS", 3), self.assertRaises(ValueError):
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
