import hashlib
import tempfile
import unittest
from pathlib import Path

from scripts.verify_ledger import verify_inputs


class LedgerRestore(unittest.TestCase):
    def test_require_matching_vintage(self):
        with tempfile.TemporaryDirectory() as folder:
            p = Path(folder)
            name = "indiv26.zip"
            row = {"bytes": 4, "sha256": hashlib.sha256(b"2026").hexdigest()}
            with self.assertRaises(ValueError):
                verify_inputs(p, {name: row})
            (p / name).write_bytes(b"2025")
            with self.assertRaises(ValueError):
                verify_inputs(p, {name: row})
            (p / name).write_bytes(b"2026")
            verify_inputs(p, {name: row})
            with self.assertRaises(ValueError):
                verify_inputs(p, {name: row, "../data.txt": row})
            with self.assertRaises(ValueError):
                verify_inputs(p, {})
