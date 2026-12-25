# Congress Tracker

Congress Tracker follows federal lobbying dollars on seven technology categories:

- Artificial intelligence
- Semiconductors
- Cloud and data centers
- Cybersecurity
- Telecommunications
- Crypto and digital assets
- Autonomous vehicles

The figures come from quarterly Lobbying Disclosure Act reports published by the U.S. Senate Office of Public Records at [LDA.gov](https://lda.gov/). A filing reports one quarterly amount, not a dollar split by issue. This app matches category language in the specific-issue text and attributes the client's full quarterly lobbying total to each matched category.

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
```

`scripts/ingest_lda.py` downloads matching filings for 2025 Q1 through the latest completed 2026 quarter into `/tmp/lda-ingest`. `scripts/build_snapshot.py` classifies those filings and writes `data/snapshot.json`.

Senate Office of Public Records cannot vouch for the data or analyses derived from these data after the data have been retrieved from LDA.gov.
