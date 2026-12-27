# Public data operations

## What runs

[Public data refresh](https://github.com/csteffes/tech-lobby/actions/workflows/refresh.yml) uses main and one publication lock. Scheduled runs check the calendar in America/New_York. Retrieval timestamps are UTC. Git stores tested public releases, including the source status, dates and checksums in `data/release.json`. Application pages never need a live government API.

| Frequency | Work |
| --- | --- |
| Daily at 10:17 UTC | Recheck the congressional catalog and text, rosters, votes, agency notices and hearing queue. Reconcile the overlapping LDA posting window with all supported House archives. Refresh registrations, LD-203, committee summaries, regular and rapid spending, and federal submission indexes. |
| Near the LD-2 filing deadline | Run additional core checks around 04:17, 16:17 and 22:17 UTC, from three days before to two days after the deadline. |
| Every seven days | Rebuild the larger campaign transactions and receipts, nonprofit profiles, and changed or unreachable citations. Previously verified citations expire for rechecking after 30 days. |
| Monthly | Check the IRS filing indexes, grantmaker export, California pilot and committee discovery. The worker catches up based on stored dates. |
| At a quarter close | Preserve the last published quarter until after the adjusted due date, two reconciliations at least 24 hours apart and seven elapsed calendar days from the deadline. Recheck 30 and 90 days later. |

A separate [heartbeat](https://github.com/csteffes/tech-lobby/actions/workflows/heartbeat.yml) checks both the named daily run and the public manifest against main. A missing successful run, a deployment mismatch or a release older than 36 hours triggers an alert. Check pending review branches as well as failed jobs. It shares GitHub availability with the worker. Avoid depending on workflow notifications alone if schedules are disabled or the repository becomes inactive.

The first Q4 2026 check is eligible January 21, 2027 and the first publication candidate January 27. The semiannual contribution deadline rolls to February 1. A first report in a new election cycle stays pending until a complete ingestion can be verified. Bare bill links remain with the 119th Congress.

## Access and storage

Set repository Actions secrets when registered credentials are available. No credentials are needed for building and reading the exported site.

| Secret | Effect without it |
| --- | --- |
| `LDA_API_KEY` | LDA.gov calls run at the anonymous rate. Bulk House XML and prior verified UUIDs supply the historical base. The unfiltered posting window began December 20, 2026. |
| `FEC_API_KEY` | Use the checked original report catalog for the six primary committees and linked committees. Additional OpenFEC report discovery and fresh nonprofit election data require a key. A gap retains the last verified export. |
| `DATA_GOV_API_KEY` | A registered key enables Congress.gov hearing collection and the Regulations.gov pilot. Alternatively supply `CONGRESS_API_KEY` and `REGULATIONS_API_KEY` independently. Without access, the selected House hearing records and docket links remain available. |

Raw filings and donor information belong in private storage. Keep `.cache` out of Git. GitHub caches public congressional documents, the LDA posting cursor and clean comparison dates. It does not retain a permanent raw archive. A durable private batch host can run the same command with persistent `SOURCE_CACHE`, `LDA_CACHE`, `CONGRESS_CACHE` and `FEC_CACHE` directories. Preserve the prior raw paths and release folders for a historical replay. Do not mix different retrieval dates while claiming an earlier vintage. A missing cache or a changed checksum can block an offline rebuild.

### Private snapshots

On a private host, set `PRIVATE_SOURCE_ARCHIVE` to a persistent directory with mode 0700. A live run that completes all seven groups without failures or holds then records a content-addressed snapshot and prints its index key. Only the runner's temporary working copy of public documents is pruned in GitHub Actions. No remote storage is configured by this repository.

For a manual snapshot of a populated local cache, run the first command below. It records source blobs, checksums, release ID and Git revision. Reuse an existing index key to restore to an empty location in a fresh checkout at that revision. Use the original cutoff and access settings. Rerun the checks and compare the candidate ID with the archived release before relying on a replay. A saved index alone cannot prove that a cache matches the site. The example uses the December 27 inputs.

```bash
.cache/venv/bin/python scripts/source_archive.py .cache/private-inputs
# In a new checkout with dependencies installed and no existing .cache directory
python3.12 scripts/source_archive.py /absolute/path/to/private-inputs --restore INDEX_KEY --into .cache
python3.12 scripts/refresh.py --as-of 2026-12-27 --offline --mode full
```

Keep the store, restored files and any copies off public CI, Git, and web servers. The snapshot contains original public filings, including raw FEC records. Keep the archive on an access-controlled volume with an appropriate retention policy.

## Checks and decisions

A staged collection failure restores that collection, marks it stale and fails the workflow after independent verified work has been considered. The release manifest, underlying JSON checksums, Python and TypeScript tests, typecheck, lint, production build and HTTP/RSS checks must all succeed before pushing. For an uncomplicated change the bot publishes data only. A concurrent change to main aborts publication. A failed live check triggers a data-only revert if the bot still owns the head revision.

Material updates go to a `data-review/` branch. The run summary includes a comparison link. The repo disallows bot-created pull requests by default. An editor can inspect that diff and merge after checking the sources. New top-ten entries, revisions to historical leaders, new client identities, material source-count changes, newly attributed organizational money and research changes require review. The first set of rankings for a new quarter necessarily triggers review. Do not merge a stale candidate after main advances. Rerun against the current baseline.

Start with the run summary and the largest corrections. Local runs also write `.cache/refresh/changes.json` in cents, a weekly review digest and `sample.csv` with 100 included and up to 100 nearby excluded filings. Review for false matches, unresolved identities and activity-specific contact. These stratified samples do not estimate recall across the population. Record the reviewer, reason, decision and time against source IDs. The lead files under `data` do not confer endorsement or contribute to spending totals.

The [related reports search](https://lobbied.org/research/disclosures?view=related) shows separate House extracts for spelling variants and adjacent topics. They stay outside the ranking series until a reviewed definition change and historical replay. A local sample includes the archive location and exact XML member for each nearby record. The published posting window is the fallback if the runner cache expires. A held candidate cannot skip postings since the last public release.

Agency comments are limited to two pilot dockets. Each comment must map through a document object ID. Search metadata is separate from a reviewed position. California checks cover the CAL-ACCESS disclosure cross-reference, change log and amendment tables and a legislative delta. Retain distinct periods and confirm identity continuity through the transition before any state figures are published. The IRS collector checks XML against the indexed filer and period. Outgoing grant candidates stay in the private review queue. No report identifies the source of an unrestricted donation by inference.

## Run and recover

Use the setup in the [README](../README.md). These are examples with a populated local cache.

```bash
.cache/venv/bin/python scripts/refresh.py --plan --as-of 2027-01-27
.cache/venv/bin/python scripts/refresh.py --only core
.cache/venv/bin/python scripts/refresh.py --as-of 2026-12-27 --offline --mode full
.cache/venv/bin/python scripts/refresh.py --test --apply
.cache/venv/bin/python scripts/refresh.py --check
.cache/venv/bin/python scripts/smoke.py --start
.cache/venv/bin/python scripts/smoke.py --origin https://lobbied.org --wait 900
```

Other independent groups are `profiles`, `contributions`, `money`, `quotes`, `annual` and `records`. A manual Actions dispatch defaults to rehearsal. It tests a candidate without publishing or advancing close dates. Live scheduled checks alone advance the public release automatically.

For local recovery, check the target with `scripts/refresh.py --rollback RELEASE_ID` and add `--apply` to restore a validated saved directory. Verify again and rebuild. For production, revert the release commit on main, keeping code and data together, and verify the deployed ID before attempting another run. If the release was a review branch that never reached main, keep the last good publication and correct the underlying source or mapping.
