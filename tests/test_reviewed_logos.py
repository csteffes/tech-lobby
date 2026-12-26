import json
import unittest
from unittest.mock import patch

from scripts import fetch_logos as logos


class ReviewedLogos(unittest.TestCase):
    def test_refresh_preserves_reviewed_marks_and_explicit_fallbacks(self):
        manifest = json.loads(logos.MANIFEST.read_text())
        with patch.object(logos, "fetch", side_effect=AssertionError("Unexpected network lookup")):
            for slug, mark in logos.REVIEWED.items():
                with self.subTest(slug=slug):
                    result = logos.process_company({"slug": slug, "name": slug})
                    if mark is None:
                        self.assertIsNone(result["file"])
                        self.assertNotIn(slug, manifest)
                        continue
                    self.assertTrue(mark["source"].startswith("https://"))
                    self.assertEqual(manifest[slug], {"domain": result["domain"], "src": result["file"]})
                    self.assertEqual(result["file"], f"/logos/{slug}.png")
                    with (logos.LOGO_DIR / f"{slug}.png").open("rb") as asset:
                        self.assertEqual(asset.read(8), b"\x89PNG\r\n\x1a\n")

    def test_ibm_keeps_the_horizontal_eight_bar_mark(self):
        self.assertEqual(logos.REVIEWED["ibm"]["domain"], "ibm.com")
        with (logos.LOGO_DIR / "ibm.png").open("rb") as asset:
            header = asset.read(24)
        width = int.from_bytes(header[16:20], "big")
        height = int.from_bytes(header[20:24], "big")
        self.assertGreater(width, 2 * height)
        self.assertGreaterEqual(width, 168)
