# Internal audit, 25 December 2026

Scope: the existing Congress Tracker codebase and data, and six comparison sites. Competitor detail is in
`docs/research/competitors.md`. Status words: **implemented**, **partial**, **missing**, **needs improvement**.

## What the site had

| Area | Status | Notes |
| --- | --- | --- |
| Federal AI lobbying totals by quarter, 2025 Q1 to 2026 Q3 | implemented | LDA.gov quarterly reports, 7,862 filings after matching. |
| Company profiles with filings and links to LDA.gov | partial | Lobbying only. No campaign money, positions, objectives or votes. |
| Company consolidation | needs improvement | Duplicate identities: General Catalyst, Lightspeed, Capital Group, Recording Industry Association, ASCAP, SIIA, BSA, AI Policy Network. |
| Organization type | needs improvement | Venture firms other than a16z, SoftBank and Paradigm were typed "other". |
| Politician profiles | missing | |
| Bill tracking | missing | `/categories/[slug]` only redirected home. |
| Campaign finance | missing | |
| Policy objectives, outcomes, text comparison, position comparison | missing | |
| Relationship network, regulatory analysis, timelines, migration | missing | |
| Revolving door, alerts, feed, share cards | missing | |
| Methodology page | partial | Accurate on the core LDA rules, silent on the defects below. |

## Data accuracy defects found in the existing site

1. **All-issue dollars labeled as AI spend.** Every page said "AI spend" or "AI lobbying spend". An LD-2
   reports one figure for every issue lobbied that quarter. Fixed by relabeling every figure as the
   all-issue total on filings that discuss AI, with the explanation next to the number.
2. **Growth distorted by matching.** Verizon's in-house report for 2025 Q1 ($2.99M) does not mention AI, so
   only a $30K outside-firm filing was counted; later quarters counted the full in-house total. The site
   showed "+9300%" and named Verizon the fastest riser. Fixed by pulling every filing for tracked
   organizations and suppressing growth when the two quarters rest on different reporting bases.
3. **Mixed reporting basis.** 71 organizations had some quarters on in-house expenses and others on
   outside-firm income only.
4. **Amendment order.** Amendments were deduplicated after AI matching, so 14 superseded originals stayed in
   when the amendment dropped the AI text. Fixed: deduplicate first.
5. **Client description in the match.** 43 filings matched only on the client's general description, which the
   method page did not disclose. Fixed: match the specific-issue text only.
6. **Lobbyist names and covered positions were discarded** at ingest. Now kept.
7. **No source attribution beyond the filing link** for derived figures.

## Comparison sites, in brief

| Site | Strongest at | Weakest at |
| --- | --- | --- |
| AI Policy Tracker | Current bill tracking, state positions, open data, accuracy sample | No politicians or campaign money; all-issue dollars |
| The AI Lobby | Wide feature list, downloads | Totals disagree across its own pages; months out of date |
| Transformer tracker | AI super PAC spending by race, money flows, public correction | No lobbying or bills |
| The World of AI | Filing-level AI filter, member timelines, lobbyist covered positions, RSS | Counts differ by page; client names split (OPENAI vs OPENAI OPCO) |
| AI Money Watch | Filing-level independent expenditures, per-candidate share image | One network only |
| Follow The Money | Company, member and bill pages in one system, revolving door | Not AI-focused; OpenAI and Anthropic pages missing; method behind sign-in |

None of the six showed side-by-side legislative text, traced a provision from one bill into another, or
published documented company policy objectives with outcomes. Those are the main openings.

## Target features

| Feature | Before | Plan |
| --- | --- | --- |
| 1 Lobbying outcomes | missing | Documented objectives with requested text, amendments, outcome and stage; success rates with sample size |
| 2 Legislative fingerprints | missing | Side-by-side comparisons with highlighted differences; exact, similar and documented authorship kept apart |
| 3 Industry infighting | missing | Position grid and head-to-head comparison across 16 issues, each cell sourced |
| 4 Indirect influence | missing | Relationship explorer with funding, membership, employment and spending kept separate |
| 5 Regulatory capture | missing | Coverage, thresholds, exemptions and both sides of the argument for each major bill |
| 6 Position reversals | missing | Timelines with quotes, money, votes and a non-causation note |
| 7 Legislative migration | missing | Automated text matching across the 119th Congress, plus version-to-version changes |
| 8 Alerts | missing | Watchlist in the browser, RSS and JSON feeds; email needs a mail provider |
| 9 Revolving door | missing | LDA covered positions plus sourced career moves |
| 10 Live feed | missing | Built from LDA, FEC, Congress and Federal Register records plus sourced events; per-item pages and share cards |

## Five questions

| Question | Before | After this work |
| --- | --- | --- |
| Who is spending | partial | Lobbying, super PACs, corporate PACs, executives and employees, kept separate |
| Who are they trying to influence | partial | Chambers and agencies from filings; members from votes, sponsorship and super PAC spending |
| What are they trying to accomplish | missing | Positions, objectives, filing text naming bills |
| How successful | missing | Objectives with outcomes, bill stages, text that moved into larger bills |
| Who benefits | missing | Regulatory analysis pages with both sides |
