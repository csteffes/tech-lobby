# Congress Tracker

Congress Tracker follows federal lobbying trends and spending across seven technology categories:

- Artificial intelligence
- Semiconductors
- Cloud and data centers
- Cybersecurity
- Telecommunications
- Crypto and digital assets
- Autonomous vehicles

## What it shows

- **Overview (`/`)**: Multi-category quarterly trend chart (growth index, dollar spend, or active organizations), executive pulse cards, top tech companies lobbying Congress, and per-category breakdowns with a toggle between **Tech companies**, **Tech + trade groups**, and **All organizations**.
- **Companies (`/companies`)**: Interactive leaderboard of technology companies lobbying the U.S. House and Senate, with filters by timeframe (latest quarter, trailing 4 quarters, all 7 quarters), category, chamber contacted, and sort order (spend, QoQ dollar jump, YoY growth, 7-quarter growth).
- **Company profiles (`/companies/[slug]`)**: Consolidated parent-company quarterly trend, categories lobbied, House/Senate and federal agency contacts, outside lobbying firms retained, and searchable filings linking to original LDA.gov disclosures.
- **Categories (`/categories/[slug]`)**: Category spend trends, top spenders, most-contacted agencies, and searchable filings.
- **Method (`/method`)**: Details on company alias consolidation, expense vs. outside-firm reconciliation, and LDA caveats.

Company names across the overview, leaderboard, profiles, category pages, and filing lists show a local logo tile. When a mark is unavailable, the tile falls back to a two-letter monogram.

## Run locally

```bash
npm install
npm run dev -- -H 127.0.0.1 -p 43187
```

Open [http://127.0.0.1:43187](http://127.0.0.1:43187).

## Refresh the snapshot

Anonymous LDA API access is limited to 15 requests per minute, so the app reads a local snapshot instead of calling the API on each page view.

```bash
python3 scripts/ingest_lda.py
python3 scripts/build_snapshot.py
python3 scripts/fetch_logos.py
```

`scripts/ingest_lda.py` downloads matching filings for 2025 Q1 through 2026 Q3 into `/tmp/lda-ingest`. `scripts/build_snapshot.py` consolidates company aliases, classifies organizations, extracts House/Senate and agency contacts, and writes `data/snapshot.json`. `scripts/fetch_logos.py` resolves company domains, downloads square marks into `public/logos/`, and writes `data/company-logos.json`.

Senate Office of Public Records cannot vouch for the data or analyses derived from these data after the data have been retrieved from LDA.gov.
