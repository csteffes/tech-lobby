import io
import json
import os
import subprocess
import tempfile
import traceback
import urllib.error
import urllib.request
from pathlib import Path
from unittest import TestCase
from unittest.mock import patch

from scripts import fec_sources, lda_sources, source_io


SECRET = "fixture-DEADBEEF-12345"
REGULATIONS = "https://api.regulations.gov/v4/comments"


class APISecrets(TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.cache = Path(directory.name)
        self.enterContext(patch.dict(os.environ, FEC_API_KEY=SECRET, DATA_GOV_API_KEY=SECRET))
        self.enterContext(patch.object(lda_sources, "API_KEY", SECRET))
        self.enterContext(patch.object(lda_sources, "API", self.cache / "lda"))
        self.enterContext(patch.object(lda_sources, "reserve_request"))
        self.fec = fec_sources.Sources(self.cache / "fec", 2026)

    def assert_clean(self):
        for f in self.cache.rglob("*"):
            if f.is_file():
                self.assertNotIn(SECRET, str(f))
                self.assertNotIn(SECRET.encode(), f.read_bytes())

    def test_keys_are_absent_from_redirected_urllib_requests(self):
        handler = urllib.request.HTTPRedirectHandler()
        with patch("urllib.request.urlopen") as fetch:
            fetch.return_value.__enter__.return_value.read.return_value = b"{}"
            for run, name, value in [
                (lambda: lda_sources.request(lda_sources.BASE, api=True), "Authorization", "Token " + SECRET),
                (lambda: fec_sources.request(fec_sources.API, {"X-Api-Key": SECRET}), "X-api-key", SECRET),
            ]:
                run()
                request = fetch.call_args.args[0]
                self.assertEqual(request.get_header(name), value)
                redirected = handler.redirect_request(request, None, 302, "Moved", {}, "https://example.org/")
                self.assertIsNone(redirected.get_header(name))
                self.assertFalse(redirected.header_items())
                self.assertNotIn(SECRET, request.full_url)

    def test_curl_key_only_on_stdin_no_redirect_and_no_cache_leaks(self):
        def curl(argv, **kwargs):
            self.assertEqual(argv[1], "--disable")
            self.assertNotIn("--location", argv)
            self.assertNotIn(SECRET, " ".join(argv))
            self.assertNotIn(SECRET, kwargs["env"].values())
            self.assertEqual(argv[argv.index("--header") + 1], "@-")
            self.assertEqual(kwargs["input"], "X-Api-Key: " + SECRET + "\n")
            Path(argv[argv.index("-o") + 1]).write_bytes(b'{"data":[]}')
            return subprocess.CompletedProcess(argv, 0, "200")

        with patch.object(source_io.subprocess, "run", side_effect=curl):
            response, _ = source_io.fetch(REGULATIONS, cache=self.cache, api_key=SECRET, validate=json.loads)
        self.assertEqual(json.loads(response)["data"], [])
        self.assert_clean()

    def test_regulations_refuses_redirects_and_reflected_metadata(self):
        for status, header in (("302", "Location: https://example.org"),
                               ("200", "ETag: " + SECRET.replace("-", "%2D"))):
            def curl(argv, **kwargs):
                self.assertNotIn("--location", argv)
                Path(argv[argv.index("-o") + 1]).write_bytes(b'{"data":[]}')
                Path(argv[argv.index("-D") + 1]).write_text(header)
                return subprocess.CompletedProcess(argv, 0, status, SECRET)

            with patch("subprocess.run", side_effect=curl) as fetch:
                with self.assertRaises((OSError, ValueError)) as caught:
                    source_io.fetch(REGULATIONS, cache=self.cache, api_key=SECRET)
                self.assertNotIn(SECRET, str(caught.exception))
                fetch.assert_called_once()
                self.assert_clean()
        self.assertFalse(any(f.is_file() for f in self.cache.rglob("*")))

    def test_reflected_key_never_reaches_cache_or_diagnostics(self):
        payload = json.dumps({"next": "https://example.org/?api_key=" + SECRET, "results": [],
                              "pagination": {"count": 0}, "count": 0}).encode()

        def curl(argv, **kwargs):
            Path(argv[argv.index("-o") + 1]).write_bytes(payload)
            return subprocess.CompletedProcess(argv, 0, "200")

        def urllib_reply(*args, **kwargs):
            response = io.BytesIO(payload)
            response.headers = {}
            return response

        with patch("urllib.request.urlopen", side_effect=urllib_reply), patch("subprocess.run", side_effect=curl):
            for run in (lambda: lda_sources.query({}), lambda: list(self.fec.pages("filings", {})),
                        lambda: source_io.fetch(REGULATIONS, cache=self.cache, api_key=SECRET)):
                with self.assertRaises((ValueError, OSError)) as caught:
                    run()
                self.assertNotIn(SECRET, str(caught.exception))
                self.assert_clean()
        self.assertFalse(any(f.is_file() for f in self.cache.rglob("*")))

    def test_http_failures_strip_reason_and_redirect_location(self):
        error = urllib.error.HTTPError("https://example.org/" + SECRET, 401, SECRET, {}, None)
        with patch("urllib.request.urlopen", side_effect=error), patch("subprocess.run", side_effect=OSError(SECRET)):
            for run in (lambda: lda_sources.query({}), lambda: list(self.fec.pages("filings", {})),
                        lambda: source_io.fetch(REGULATIONS, cache=self.cache, api_key=SECRET)):
                try:
                    run()
                except OSError:
                    self.assertNotIn(SECRET, traceback.format_exc())
                else:
                    self.fail("An authentication error must stop the refresh")

    def test_disallow_credentials_in_urls_custom_headers_or_untrusted_hosts(self):
        with patch("urllib.request.urlopen") as fetch, patch("subprocess.run") as curl:
            for run in (lambda: lda_sources.query({"api_key": SECRET}),
                        lambda: list(self.fec.pages("filings", {"API-KEY": SECRET})),
                        lambda: fec_sources.request(fec_sources.BULK, {"X-Api-Key": SECRET}),
                        lambda: source_io.fetch(REGULATIONS, cache=self.cache, api_key=SECRET + "\nOther: value"),
                        lambda: source_io.fetch(REGULATIONS, cache=self.cache, headers=["X-Api-Key: " + SECRET]),
                        lambda: source_io.fetch("https://example.org/", cache=self.cache, api_key=SECRET)):
                with self.assertRaises(ValueError) as caught:
                    run()
                self.assertNotIn(SECRET, str(caught.exception))
            fetch.assert_not_called()
            curl.assert_not_called()
