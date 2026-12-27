# Lobbied

Lobbied follows how technology companies try to shape AI policy in the United States: lobbying, campaign money, bills, votes, documented positions, and what happened to the changes they asked for.

Dollar figures on lobbying pages are all-issue totals. A filing counts when its specific-issue text discusses AI, but the filing reports one amount for every issue lobbied that quarter. The site does not treat that amount as AI-only spending, and it does not treat lobbying spending as payments to members of Congress.

## Pages

- **Home (`/`)** shows the five highest quarterly totals among AI filers reporting House or Senate contact. Switch between **Tech** and **All organizations** and use arrows or chart bars to change quarters. See [how the filters and client totals work](docs/homepage-filters.md).
- **Trends (`/trends`)** opens a quarterly heatmap of tech companies and venture firms whose AI filings list Congress. Switch between reported lobbying totals and bills named, inspect a company’s filings or compare two organizations. Explicit scope, contact and reporting window filters still work on shared links.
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

The [scheduled worker](.github/workflows/refresh.yml) builds each release in dependency order and tests the complete application. The [operations guide](docs/refresh.md) covers credentials, quarterly close, review, recovery and rollback.

Use Node 24, Python 3.12, curl, unzip and Poppler’s pdftotext. Run these commands from the repository root.

```bash
npm ci
python3.12 -m venv .cache/venv
.cache/venv/bin/python -m pip install -r scripts/requirements.txt
.cache/venv/bin/python scripts/refresh.py --plan
.cache/venv/bin/python scripts/refresh.py --check
.cache/venv/bin/python scripts/refresh.py --mode full
```

A normal run saves a candidate under `.cache/refresh/releases`. It leaves the checked-in exports alone. Use `--test --apply` to validate and install a local candidate. Editorial research lives under `data/evidence`. Only published records with claim-specific verification enter comparisons. The [network shortlist](docs/network-insights.md) is for review.

Visit [/method#sources](https://lobbied.org/method#sources) for current coverage and [/release.json](https://lobbied.org/release.json) for checksums. Search [agency records](https://lobbied.org/research/records), [hearings](https://lobbied.org/research/hearings), [registrations and contributions](https://lobbied.org/research/disclosures) and the [full reference catalog](https://lobbied.org/bills/catalog).

Senate Office of Public Records cannot vouch for the data or analyses derived from these data after the data have been retrieved from LDA.gov.
