"""Publish only tested data exports from the scheduled worker. Never force push."""
from __future__ import annotations

import json
import os
import subprocess
import sys
from pathlib import Path

from source_io import ROOT, DATA, read
from release import verify


def git(*args, check=True):
    return subprocess.run(["git", *args], cwd=ROOT, capture_output=True, check=check, text=True).stdout.strip()


def note(message):
    print(message, flush=True)
    with open(os.environ["GITHUB_STEP_SUMMARY"], "a") as out:
        out.write(message + "\n\n")


def main():
    if os.getenv("GITHUB_REF") != "refs/heads/main" or os.getenv("GITHUB_EVENT_NAME") not in ("schedule", "workflow_dispatch"):
        raise SystemExit("Only the default branch may run the publisher")
    report = read(ROOT / ".cache/refresh/latest.json")
    if not report["groups"]:
        return
    release_id = verify(DATA)
    if release_id != report["id"] or report["offline"]:
        raise SystemExit("Publisher requires a matching live run")
    note("## Checked release " + release_id)
    note("Requested groups " + ", ".join(report["groups"]))
    note((ROOT / ".cache/refresh/digest.md").read_text())
    for line in report["held"] + report["review"]:
        note("- " + line)
    if report["failures"]:
        note("Previous exports retained for " + ", ".join(report["failures"]))
    if os.getenv("REHEARSAL") == "true":
        note("Rehearsal only. No publication.")
        return
    start = os.environ["GITHUB_SHA"]
    remote = git("ls-remote", "origin", "refs/heads/main").split()[0]
    if git("rev-parse", "HEAD") != start:
        raise SystemExit("Unexpected checkout revision. Retry against main.")
    git("add", "--", "data")
    staged = git("diff", "--cached", "--name-only").splitlines()
    if not staged:
        note("No export changed.")
        return
    if any(not p.startswith("data/") or not p.endswith(".json") for p in staged):
        raise SystemExit("Unexpected file in release")
    git("config", "user.name", "github-actions[bot]")
    git("config", "user.email", "41898282+github-actions[bot]@users.noreply.github.com")
    git("commit", "-m", "Refresh verified public records " + release_id)
    if report["review"] or start != remote:
        if start != remote:
            note("Main advanced during validation. Review and retest the data against the new revision.")
        branch = "data-review/" + os.environ["GITHUB_RUN_ID"] + "-" + os.environ["GITHUB_RUN_ATTEMPT"]
        git("push", "origin", "HEAD:refs/heads/" + branch)
        with open(os.environ["GITHUB_OUTPUT"], "a") as out:
            print("review=true", file=out)
        note("[Review material changes](https://github.com/" + os.environ["GITHUB_REPOSITORY"] + "/compare/main..." + branch + "?expand=1)")
        return
    git("push", "origin", "HEAD:refs/heads/main")
    new = git("rev-parse", "HEAD")
    try:
        subprocess.run([sys.executable, "scripts/smoke.py", "--wait", "900"], cwd=ROOT, check=True)
    except subprocess.CalledProcessError:
        if git("ls-remote", "origin", "refs/heads/main").split()[0] == new:
            git("revert", "--no-edit", new)
            git("push", "origin", "HEAD:refs/heads/main")
            note("Reverted the data-only commit after the public smoke check failed.")
            subprocess.run([sys.executable, "scripts/smoke.py", "--wait", "900"], cwd=ROOT, check=True)
        raise
    note("Verified the published release on lobbied.org.")


if __name__ == "__main__":
    main()
