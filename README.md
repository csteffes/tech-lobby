# Congress Tracker

Congress Tracker follows federal lobbying on artificial intelligence: who is spending, how that spend is moving, and which filings discuss AI policy.

## What it shows

- **Overview (`/`)**: AI lobbying totals, quarterly trend, a watchlist of major AI companies (OpenAI, Google, Anthropic, SpaceX, Meta, Amazon, Nvidia, and Microsoft) with spend over time, top organizations contacting the House or Senate, and searchable AI filings, with a toggle between **Tech companies**, **Tech + trade groups**, and **All organizations**.
- **Companies (`/companies`)**: Leaderboard of organizations lobbying Congress on AI, with filters by timeframe, chamber contacted, and sort order (spend, QoQ dollar jump, YoY growth, 7-quarter growth).
- **Company profiles (`/companies/[slug]`)**: Consolidated parent-company AI spend, House/Senate and federal agency contacts, outside lobbying firms retained, and searchable filings linking to original LDA.gov disclosures.
- **Method (`/method`)**: How AI filings are matched, how company aliases are consolidated, and LDA caveats.

Company names across the overview, leaderboard, profiles, and filing lists show a local logo tile. When a mark is unavailable, the tile falls back to a two-letter monogram.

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

`scripts/ingest_lda.py` downloads AI-related filings for 2025 Q1 through 2026 Q3 into `/tmp/lda-ingest`. `scripts/build_snapshot.py` keeps filings whose specific-issue text discusses AI, consolidates company aliases, classifies organizations, extracts House/Senate and agency contacts, and writes `data/snapshot.json`. `scripts/fetch_logos.py` resolves company domains, downloads square marks into `public/logos/`, and writes `data/company-logos.json`.

Senate Office of Public Records cannot vouch for the data or analyses derived from these data after the data have been retrieved from LDA.gov.
