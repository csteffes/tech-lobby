# Lobbied

Lobbied follows how technology companies try to shape AI policy in the United States: lobbying, campaign money, bills, votes, documented positions, and what happened to the changes they asked for.

Dollar figures on lobbying pages are all-issue totals. A filing counts when its specific-issue text discusses AI, but the filing reports one amount for every issue lobbied that quarter. The site does not treat that amount as AI-only spending, and it does not treat lobbying spending as payments to members of Congress.

## Pages

- **Home (`/`)** shows the five highest quarterly totals among AI filers reporting House or Senate contact. Switch between **Tech** and **All organizations** and use arrows or chart bars to change quarters. See [how the filters and client totals work](docs/homepage-filters.md).
- **Trends (`/trends`)** compares quarters, annual changes and complete four-quarter periods. The company chart tracks eight organizations. Direct visits include all branches. Links from Home carry the Congress filter.
- **Filings (`/filings`)** lets readers search the underlying disclosures and open the original reports.
- **Companies (`/companies`, `/companies/[slug]`)**: leaderboard and profiles, including positions, policy requests, bills named in filings, campaign money kept separate from lobbying, and relationships.
- **Firms (`/firms`, `/firms/[slug]`)**: outside lobbying firms ranked by reported income on filings that discuss AI, the clients they represented, and the limits of what those filings show about results.
- **Compare (`/compare`)**: documented positions side by side, with quotes and sources.
- **Bills (`/bills`, `/bills/[slug]`)**: 119th Congress AI bills, sponsors, votes, who lobbied, and where the text went.
- **Congress (`/people`)**: members, the AI bills they sponsored, their votes, and independent spending for or against them.
- **Campaign money (`/money`)**: AI-aligned super PACs, donors, and independent expenditures.
- **Feed (`/feed`, `/feed.xml`)**: lobbying filings, campaign money, bill actions, Federal Register documents, and curated policy developments.
- **Research (`/research`)**: objectives and outcomes, legislative fingerprints, provisions across bills, the influence network, [The Lobbying Network](/research/lobbying-map), position histories, who a bill covers, and the revolving door.
- **[Nonprofit funding](docs/nonprofit-funding.md) (`/nonprofits`)** links reported gifts to nonprofit profiles and shows lobbying, firm relationships and separate election records. Start at Research → Relationships. The guide covers sources, updates and verification.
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
npm run network:evidence -- --download
python3 scripts/fetch_logos.py
```

The Lobbying Network uses the four quarters ending at the selected period. Its evidence builder reads the LDA cache and fills gaps from House quarterly XML files and individual LD-2 forms. Run it after refreshing the snapshot and bill references. Omit `--download` for a cached rebuild. Keep the generated `data/network-evidence.json` with the snapshot.

Both `npm run snapshot` and `npm run network:evidence` regenerate the local [homepage story shortlist](docs/network-insights.md). Use the one generated after the evidence refresh for editorial review, or run `npm run network:insights` separately. Only reviewed stories in `lib/network-stories.ts` can appear on the homepage.

LDA downloads need network access and, without `LDA_API_KEY`, run at the anonymous rate limit. FEC bulk files are read from `FEC_CACHE` (default `.cache/fec`). Curated research lives in `data/evidence/*.json` and must follow `docs/evidence-schema.md`. `scripts/build_evidence.py` publishes only records that pass those rules and whose quotes were found in the cited source.

Senate Office of Public Records cannot vouch for the data or analyses derived from these data after the data have been retrieved from LDA.gov.
