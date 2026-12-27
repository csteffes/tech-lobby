import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from source_archive import PATTERNS, capture, restore


class InputSnapshot(unittest.TestCase):
    @patch.dict(os.environ, {}, clear=True)
    def test_deduplicate_check_and_restore_without_overwriting(self):
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp)
            store, cache, dest = base / "private", base / "cache", base / "restored"
            for sub in PATTERNS:
                (cache / sub).mkdir(parents=True)
            (cache / "lda/2026_1stQuarter_XML.zip").write_bytes(b"sample")
            (cache / "lda/2026_2ndQuarter_XML.zip").write_bytes(b"sample")
            (cache / "lda/preview.log").write_bytes(b"ignore")
            key = capture(store, cache, "release", "commit")
            self.assertEqual(len(list((store / "blobs").iterdir())), 1)
            self.assertEqual(restore(store, key, dest), "release")
            self.assertEqual((dest / "lda/2026_2ndQuarter_XML.zip").read_bytes(), b"sample")
            self.assertFalse((dest / "lda/preview.log").exists())
            with self.assertRaises(ValueError):
                restore(store, key, dest)
            blob = next((store / "blobs").iterdir())
            blob.chmod(0o600)
            blob.write_bytes(b"tampered")
            with self.assertRaisesRegex(ValueError, "checksum"):
                restore(store, key, base / "reject")
            self.assertFalse((base / "reject").exists())
            with self.assertRaisesRegex(ValueError, "Corrupt"):
                capture(store, cache, "release", "commit")

    def test_reject_shared_directories(self):
        with tempfile.TemporaryDirectory() as tmp:
            store = Path(tmp)
            store.chmod(0o755)
            with self.assertRaisesRegex(ValueError, "0700"):
                capture(store, store, "release", "commit")
            with self.assertRaises(ValueError):
                restore(store, "../wrong", store / "dest")
            store.chmod(0o700)
