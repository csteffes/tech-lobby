# Public data operations

## What runs

[Public data refresh](https://github.com/csteffes/tech-lobby/actions/workflows/refresh.yml) uses main and one publication lock. Scheduled runs check the calendar in America/New_York. Retrieval timestamps are UTC. Git stores tested public releases, including the source status, dates and checksums in `data/release.json`. Application pages never need a live government API.

| Frequency | Work |
| --- | --- |
| Daily at 10:17 UTC | Recheck the congressional catalog and text, rosters, votes, agency notices and the committee event and printed hearing indexes. Reconcile the overlapping LDA posting window with all supported House archives. Refresh registrations, LD-203, committee summaries, regular and rapid spending, and federal submission indexes. |
| Daily at 03:17 UTC | Check for a successful scheduled primary collection in the prior 20 hours. If absent, retry the daily plan under the same publication lock. Manual runs and recovery jobs never satisfy the primary heartbeat. |
| Near the LD-2 filing deadline | Run additional core checks around 04:17, 16:17 and 22:17 UTC, from three days before to two days after the deadline. |
| Every seven days | Rebuild the larger campaign transactions and receipts, nonprofit profiles, LegiScan state bill index and changed or unreachable citations. Previously verified citations expire for rechecking after 30 days. |
| Monthly | Beginning on the second day, run every collection for a private snapshot, including the IRS filing indexes, grantmaker export, California pilot and committee discovery. The worker catches up based on stored dates. |
| At a quarter close | Preserve the last published quarter until after the adjusted due date, two reconciliations at least 24 hours apart and seven elapsed calendar days from the deadline. Recheck 30 and 90 days later. |

The catalog, rosters, votes, rule notices, committee meetings, printed hearing volumes, bill text and lobbying now recover separately. The previous export and its date stay in place for each failed stage. New-quarter holds apply only to lobbying. OpenFEC nonprofit elections and Regulations.gov comments run independently of the rest of the finance and federal records work. Unresolved failures raise an Actions alert after eligible updates publish.

A missing historical LD-2 file can be used only if its exact filename, URL, SHA-256, form count and prior reconciliation match the published release. The worker checks the ZIP, re-parses its filings and reconciles the live posting window, including any gap in the affected period. The coverage table shows the original archive check date. A missing new quarter, changed checksum, unverified archive or incomplete posting check cannot authorize a new close.

A separate [heartbeat](https://github.com/csteffes/tech-lobby/actions/workflows/heartbeat.yml) checks both the named daily run and the public manifest against main. It also checks every job and source date against its daily, weekly or monthly window with the quarter-close hold accounted for. A missing successful run, a deployment mismatch or a release older than 36 hours triggers an alert. An unavailable credential prevents the full run from claiming success. Check pending review branches as well as failed jobs. It shares GitHub availability with the worker. Avoid depending on workflow notifications alone if schedules are disabled or the repository becomes inactive.

The first Q4 2026 check is eligible January 21, 2027 and the first publication candidate January 27. The semiannual contribution deadline rolls to February 1. A first report in a new election cycle stays pending until a complete ingestion can be verified. Bare bill links remain with the 119th Congress.

## Access and storage

Set repository Actions secrets when registered credentials are available. No credentials are needed for building and reading the exported site.

| Secret | Effect without it |
| --- | --- |
| `LDA_API_KEY` | LDA.gov calls run at the anonymous rate. Bulk House XML and prior verified UUIDs supply the historical base. The unfiltered posting window began December 20, 2026. |
| `FEC_API_KEY` | Defaults to `DATA_GOV_API_KEY`. Without either, use the checked original report catalog for the six primary committees and linked committees. Additional OpenFEC report discovery and fresh nonprofit election data require a key. A gap retains the last verified export. |
| `DATA_GOV_API_KEY` | A registered key enables Congress.gov hearing collection and the Regulations.gov pilot. Alternatively supply `CONGRESS_API_KEY` and `REGULATIONS_API_KEY` independently. Without access, the selected House hearing records and docket links remain available. |

Raw filings and donor information belong in private storage. Keep `.cache` out of Git. GitHub caches public congressional documents, the LDA posting cursor and clean comparison dates. It does not retain a permanent raw archive. A durable private batch host can run the same command with persistent `SOURCE_CACHE`, `LDA_CACHE`, `CONGRESS_CACHE` and `FEC_CACHE` directories. Preserve the prior raw paths and release folders for a historical replay. Do not mix different retrieval dates while claiming an earlier vintage. A missing cache or a changed checksum can block an offline rebuild.

### Free registrations and usage

Register at [LDA.gov](https://lda.gov/api/register/) and [api.data.gov](https://api.data.gov/signup/). Store credentials as GitHub Actions repository secrets. OpenFEC may use the shared federal key. If keeping a dedicated FEC secret, rotate it too. Requests to Congress.gov, OpenFEC and Regulations.gov use headers. The application and Vercel do not need these secrets.

Set `LEGISCAN_API_KEY` to the one [Public API](https://legiscan.com/legiscan) key assigned to this project. The weekly job queries session and master lists, including prefiles, across the 50 states and DC. It filters metadata locally and counts retries before making each request. One shared Actions cache records attempts and screened public fields. Requests run below two per second. Session lists are reused for one day and screened master lists for one hour. The client stops at 290 requests per UTC day or 8,990 per calendar month. The provider limit is 10,000 queries per month. Local runs have separate counters, so avoid concurrent collectors and check the provider dashboard before manual backfills. Without a key the last checked export stays in place. If a second national scan cannot fit within the daily allowance, the collector can use a validated national export from the same UTC date. The state search displays LegiScan attribution, modification details and [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) license. No state record contributes to federal totals.

Congress.gov publishes [committee events](https://github.com/LibraryOfCongress/api.congress.gov/blob/main/Documentation/CommitteeMeetingEndpoint.md) and [printed hearings](https://github.com/LibraryOfCongress/api.congress.gov/blob/main/Documentation/HearingEndpoint.md) separately. Each daily run scans both lists starting with the 119th Congress. The meeting collector spends up to 3,500 detail requests per run, revisiting changes and records at 7, 30 and 90 days. The publications collector rechecks new and revised volumes by chamber and jacket. Both pace calls within the [API rate limit](https://github.com/LibraryOfCongress/api.congress.gov). A cold rebuild can span multiple runs. The runner saves successful public downloads before site validation, including progress when another source fails. A partial rebuild cannot replace a complete event inventory. Use the source IDs and hashes in `data/congress-sources.json` to audit the selection. A volume and an event can describe the same hearing. Never add the two counts.

Link a new volume automatically only when the official association, Congress, chamber, date and a sufficiently specific normalized title agree. Check any exception against the actual publication and the event record. The [reviewed matches](../scripts/reviewed_hearings.json) require a specific package, committee and event date. Inspect the relevant panel, witnesses or bills before adding a match. Cover pages can link to a PDF that holds the actual record. Keep supplements distinct and mark public portions of closed sessions.

The [hearing document check](https://github.com/csteffes/tech-lobby/actions/workflows/hearing-links.yml) runs on Saturdays at 15:37 UTC. It inspects official witness statements, transcripts, printed hearings, House calendar pages and [supplemental committee programs](../data/committee-witnesses.json). It checks for PDF headers in the returned bytes because some official URLs return HTML while claiming to serve PDFs. The check retries transient failures twice and stops probing a host after throttling or three consecutive access failures. A failed or incomplete document check raises an alert. Review the Actions summary and retry after provider recovery. For a broken link, confirm the event ID, committee, witness and hearing date on the original program and in the document before replacing an exact URL in `scripts/committee_meetings.py`. Link checks cannot verify what a person said.

The supplemental list fills empty panels only. When a hearing still has no witnesses seven days after its listed date, the weekly check flags it for review. Check the relevant hearing notice, the public statement PDFs and any published transcript. Keep the committee's name and role at the time of testimony, with a source URL per program. Leave out members' statements. An empty panel can record a checked program with no outside witnesses. If a source later supplies its own roster, reconcile the new names and remove the corresponding supplemental entry before accepting the change.

The state scan retains closed sessions at the original check date, separate from active coverage. Prefiled actions dated after the check appear separately. The LD-1 and LD-203 collectors now require historical continuity. Investigate lost document IDs against the source archive before using any explicit correction in `scripts/lda_history.py`.

Reconcile the current checked-out files and check age with `python3 scripts/source_health.py --age`. Use `--live path/to/release.json` for the age check alone. The publisher checks cross-file counts and references independently from the heartbeat, allowing retained sources to stay visible if a collection fails.

The six headline PACs use itemized Schedule A rows from current original filings and reconcile to Form 3X. Grouped entries retain every supporting report. Candidate net amounts include negative adjustments. Positive candidate pairs and gross receipts answer different questions.

Regulations.gov covers the two named pilot dockets in `scripts/regulations.py`. It compares full comment inventories and rechecks details for changed documents, every 30 days and on a full refresh.

### Temporary House recovery

A separate private repository was used to seed the missing Q2 2025 House ZIP. While configured, the runner uses `HOUSE_SOURCE_REPOSITORY` and a read-only `HOUSE_SOURCE_DEPLOY_KEY` to check out one revision outside the Actions cache if R2 cannot supply this specific archive. Retire both secrets and the deploy key after a verified clean recovery from R2. The public source remains authoritative for available files.

### Cloudflare R2 Standard

Use the private Standard bucket `lobbied-sources`. Keep custom domains and the public development URL disabled. The account token has Object Read & Write permission for this bucket alone. Store `GUARDED_R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID` and `R2_SECRET_ACCESS_KEY` as repository Actions secrets. The workflow passes the account ID as `R2_ACCOUNT_ID`. Leave the old repository secret `R2_ACCOUNT_ID` unset so that rerunning a pre-guard workflow cannot connect. Missing or partial credentials fail hosted storage checks. A local build requires no Cloudflare access.

Each live refresh can restore missing House ZIPs before collection. After publication, it verifies the main revision and backs up all pinned House archives. A complete run also captures the allowlisted inputs from the House/LDA, FEC, Congress and other public sources. Material changes and concurrent updates to main go to a review branch. A completed review snapshot stays separate from the active backup. The latest House pins can be newer than the last full snapshot. Use the snapshot's own release ID for a replay. The publisher leaves the previous index active while staging all new snapshot blocks.

A full snapshot automatically starts a separate recovery job on a clean runner. It checks the release ID, reconstructs every file from R2 and compares its checksum, verifies every pinned ZIP and repeats the missing Q2 recovery in an empty directory. Only after all checks pass does the new snapshot become active. If a complete verified snapshot is missing for the current month from the second day onward, the next live daily run requests a full refresh. The runner deletes the temporary restore files. Only aggregate counts, verification status and release identifiers appear in the recovery log. Do not upload raw files as Actions artifacts or include them in Actions caches.

To audit the weekly FEC transaction ledger against an archived month, run the manual `verify-ledger` mode on main when their input hashes match. It restores the private archive on an ephemeral runner, verifies bulk file hashes and rebuilds the eight weekly transaction fields without credentials. It only reports aggregate counts and field names. If a weekly release has advanced past the snapshot, compare source dates before treating a mismatch as corruption.

The heartbeat records a warning in the job summary when the last editorial review of `data/nonprofit-gifts.json` or `data/committee-witnesses.json` is 90 days old. Only change the relevant date after checking the source material. An automatic link check or monthly grant update leaves these dates unchanged.

For a manual recovery drill on main, use the Public data refresh workflow with `verify-pins` or `verify-snapshot`. Both skip collection and publication. The latter restores the latest full snapshot and checks current House pins. When they come from different releases, the output identifies the full backup as `release` and the newer House check as `pinRelease`. When a full collection goes to review, inspect and retest its data against current main. After the exact reviewed release is published, dispatch `verify-reviewed` on main before the next sync. A clean runner compares the release ID and parent index, restores the pending snapshot and promotes it only on success. For `verify-reviewed`, if the only changes to the exports since collection were citation checks, select `previous_snapshot` to verify the preceding release on main. This option requires an exact parent release ID and identical data outside the citation files and manifest. A reviewed restore keeps the snapshot under its original ID and verifies the current House pins separately. If the next sync has already cleared unapproved blocks, collect a new full snapshot. For an immediate retry after correcting a backup failure, run `full` with rehearsal off. For an authorized offline restore use `python scripts/cloud_archive.py restore --into /private/new-cache` with an unused destination. Confirm the returned release and scope before replaying. Use `sync --bootstrap` only from a trusted, complete local cache verified against the same release while the publisher is idle.

Storage is limited to 9 billion bytes, including temporary growth and unrelated objects in the bucket. If old and new inputs cannot fit together, the script stops and retains the previous index. The worker reserves worst-case request counts for each hosted operation and local sync in a separate private object before transferring archives. Each request gets up to three attempts with TLS verification enabled. Reservations include retries and last 32 UTC days, including failed attempts. The limits are 800,000 Class A and 8 million Class B requests, below the [R2 Standard free allowance](https://developers.cloudflare.com/r2/pricing/) of 10 GB-month, 1 million Class A requests and 10 million Class B requests per month. Listing the bucket and reading the ledger can still incur requests on rejected runs. The allowance is shared with other account activity. [Budget alerts](https://developers.cloudflare.com/billing/manage/budget-alerts/) provide additional warning and do not suspend service.

After a manual publication that advances the release by one revision with identical House ZIPs, dispatch `verify-repin` on main. This **updates the private pin index** only after verifying that the existing release is current or its direct parent, checking the published SHA-256 and filing count for every quarter, and repeating the Q2 recovery. It retains the full monthly snapshot, does no cleanup and uses a conditional pointer write. Follow with `verify-pins`. Changed House files require an ordinary refresh.

#### Automatic budget shutoff

Keep an enabled $5 email budget policy in Cloudflare. Give the account token in the Actions secret `CF_NOTIFICATIONS_READ_TOKEN` only **Notifications Read**. It reads policies and history without reading the mailbox. The [R2 budget check](https://github.com/csteffes/tech-lobby/actions/workflows/r2-budget.yml) runs every four hours on main with read-only access to GitHub and no object storage keys. It checks 28 days of Cloudflare history for any budget or billing usage alert, including higher thresholds. An inaccessible API, incomplete history, missing $5 policy or failed monitor check also blocks the archive.

Each new monitor run requires its immediate predecessor to have succeeded less than 24 hours ago. A failed check breaks that chain even after an alert ages out. The shared archive client checks for an active workflow, a fresh successful run and clear live notifications before any bucket request. During transfers, the client renews permission after 60 seconds at the next request, including SDK retries. Requests already sent may finish. An authorized local restore requires the same Notifications token and R2 environment variables. GitHub can be read anonymously for this public repository or with a read-only `GH_TOKEN`.

- To pause manually, dispatch **R2 budget check** on main with **stop**. A failed run is the intended stop signal. Disabling the monitor also denies access. The site serves its last published data independently. Public collections can proceed, but unavailable House archives can delay updates and private backup or recovery jobs will report errors.
- To resume, review Cloudflare bills, usage, token access and alert history first. Resolve the problem and wait until the alert is outside the 28-day window and the billing period has reset. For initial setup or a technical outage, verify coverage for the missed interval. Enable the monitor and dispatch a **new** run on main with **arm**. This still requires the $5 policy and clear history. Dispatch **check**, then **Public data refresh** with **verify-pins**. Rerunning an old job cannot rearm access.
- [Cloudflare processes budget alerts the following day](https://developers.cloudflare.com/changelog/post/2026-06-15-budget-alerts-default-on/). Charges incurred before detection, retained storage, other services and use outside this client remain possible. This control cannot enforce an account-wide invoice ceiling.

### Private snapshots

On a private host, set `PRIVATE_SOURCE_ARCHIVE` to a persistent directory with mode 0700. A live run that completes all groups without failures or holds then records a content-addressed snapshot and prints its index key. Only the runner's temporary working copy of public documents is pruned in GitHub Actions. R2 uses the separate setup described above.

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

Other independent groups are `profiles`, `contributions`, `money`, `quotes`, `annual`, `records`, `comments`, `election` and `states`. A manual Actions dispatch defaults to rehearsal. It tests a candidate without publishing or advancing close dates. Scheduled runs and manual runs with rehearsal disabled can publish routine changes.

The first release of a new quarter includes a new top ten and goes to a `data-review/` branch. Other review triggers include new clients, changes to prior leaders or organizational receipts, lost selected hearings and revised event links. The job records a comparison link, performs the backup step and reports an error if the proposed data still need review. An ordinary waiting period before the filing deadline or reconciliation window ends does not trigger this alert. Review the change against the most recent main revision, rerun checks if main advanced, and confirm the live release after merging. A skipped review leaves the previous public release in place.

For local recovery, check the target with `scripts/refresh.py --rollback RELEASE_ID` and add `--apply` to restore a validated saved directory. Verify again and rebuild. For production, revert the release commit on main, keeping code and data together, and verify the deployed ID before attempting another run. If the release was a review branch that never reached main, keep the last good publication and correct the underlying source or mapping.
