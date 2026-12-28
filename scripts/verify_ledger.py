"""Replay a matching monthly FEC archive offline, printing only aggregate comparisons."""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

if __package__:
    from .source_io import DATA, ROOT, read
else:
    from source_io import DATA, ROOT, read


def verify_inputs(folder, inputs):
    if not inputs or not any(name.startswith("indiv") for name in inputs):
        raise ValueError("Missing transaction inventory")
    for name, item in inputs.items():
        if Path(name).name != name:
            raise ValueError("Invalid transaction file")
        path = folder / name
        if not path.is_file() or path.stat().st_size != item["bytes"]:
            raise ValueError(f"Snapshot lacks a matching {name}. Compare the monthly and weekly source dates.")
        with path.open("rb") as source:
            if hashlib.file_digest(source, "sha256").hexdigest() != item["sha256"]:
                raise ValueError(f"Snapshot and weekly file versions differ for {name}")
    print("Matched the published hashes for", len(inputs), "FEC inputs.", flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    cache = parser.parse_args().archive.resolve() / "fec"
    proof = read(DATA / "fec-coverage.json")
    cycle = str(proof["cycle"])
    verify_inputs(cache / cycle, proof.get("transactionInputs") or proof["inputs"])
    with tempfile.TemporaryDirectory() as folder:
        output = Path(folder) / "data"
        shutil.copytree(DATA, output)
        # Never pass storage credentials to a source parser. A changed or
        # missing document fails the replay instead of querying a newer feed.
        result = subprocess.run(
            [sys.executable, "-B", "scripts/ingest_fec.py", "--offline", "--cycle", cycle, "--cache", str(cache),
             "--output-dir", str(output)], cwd=ROOT,
            env={"PATH": os.environ["PATH"], "INPUT_AS_OF": proof["asOf"]},
            stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True)
        if result.returncode:
            # Do not disclose donor records or raw response contents.
            raise ValueError("Archived FEC transaction replay failed. Verify the source vintage and supporting filings.")
        published = read(DATA / "fec.json")
        replay = read(output / "fec.json")
        fields = ("companyPacGifts", "companyPacSummaries", "employeeGifts", "employerCampaigns",
                  "executiveGifts", "orgGifts", "receiptClassifications", "unverifiedExecutiveMatches")
        if any(field not in replay or field not in published for field in fields):
            raise ValueError("Missing FEC transaction export")
        different = [field for field in fields if replay[field] != published[field]]
        print(json.dumps({field: len(replay[field]) if isinstance(replay[field], (list, dict)) else replay[field]
                          for field in fields}), flush=True)
        if different:
            raise ValueError("Weekly aggregates differ for " + ", ".join(different))
        print("All eight weekly FEC transaction fields reproduced from verified archived inputs.")


if __name__ == "__main__":
    main()
