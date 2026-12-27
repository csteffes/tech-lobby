"""Refresh independent sources in a disposable release staging directory."""
from __future__ import annotations

import json
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

if __package__:
    from .ingest_congress import STAGES
    from .release import validate_core
else:
    from ingest_congress import STAGES
    from release import validate_core


TEXT_OUTPUTS = ("migrations.json", "versions.json", "congress-review.json", "bill-text-sources.json")
LOBBYING_OUTPUTS = (
    "snapshot.json", "lda-coverage.json", "lda-related.json", "lda-registrations.json",
    "lda-retired-profiles.json", "filing-measures.json", "firm-filing-bills.json",
    "held-bill-references.json", "network-evidence.json",
)


def _restore(data, saved, files):
    for name in files:
        if (saved / name).is_file():
            shutil.copy2(saved / name, data / name)
        else:
            (data / name).unlink(missing_ok=True)


def restore_lobbying(data, saved):
    """Hold a pending quarterly close without reverting other source checks."""
    _restore(data, saved, LOBBYING_OUTPUTS)


def _validate_lobbying(data):
    snapshot = validate_core(data)
    ids = {f["uuid"] for f in snapshot["filings"]}
    measures = json.loads((data / "filing-measures.json").read_bytes())
    if (measures["scanned"] != len(ids) or set(measures["held"]) - ids or
            any(uid not in ids for rows in measures["citations"].values() for uid in rows)):
        raise ValueError("Catalog citations disagree with the effective filings")
    evidence = json.loads((data / "network-evidence.json").read_bytes())
    if evidence["retrievedAt"] != snapshot["retrievedAt"] or set(evidence["reports"]) - ids:
        raise ValueError("Network evidence disagrees with the effective filings")
    for name in ("firm-filing-bills.json", "held-bill-references.json"):
        if set(json.loads((data / name).read_bytes())) - ids:
            raise ValueError(f"Unknown filing in {name}")


def run_core(work: Path, script, network_insights) -> dict[str, bool]:
    """Run each source against the last successful versions of its dependencies."""
    data = work / "data"
    statuses = {}

    def attempt(stage, files, action):
        # Multiple stages share congress-sources.json. Snapshot it immediately
        # before the stage to preserve earlier successful updates in this run.
        with tempfile.TemporaryDirectory(dir=work) as folder:
            saved = Path(folder)
            for name in files:
                if (data / name).is_file():
                    shutil.copy2(data / name, saved / name)
            try:
                action()
            except (subprocess.SubprocessError, ValueError, OSError, KeyError, TypeError) as err:
                _restore(data, saved, files)
                print(f"Retained prior {stage} exports. {type(err).__name__}: {err}", file=sys.stderr)
                statuses[stage] = False
            else:
                statuses[stage] = True

    for stage, (files, _) in STAGES.items():
        attempt(stage, (*files, "congress-sources.json"),
                lambda stage=stage: script("ingest_congress", "--only", stage, fetch=True))
    attempt("legislation", TEXT_OUTPUTS, lambda: script("build_migration", fetch=True))

    def lobbying():
        # All lookups below depend on the same full-text filings. A cache
        # mismatch or incomplete downstream join must hold this whole family.
        script("ingest_lda", fetch=True)
        script("build_snapshot")
        script("build_measure_references")
        script("build_firm_bills")
        script("build_network_evidence")
        _validate_lobbying(data)
        network_insights()

    attempt("lobbying", LOBBYING_OUTPUTS, lobbying)
    return statuses
