#!/usr/bin/env python3
"""Build candidate releases away from the checkout. No writes to data/ without --apply."""
from __future__ import annotations

import argparse
import contextlib
import fcntl
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
from datetime import date, datetime, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

import quality_review
from release import GROUPS, close_ready, identity, inventory, manifest, parse, plan, review_changes, verify
from source_io import DATA, ROOT, read, save

CACHE = ROOT / ".cache"
RUNS = CACHE / "refresh"
ARCHIVE = RUNS / "releases"
NY = ZoneInfo("America/New_York")


@contextlib.contextmanager
def lock():
    RUNS.mkdir(parents=True, exist_ok=True)
    with (RUNS / "worker.lock").open("w") as handle:
        try:
            fcntl.flock(handle, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError as err:
            raise SystemExit("A refresh is already running") from err
        yield


def archive(data):
    key = identity(inventory(data))
    target = ARCHIVE / key
    if not target.exists():
        ARCHIVE.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(dir=ARCHIVE) as work:
            copy = Path(work) / "data"
            shutil.copytree(data, copy)
            copy.rename(target)
    return target


def swap(source, dest, baseline):
    """Publish a complete directory, preserving the checkout on a failed rename."""
    if identity(inventory(dest)) != baseline:
        raise RuntimeError("Data changed during assembly")
    with tempfile.TemporaryDirectory(dir=dest.parent) as work:
        after, before = Path(work) / "next", Path(work) / "old"
        shutil.copytree(source, after)
        if inventory(source) != inventory(after):
            raise ValueError("Staging checksum mismatch")
        dest.rename(before)
        try:
            after.rename(dest)
        except BaseException:
            before.rename(dest)
            raise


KEYS_BY_SCRIPT = {
    "scripts/ingest_lda.py": {"LDA_API_KEY"},
    "scripts/build_nonprofit_lobbying.py": {"LDA_API_KEY"},
    "scripts/build_nonprofit_election.py": {"LDA_API_KEY", "FEC_API_KEY"},
    "scripts/ingest_fec.py": {"FEC_API_KEY"},
    "scripts/ingest_congress.py": {"DATA_GOV_API_KEY", "CONGRESS_API_KEY"},
    "scripts/public_records.py": {"DATA_GOV_API_KEY", "REGULATIONS_API_KEY"},
    "scripts/legiscan.py": {"LEGISCAN_API_KEY"},
}
API_KEYS = set().union(*KEYS_BY_SCRIPT.values())


def command_env(env, cmd):
    allowed = KEYS_BY_SCRIPT.get(cmd[2], set()) if len(cmd) >= 3 and cmd[0] == sys.executable else set()
    return {name: value for name, value in env.items()
            if (name not in API_KEYS or name in allowed) and not name.startswith("R2_")}


def call(work, env, *cmd):
    print("→", *map(str, cmd), flush=True)
    # During a close the anonymous LDA rate limit also applies to late
    # amendments, missing UUIDs and every page in the overlap window.
    timeout = 14400 if "scripts/ingest_lda.py" in cmd else 7200
    subprocess.run(list(map(str, cmd)), cwd=work, check=True, env=command_env(env, cmd), timeout=timeout)


def validate(work, env):
    call(work, env, sys.executable, "-B", "-m", "unittest", "discover", "-s", "tests", "-p", "test_*.py")
    for task in ("test", "typecheck", "lint", "build"):
        call(work, env, "npm", "run", task)
    call(work, env, sys.executable, "-B", "scripts/smoke.py", "--start")


def pipeline(group, work, env, args, p):
    def script(name, *params, fetch=False):
        call(work, env, sys.executable, "-B", "scripts/" + name + ".py", *params,
             *(["--offline"] if args.offline and fetch else []))
    data = work / "data"
    if group == "core":
        from core_pipeline import run_core
        return run_core(work, script, lambda: call(work, env, "npm", "run", "network:insights"))
    elif group == "states":
        script("legiscan", fetch=True)
    elif group == "profiles":
        script("build_nonprofit_lobbying", fetch=True)
    elif group == "contributions":
        script("build_ld203", fetch=True)
    elif group == "election":
        if env.get("FEC_API_KEY"):
            script("build_nonprofit_election", "--cache", env.get("FEC_CACHE") or CACHE / "fec",
                   "--cycle", parse(data, "fec")["cycle"], "--output", data / "nonprofit-election.json", fetch=True)
    elif group == "money":
        path = Path(env.get("FEC_CACHE") or CACHE / "fec")
        current = int(parse(data, "fec")["cycle"])
        params = ["--cache", path, "--cycle", current]
        daily = [] if args.weekly else ["--daily"]
        script("ingest_fec", *params, *daily, "--output-dir", data, fetch=True)
        if args.complete or p["asOf"].endswith("-01") or (args.as_of - date.fromisoformat(parse(data, "fec-discovery")["asOf"])).days >= 30:
            script("ingest_fec", *params, "--discovery-only", "--output-dir", data, fetch=True)
        if p["cycle"] != current:
            # Never overwrite a verified cycle with an unpublished one.
            script("ingest_fec", "--cycle", p["cycle"], "--cache", path, *daily,
                   "--output-dir", data, "--allow-pending", fetch=True)
    elif group == "quotes":
        script("verify_quotes", *(["--changed"] if args.mode != "full" else []), fetch=True)
        script("build_evidence")
    elif group in ("annual", "records", "comments"):
        script("public_records", "--group", group, fetch=True)


def selected(args, p, jobs):
    if args.only:
        return args.only
    if args.mode == "pulse":
        return ["core"] if p["intensive"] else []
    # One complete private input capture per month, also catching up after downtime.
    if args.mode == "full" or p["rechecks"] or (
        args.as_of.day >= 2 and jobs.get("complete", jobs.get("annual", {})).get("success", "")[:7] != p["asOf"][:7]
    ):
        return list(GROUPS)
    # A missed schedule catches up on the next run.
    def elapsed(group):
        value = jobs.get(group, {}).get("success")
        return (args.as_of - date.fromisoformat(value)).days if value else 999
    return [g for g in GROUPS if elapsed(g) >= {"profiles": 7, "quotes": 7, "annual": 30, "states": 7, "election": 7}.get(g, 1)
            or g in ("core", "contributions")]


def record_core(statuses, data, saved, env, args, p, checks, now, jobs, failures, held):
    from core_pipeline import restore_lobbying
    keep_previous = not statuses["lobbying"]
    if not keep_previous and p["through"] != p["published"]:
        eligible = not args.offline and args.as_of == now.astimezone(NY).date()
        if not eligible or not close_ready(p, checks, now, parse(data, "lda-coverage")):
            held.append("New quarter awaits two live checks and the seven-day close window")
            archive(data)
            restore_lobbying(data, saved)
            keep_previous = True
    if keep_previous:
        env["LOBBIED_THROUGH"] = p["published"]
    for stage, ok in statuses.items():
        if not ok:
            failures.append(stage)
            jobs[stage] = {**jobs.get(stage, {}), "status": "stale", "failed": p["asOf"]}
        elif not args.offline and not (stage == "lobbying" and keep_previous):
            jobs[stage] = dict(success=p["asOf"], status="checked")
    if not all(statuses.values()):
        jobs["core"] = {**jobs.get("core", {}), "status": "partial", "failed": p["asOf"]}
    elif not args.offline:
        jobs["core"] = dict(success=p["asOf"], status="checked")


def run(args):
    now = datetime.now(timezone.utc)
    snap = parse(DATA, "snapshot")
    p = plan(args.as_of, snap["latestPeriodId"])
    prior = read(DATA / "release.json", {})
    jobs = prior.get("jobs", {})
    groups = selected(args, p, jobs)
    last_ledger = jobs.get("ledger", {}).get("success", "2000-01-01")
    args.complete = set(groups) == set(GROUPS)
    args.weekly = (args.complete or args.mode == "full" or bool(p["rechecks"]) or
                   (args.as_of - date.fromisoformat(last_ledger)).days >= 7)
    print(json.dumps({**p, "groups": groups}), flush=True)
    if args.plan or not groups:
        if not args.plan:
            save(RUNS / "latest.json", dict(plan=p, groups=[], review=[], held=[], failures=[]))
        return
    original = archive(DATA)
    checks_path = RUNS / "closes.json"
    checks = read(checks_path, {})
    prior_checks = json.loads(json.dumps(checks))
    failures, held = [], []
    env = {**os.environ, "LOBBIED_THROUGH": p["through"], "INPUT_AS_OF": p["asOf"],
           "PYTHONDONTWRITEBYTECODE": "1", "NEXT_TELEMETRY_DISABLED": "1"}
    if env.get("DATA_GOV_API_KEY") and not env.get("FEC_API_KEY"):
        env["FEC_API_KEY"] = env["DATA_GOV_API_KEY"]
    if args.complete:
        env["REGULATIONS_FULL_REFRESH"] = "1"
    access = {"election": env.get("FEC_API_KEY"), "states": env.get("LEGISCAN_API_KEY"),
              "comments": env.get("REGULATIONS_API_KEY") or env.get("DATA_GOV_API_KEY")}
    # Filings close in Eastern time. File publication and retrieval dates are UTC.
    if not args.offline and args.as_of == now.astimezone(NY).date():
        env["INPUT_AS_OF"] = now.date().isoformat()
    # A staging directory includes exactly the application files needed by builders.
    with tempfile.TemporaryDirectory(dir=RUNS) as folder:
        work = Path(folder)
        for d in ("scripts", "data", "lib", "app", "components", "tests", "public"):
            shutil.copytree(ROOT / d, work / d, ignore=shutil.ignore_patterns("__pycache__"))
        for f in ROOT.iterdir():
            if f.is_file() and f.suffix in (".js", ".json", ".mjs", ".ts") and not f.name.startswith("."):
                shutil.copy2(f, work)
        (work / ".cache").symlink_to(CACHE, target_is_directory=True)
        (work / "node_modules").symlink_to(ROOT / "node_modules", target_is_directory=True)
        data = work / "data"
        for group in GROUPS:
            if group not in groups:
                continue
            saved = work / "saved"
            shutil.copytree(data, saved)
            started = time.monotonic()
            try:
                result = pipeline(group, work, env, args, p)
                if group == "core":
                    record_core(result, data, saved, env, args, p, checks, now, jobs, failures, held)
                elif not args.offline:
                    if group in access and not access[group]:
                        failures.append(group)
                        jobs[group] = {**jobs.get(group, {}), "status": "key required", "failed": p["asOf"]}
                    else:
                        jobs[group] = dict(success=p["asOf"], status="checked")
            except (subprocess.SubprocessError, ValueError, OSError, KeyError) as err:
                failures.append(group)
                print(f"Retained prior {group} exports. {type(err).__name__}: {err}", file=sys.stderr)
                shutil.rmtree(data)
                saved.rename(data)
                jobs[group] = {**jobs.get(group, {}), "status": "stale", "failed": p["asOf"]}
                if group == "core":
                    env["LOBBIED_THROUGH"] = p["published"]
            finally:
                print(f"{group} took {time.monotonic()-started:.1f}s", flush=True)
                if saved.exists():
                    shutil.rmtree(saved)
        if args.weekly and "money" in groups and "money" not in failures and not args.offline:
            jobs["ledger"] = {"success": p["asOf"], "status": "checked"}
        if not args.offline and not failures and not held and args.complete:
            jobs["complete"] = {"status": "checked", "success": p["asOf"]}
        quality_review.build(original, data, p["asOf"])
        changes = review_changes(original, data)
        result = manifest(data, jobs)
        verify(data)
        if args.test:
            # Turbopack cannot follow node_modules outside the project root.
            (work / "node_modules").unlink()
            shutil.copytree(ROOT / "node_modules", work / "node_modules", symlinks=True)
            validate(work, env)
            verify(data)
        candidate = archive(data)
        private_store = os.getenv("PRIVATE_SOURCE_ARCHIVE")
        if private_store and not args.offline and not failures and not held and args.complete:
            from source_archive import capture_release
            print("Private input snapshot", capture_release(Path(private_store), result["id"]))
        summary = dict(plan=p, id=result["id"], previous=original.name, review=changes,
                       failures=failures, held=held, groups=groups, offline=args.offline)
        save(RUNS / "latest.json", summary)
        if args.apply:
            if not args.test and not os.getenv("GITHUB_ACTIONS"):
                raise SystemExit("Use --test with --apply outside a disposable CI checkout")
            swap(data, DATA, original.name)
            if checks != prior_checks and "core" not in failures and "lobbying" not in failures:
                save(checks_path, checks)
        print(json.dumps(summary, indent=2))
        print("Candidate at", candidate)
        if failures:
            raise SystemExit(2)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--mode", choices=["daily", "pulse", "full"], default="daily")
    parser.add_argument("--as-of", type=date.fromisoformat, default=datetime.now(NY).date())
    parser.add_argument("--only", choices=GROUPS, nargs="+")
    parser.add_argument("--plan", action="store_true")
    parser.add_argument("--offline", action="store_true")
    parser.add_argument("--apply", action="store_true")
    parser.add_argument("--test", action="store_true")
    parser.add_argument("--check", action="store_true")
    parser.add_argument("--rollback", metavar="RELEASE_ID")
    args = parser.parse_args()
    with lock():
        if args.check:
            print(verify(DATA))
        elif args.rollback:
            if not args.rollback.isalnum() or len(args.rollback) != 20:
                raise SystemExit("Invalid release ID")
            source = ARCHIVE / args.rollback
            if verify(source) != args.rollback:
                raise SystemExit("Invalid release")
            current = archive(DATA)
            if args.apply:
                swap(source, DATA, current.name)
            print("Restored" if args.apply else "Available", args.rollback, "previous", current.name)
        else:
            run(args)


if __name__ == "__main__":
    main()
