# Congress Tracker

Congress Tracker follows how technology companies try to shape AI policy in the United States: lobbying, campaign money, bills, votes, documented positions, and what happened to the changes they asked for.

Dollar figures on lobbying pages are all-issue totals. A filing counts when its specific-issue text discusses AI, but the filing reports one amount for every issue lobbied that quarter. The site does not treat that amount as AI-only spending, and it does not treat lobbying spending as payments to members of Congress.

## Pages

- **Overview (`/`)**: quarterly lobbying totals for organizations whose filings discuss AI, the major-company trend, and searchable filings.
- **Trends (`/trends`)**: quarter-over-quarter change in lobbying totals, filing counts, topic mentions, bill introductions, and the largest comparable increases and decreases.
- **Companies (`/companies`, `/companies/[slug]`)**: leaderboard and profiles, including positions, policy requests, bills named in filings, campaign money kept separate from lobbying, and relationships.
- **Firms (`/firms`, `/firms/[slug]`)**: outside lobbying firms ranked by reported income on filings that discuss AI, the clients they represented, and the limits of what those filings show about results.
- **Compare (`/compare`)**: documented positions side by side, with quotes and sources.
- **Bills (`/bills`, `/bills/[slug]`)**: 119th Congress AI bills, sponsors, votes, who lobbied, and where the text went.
- **Congress (`/people`)**: members, the AI bills they sponsored, their votes, and independent spending for or against them.
- **Money (`/money`)**: AI-aligned super PACs, donors, and independent expenditures.
- **Feed (`/feed`, `/feed.xml`)**: lobbying filings, campaign money, bill actions, Federal Register documents, and curated policy developments.
- **Research (`/research`)**: objectives and outcomes, legislative fingerprints, provisions across bills, the influence network, position histories, who a bill covers, and the revolving door.
- **Watchlist (`/watch`)**: follows saved in the browser. Email alerts are not available yet.
- **Method (`/method`)**: how each figure is collected and what it does not show.

## Run locally

```bash
npm install
npm run dev -- -H 127.0.0.1 -p 43187
```

Open [http://127.0.0.1:43187](http://127.0.0.1:43187).

## Refresh the data

```bash
python3 scripts/ingest_lda.py
python3 scripts/build_snapshot.py
python3 scripts/ingest_fec.py
python3 scripts/ingest_congress.py
python3 scripts/build_migration.py
python3 scripts/verify_quotes.py
python3 scripts/build_evidence.py
python3 scripts/build_firm_bills.py
python3 scripts/fetch_logos.py
```

LDA downloads need network access and, without `LDA_API_KEY`, run at the anonymous rate limit. FEC bulk files are read from `FEC_CACHE` (default `.cache/fec`). Curated research lives in `data/evidence/*.json` and must follow `docs/evidence-schema.md`. `scripts/build_evidence.py` publishes only records that pass those rules and whose quotes were found in the cited source.

Senate Office of Public Records cannot vouch for the data or analyses derived from these data after the data have been retrieved from LDA.gov.
