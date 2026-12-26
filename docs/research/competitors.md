# Competitor research: AI lobbying and campaign-finance trackers

Research date: 25–26 December 2026. Pages were opened with curl, a headless Chrome session, and Exa fetch. Figures below are what those pages showed. They are not independently recomputed from LDA or FEC.

Sites studied:

1. [AI Policy Tracker — Lobbying](https://trackaipolicy.com/lobbying/)
2. [The AI Lobby](https://www.theailobby.com/)
3. [Transformer AI Campaign Finance Tracker](https://elections.transformernews.ai/)
4. [The World of AI — The Politics of AI](https://theworldofai.org/ai-ecosystem/enterprise-applications-governance-and-tools/the-politics-of-ai/)
5. [AI Money Watch](https://www.aimoneywatch.org/)
6. [Follow The Money](https://followthemoney.ai/)

## What could not be opened

- **theworldofai.org** returned HTTP 403 and a Cloudflare “Just a moment…” page to curl and to headless Chrome. Hub, lobbying, bill, member, lobbyist, press-room, data-quality, and JSON pages were read through Exa fetch. The CSV lobbying download and a live browser render of the hub were not opened. Share-card tags on that site were not checked.
- **Follow The Money** `/campaigns/2026/about/method` redirected to a sign-in page. Full method notes and some full lists sit behind a free email sign-in. `/lobbying/bills` said it was offline while being checked. `/companies/openai` and `/companies/anthropic` returned 404. `/groups/leading-the-future` returned 404. `/api/v1/topics/ai` returned 404; `/api/v1/topics/artificial%20intelligence` worked.
- **AI Money Watch** candidate and LTF pages include a “LOADING…” shell in the raw HTML. Rendered text and a headless screenshot of the Alex Bores page were readable. Bulk download was not found.
- **The AI Lobby** bill-alert delivery was not tested. Analysis RSS exists; whether alerts email anyone was not verified.
- Side-by-side bill-text comparison was not seen on any of the six sites.

Guessed child URLs under `.../the-politics-of-ai/` such as `.../the-politics-of-ai/lobbying-on-ai/` were not the live paths. Live Politics of AI pages sit on sibling paths, for example `/ai-ecosystem/enterprise-applications-governance-and-tools/lobbying-on-ai/`.

---

## 1. AI Policy Tracker (trackaipolicy.com)

### What it covers

State and federal AI bills, plus lobbying tied to those bills. Home page on 25 December 2026: “States have taken up 2,119 AI bills since January 2025. 337 are law.” “In Congress, 5 of 526 AI bills have become law.” Latest strip listed H.R. 2385 CREATE AI Act of 2026 passed the House on 14 December 2026, H.R. 5584 LIFT AI Act passed the House the same day, and S. 5171 passed the Senate on 10 December 2026.

The site does not track campaign contributions or super PAC spending. `/politicians/` and `/members/` returned 404.

### Navigation and pages opened

Nav: States, Congress, Topics, News, Lobbying, Method, Search. Also opened: home, lobbying index, OpenAI lobbying profile, Mehlman Consulting firm page, H.R. 2385, California SB 1074, Method (`/about/`), latest changes.

Lobbying index, updated 25 December 2026: search across 4,839 organizations and 441 lobbying firms. Counts on the page: 8,719 recorded positions and filings on 487 state AI bills; 11 states publish records that tie lobbying to a bill; 1,320 organizations reported federal AI lobbying.

### Visualizations

The OpenAI profile has a “Who stands where” map: organizations that took the same side of the same state bills on the left, the other side on the right, closer names sharing more bills. The page states that taking the same side shows agreement on the record and does not show that the groups worked together. Filters for state and topic were present. Headless Chrome counted 7 SVGs on that profile.

### Data sources and update cadence

Method page: nightly rebuild from official records. State bills from LegiScan and Open States. Congress from Congress.gov and GovInfo. Executive actions from the Federal Register. Lobbying from lda.gov and 11 state legislatures. Code and data: [github.com/bkharrat/AI-policy-tracker](https://github.com/bkharrat/AI-policy-tracker). The public `data/lobbying.json` on that repo returned HTTP 200 and about 11.4 MB.

Accuracy claims on the method page, December 2026 sample: 243 of 252 independently listed state AI laws were on the site with the right status; 30 sampled federal lobbying reports and 63 sampled state positions outside Texas were checked by hand. Texas records were marked incomplete. New York records had not yet been checked by hand.

### Methodology notes that affect totals

Federal dollar figures are what each quarterly report states for **all issues**, in quarters the organization lobbied on AI. The lobbying page says this is not money spent on AI alone. A filing that names a bill shows the bill was an issue; the federal table does not assign a side. State sides come from the 11 states that publish bill-tied positions.

### Strengths

- Current as of the research day.
- Bill pages link to Congress.gov or the state legislature and list each lobbying report.
- Method, accuracy sample, and open data are published.
- State position maps are specific: California SB 1074 showed 292 organizations registered for and 19 against, status Died.

### Weaknesses

- No politician profiles, no campaign money, no revolving-door pages.
- Spender rankings mix all-issue federal dollars with AI lobbying activity, so a large multi-issue client ranks high.
- OpenAI’s federal total on this site ($6.7M) matches this project’s snapshot all-period OpenAI amount, because both use LDA quarterly totals in AI-related quarters. That figure is still not AI-only spend.
- Share image is site-wide `/og.png`, not a per-page card.

### Published numbers worth cross-checking

| Figure | Where |
| --- | --- |
| 2,119 state AI bills since January 2025; 337 enacted | [Home](https://trackaipolicy.com/) |
| 5 of 526 congressional AI bills became law | [Home](https://trackaipolicy.com/) |
| 8,719 positions/filings on 487 state AI bills; 1,320 orgs with federal AI lobbying | [Lobbying](https://trackaipolicy.com/lobbying/) |
| U.S. Chamber $123M; Meta $45M; Amazon $31M; Google $23M; Microsoft $17M; NVIDIA $9.7M; Anthropic $8.8M; OpenAI $6.7M — federal all-issue dollars in AI-lobbying quarters | [Lobbying](https://trackaipolicy.com/lobbying/) |
| OpenAI: 6 state bills, $6.7M federal all issues, 60 same side / 43 other side | [OpenAI](https://trackaipolicy.com/lobbying/openai/) |
| H.R. 2385: passed House 14 December 2026; 33 organizations named the bill | [H.R. 2385](https://trackaipolicy.com/bills/us-119-hr-2385/) |
| California SB 1074: 292 for, 19 against, Died | [SB 1074](https://trackaipolicy.com/bills/ca-2025-sb-1074/) |
| Mehlman Consulting: 62 AI clients | [Lobbying](https://trackaipolicy.com/lobbying/) |

This project’s LDA snapshot, retrieved 25 December 2026, covers 2025 Q1 through 2026 Q3 and 7,862 AI filings. Company all-period amounts in that snapshot: Meta $45.24M, Amazon $31.01M, Google $22.76M, Microsoft $16.88M, NVIDIA $9.66M, Anthropic $8.77M, OpenAI $6.74M. Those line up with the tracker’s rounded lobbying-page figures. The snapshot’s “all” scope sums quarterly all-issue amounts on AI filings and is a different total from any single company figure.

---

## 2. The AI Lobby (theailobby.com)

### What it covers

A broad AI-policy site: state and federal bills, company lobbying profiles, PAC money, enforcement, revolving door, analysis, and downloadable tables. Sitemap listed 337 URLs.

Home claims seen earlier in this research: 1,561+ AI bills, $217.5M AI lobbying 2013–2026, 18 enforcement actions totaling $53.4M, $277.7M PAC money, 15 revolving-door moves, 20 companies. Several featured items were dated April 2026. Colorado SB24-205 was still described as effective June 2026.

### Navigation and pages opened

Nav: Bills, States, Companies, Money, Analysis, Congress, Federal, International, Hearings, Calendar, Topics, Digest, Countdown, Downloads, Methodology, Corrections, plus tools (leaderboard, state comparison, bill tracker, timeline, quiz, company compare, money map, bill alert, enforcement, PAC tracker, bill predictor, correlation tracker).

Opened: home, bills index, money, methodology, downloads, connections, bill alerts, Anthropic company profile, Ted Cruz congress profile, PAC tracker, correlation tracker, corrections, about, analysis pieces, `/bills/us/us-create-ai`.

### Visualizations

`/connections` is a set of lists with tabs (Company → Bills, Company → Recipients, State → Companies, Gov → Industry), not a drawn network. Meta was listed at $25.0M total lobbying on that page. Headless Chrome counted 2 SVGs. A money-map tool is linked from the nav; its rendered map was not confirmed in a screenshot.

### Data sources and update cadence

Methodology: Senate LDA; AI lobbying identified by issue codes SCI, CPT, TEC plus keyword scan of the issues text; the full filing amount is attributed when AI is a listed issue. The page notes this may overcount. Other sources named: state legislature trackers (NCSL, MultiState, LegiScan), FEC, FTC enforcement records, Brookings, NCSL.

Stated cadence: state bills weekly; federal lobbying quarterly; campaign contributions monthly; company profiles as needed.

Downloads page: CSV and JSON for bills, state scores, company lobbying, federal timeline, and other tables, CC BY-NC, non-commercial. A headless click downloaded `state-scores.csv` (51 jurisdictions), `federal-timeline.csv` (32 dated events), and `company-lobbying.csv` (28 company rows). The company CSV totals do not match the company profile pages: Meta $53,300,000 in the CSV versus $25.0M on the connections page and $53.9M on the money page; Anthropic $5,450,000 in the CSV versus $4.0M on the Anthropic profile; OpenAI $4,490,000 in the CSV versus $3.5M on the OpenAI profile seen earlier.

### Methodology and freshness problems seen

- Money page headline: “$225M Total AI Lobbying (2024-2026)” and also “$225M+ into federal lobbying since 2020”. Home had said $217.5M for 2013–2026.
- Quarterly series on the money page runs Q1 2024 $18.2M through Q1 2026 $35.2M. No Q2 or Q3 2026 quarter was shown.
- Anthropic profile: $4.0M total federal lobbying, $1.6M in Q1 2026, PAC connection Public First Action $20.0M. Transformer’s Anthropic page shows $40.00M corporate donations to Public First Action Inc.
- Congress list “Showing 50 of 50” included people who are not current voting members in the same way as sitting House and Senate members, including JD Vance, Kevin McCarthy, Ken Buck, Cathy McMorris Rodgers, and Anna Eshoo.
- `/bills/us/us-create-ai` showed S. 2905 titled CREATE AI Act (AI Benchmarking), last action 22 September 2025, status In Committee. AI Policy Tracker and Follow The Money both show H.R. 2385, CREATE AI Act of 2026, passed the House on 14 December 2026.
- Bills index: 400+ bills, 32 enacted, 345 pending, “52 States With Bills”.
- Analysis RSS newest item is dated 21 April 2026: Anthropic $1.6M vs OpenAI $1.5M in Q1 2026; Meta $7.1M.
- Corrections log: one item, 22 April 2026.
- About page names founder Kian O'Connor / TheDataProject.ai and discloses AI writing tools.
- Ted Cruz profile listed PAC donations of $342,100; quotes on that page were not tied to a filing link in the extract.

### Strengths

- Wide feature set: bills, companies, PAC tracker, revolving door, enforcement, downloads, alert signup form.
- Downloads actually serve CSV files.
- Methodology states the full-filing attribution rule and the overcount risk.

### Weaknesses

- Totals disagree across home, money, profiles, connections, and the company CSV.
- Bill and analysis pages are months behind December 2026 legislative action.
- Many profile claims lack a filing-level source link.
- Connections view is a list, not a map of relationships.

### Published numbers worth cross-checking

| Figure | Where |
| --- | --- |
| $225M total AI lobbying (2024–2026); Q1 2026 $35.2M | [Money](https://www.theailobby.com/money) |
| Meta all-time $53.9M on the money page; $25.0M on connections; $53.3M in the company CSV | [Money](https://www.theailobby.com/money), [Connections](https://www.theailobby.com/connections), [Downloads](https://www.theailobby.com/downloads) |
| Anthropic $4.0M total / $1.6M Q1 2026; Public First $20.0M | [Anthropic](https://www.theailobby.com/companies/anthropic) |
| OpenAI profile $3.5M total / $1.5M Q1 2026 (seen earlier); CSV $4.49M | company profile and downloads |
| PAC tracker $277.7M raised, 8 PACs; Fairshake 2024 $116M / 2026 $78M | PAC tracker |
| Home $217.5M AI lobbying 2013–2026 | [Home](https://www.theailobby.com/) |
| Bills index: 400+ tracked, 32 enacted | [Bills](https://www.theailobby.com/bills) |

---

## 3. Transformer AI Campaign Finance Tracker (elections.transformernews.ai)

### What it covers

Independent expenditures and donations for AI-focused super PACs in the 2026 federal elections. No lobbying totals and no bill tracking.

Home, data as of 26 December 2026 01:04 UTC: “AI-focused super PACs have spent $80.53M on the 2026 elections,” split $37.61M pro-innovation and $42.92M pro-safety.

### Navigation and pages opened

Nav: Home, States, Super PACs, Companies, About. Super PACs listed: Leading the Future, Think Big, American Mission, Innovation Council, Public First, Defending Our Values PAC, Jobs and Democracy PAC, Dream NYC, AnthroPAC, Building the Future, Guardrails Alliance, NVPAC, Tomorrow Together, You Can Push Back. Companies: Andreessen Horowitz, Anthropic, Google, Meta, Microsoft, OpenAI, Perplexity.

Opened: home (including scrolled state map, top races, and money-flow diagrams), about, corrections, activity, Leading the Future PAC page, Google / Anthropic / OpenAI company pages, New York House District 12, New York state page.

### Visualizations

Seen in headless Chrome:

- Choropleth “Spending by State.”
- Top races cards. NY-12: $29.30M; $8.16M from pro-innovation PACs opposing Alex Bores; $21.14M from pro-safety PACs supporting Alex Bores; Lasher won the general.
- Two Sankey-style money-flow diagrams, one for the pro-innovation network and one for the pro-safety network, from donors through PACs to candidates, with Won/Lost labels.

### Data sources and update cadence

About page: all data from the FEC. New filings detected automatically and manually reviewed before publication. Super PACs are a curated set with known ties to the AI industry. Individual employee donations are tracked for candidates receiving significant AI-industry support or opposition.

PAC pages separate independent expenditures, total raised, total spent, and cash on hand, and date the FEC report used for raised/spent/cash.

### Methodology

About page groups PACs as pro-innovation or pro-safety from how the networks describe themselves. Pro-innovation is described as generally against stringent, especially state-level, AI regulation, centered on the Leading the Future network. Pro-safety is described as pushing Congress toward stricter AI regulation, centered on Public First Action.

Correction, 11 November 2026, signed by editor Shakeel Hashim: a deduplication bug undercounted American Mission by about $9.6M and double-counted about $1.4M of Guardrails Alliance spending. Corrected cycle IE totals on that page: all pro-innovation PACs $37,379,824; American Mission corrected to $16,313,398; Think Big corrected to $18,555,820. The note says corrected headline figures were about $42.9M pro-safety vs $37.4M pro-innovation.

### Strengths

- Race, PAC, and company pages link to FEC records.
- Money-flow diagrams show donors, intermediary PACs, and candidates on one screen.
- A public correction explains a large headline error.
- Data-as-of timestamp is shown in the header.

### Weaknesses

- No lobbying, no bills, no member voting records.
- Company pages mix corporate gifts and employee gifts; the page notes employee gifts may not reflect the company.
- No bulk download was found. `/feed.xml` returned 404.
- Share image is site-wide `/api/social-image.png`.
- Raised totals and IE totals answer different questions; Leading the Future shows $0 independent expenditures and $76.02M raised.

### Published numbers worth cross-checking

| Figure | Where |
| --- | --- |
| $80.53M IE; $37.61M pro-innovation; $42.92M pro-safety | [Home](https://elections.transformernews.ai/) |
| Leading the Future C00916114: $0 IE; $76.02M raised; $52.28M spent; $23.75M cash, as of 23 November 2026 | [LTF PAC](https://elections.transformernews.ai/pacs/C00916114) |
| LTF donors: Benjamin Horowitz $25.00M, Marc Andreessen $25.00M, Anna Brockman $12.50M, Greg Brockman $12.50M, Perplexity $100,000 | same |
| Anthropic: $40.00M corporate and $5.40M individual to AI-related political spending organizations; corporate total is two gifts to Public First Action Inc. | [Anthropic](https://elections.transformernews.ai/companies/anthropic) |
| OpenAI: $13.20M in individual donations | [OpenAI](https://elections.transformernews.ai/companies/openai) |
| Google: $717,607 in individual donations | [Google](https://elections.transformernews.ai/companies/google) |
| NY-12 primary: $29.30M; $8.16M opposing Bores; $21.14M supporting Bores | [NY-12](https://elections.transformernews.ai/races/ny-h-12) and home top-races cards |
| 11 November 2026 correction: American Mission $16,313,398; Think Big $18,555,820 | [Corrections](https://elections.transformernews.ai/corrections) |

---

## 4. The World of AI — The Politics of AI (theworldofai.org)

### What it covers

Federal AI lobbying from LDA filings whose activity description is about AI or machine learning; AI bills in Congress; member timelines of bills, votes, and money; lobbyist pages with prior government positions; PAC and LD-203 giving; preemption watch; state AI-law tracking on the wider site. The politics hub says a filing shows that lobbying happened, not the position taken, and that money placed beside a vote is not a claim of cause.

Hub “Last verified” date on the Exa copy: 8 December 2026 05:20 UTC. That hub text still said 14,616 filings posted 1 January 2023 through 4 December 2026, 1,598 clients, 963 firms, and 535 current members with timelines. Later pages showed higher counts.

### Navigation and pages opened

Politics hub sections named on the page: Lobbying on AI, AI Bills in Congress, Lobbying Firms on AI, Lobbyists on AI, Press room, Export Controls, Data Center Politics, Preemption Watch, AI and Political Campaigns, Five Positions on AI.

Read through Exa: hub, lobbying-on-AI index, OPENAI OPCO client page, Anthropic self-filer page, H.R. 5388 bill page, Ted Lieu and other member records (from search highlights), Marissa Serafino lobbyist record, press room, press RSS, data-quality page, Five Positions on AI, AI bills in Congress, Congress AI laws list, enacted state laws list. Direct curl and headless Chrome did not get past Cloudflare.

### Visualizations

No network map or spending chart was confirmed, because the live hub could not be rendered here. The hub text describes a state AI law gap map. Member pages are timelines and tables.

### Data sources and update cadence

Press room, last generated 25 December 2026 07:58 UTC: LDA filings; FEC contributions and independent expenditures; bills, sponsors, and roll calls from LegiScan. Members matched by Vote Smart, OpenSecrets, and FEC identifiers, not by name alone. A committee is counted only after a person confirms it belongs to the company or cause.

`/api/politics-lobbying.json` (Exa): `count` 14649, `built_at` 2026-12-24, `refresh_every_days` 30, `last_checked` 2026-12-25. Each row includes client, registrant, period, bill refs, agencies, amount fields, and an lda.gov source URL.

Lobbying-on-AI page, last verified 22 December 2026: 14,640 filings posted 1 January 2023 through 19 December 2026, 1,608 clients, 966 firms. Press room on 26 December 2026: 14,649 AI lobbying filings, 2,316 records of money from AI committees, 420 AI bills in Congress, 549 members with AI activity.

Bills-in-Congress page, last verified 24 December 2026: 416 AI bills in the 119th Congress. A separate Congress AI-laws page said 620 bills tracked and 5 enacted. Those two Congress counts use different pages and dates.

Data-quality page, 25 December 2026: sitewide refresh table, overdue counts, and a corrections log. A 22 November 2026 politics correction said AIPAC and J Street money had been counted as AI lobbying money because “AI” appeared in long bill lists; those committees were removed.

### Methodology

Activity-level filter: an activity counts when its own description is about AI. Amended filings are kept beside originals. Amounts on client pages are the full report amount, not AI-only. The OPENAI OPCO page says organization type is inferred because the name contains “llc”.

Client-name splits matter. OPENAI OPCO, LLC is its own client page: 43 AI filings, 2026 in-house expenses $3,750,000 plus $420,000 outside-firm income. A separate OPENAI client page was seen earlier with 9 AI filings. AI Policy Tracker merges OPEN AI, OPENAI, OPENAI OPCO, LLC, Open AI, and OpenAI into one profile.

### Strengths

- Filing-level AI filter, with lda.gov links and a public JSON dataset.
- Member timelines put votes, sponsorship, and contributions in date order, with a stated non-causal rule.
- Lobbyist pages quote covered prior government positions from LD-1/LD-2 and add House/Senate payroll records where matched.
- Press room offers JSON, CSV, and a 72-hour RSS feed. The feed listed bill updates and lobbying filings dated 23–25 December 2026.
- Corrections and overdue checks are published.

### Weaknesses

- Hub, lobbying index, JSON, and press room counts differ by date (14,616 / 14,640 / 14,647 / 14,649 filings; 416 vs 420 vs 620 Congress bills; 535 vs 549 members).
- No single AI-only lobbying dollar total.
- Bill pages can lag: H.R. 5388 said “What the bill does: Not yet read,” last verified 18 November 2026.
- Cloudflare blocked ordinary automated access from this environment.
- Five Positions on AI is an editorial framework, last verified 18 October 2026, separate from the filing record.
- Politics hub still carried a December 8 verification date while child pages had later dates.

### Published numbers worth cross-checking

| Figure | Where |
| --- | --- |
| 14,649 AI lobbying filings in the JSON built 24 December 2026 | [politics-lobbying.json](https://theworldofai.org/api/politics-lobbying.json) |
| 14,640 filings, 1,608 clients, 966 firms, through 19 December 2026 | [Lobbying on AI](https://theworldofai.org/ai-ecosystem/enterprise-applications-governance-and-tools/lobbying-on-ai/) |
| Press room: 14,649 filings; 2,316 AI-committee money records; 420 AI bills; 549 members | [Press room](https://theworldofai.org/press/) |
| 416 AI bills in the 119th Congress | [AI Bills in Congress](https://theworldofai.org/ai-ecosystem/enterprise-applications-governance-and-tools/ai-bills-in-congress/) |
| Congress tracker page: 620 bills, 5 enacted | [United States Congress AI Laws](https://theworldofai.org/ai-laws/united-states-congress/) |
| OPENAI OPCO: 43 AI filings; 2026 in-house expenses $3,750,000 | [OPENAI OPCO](https://theworldofai.org/ai-ecosystem/enterprise-applications-governance-and-tools/the-politics-of-ai/lobbying-filings/openai-opco-llc/) |
| Anthropic self-filer: expenses 2024 $720,000; 2025 $3,130,000; 2026 $5,640,000 through Q3; AnthroPAC giving listed separately | [Anthropic](https://theworldofai.org/ai-ecosystem/enterprise-applications-governance-and-tools/the-politics-of-ai/lobbying-firms/anthropic/) |
| 535 current members on the hub; press room later said 549 | hub and press room |

Anthropic’s World of AI yearly expenses ($3.13M in 2025 and $5.64M in 2026 through Q3) sum to $8.77M, the same all-period Anthropic amount in this project’s snapshot. Follow The Money’s Anthropic API summary, $2.7M for 2025–2026, does not match that sum.

---

## 5. AI Money Watch (aimoneywatch.org)

### What it covers

Independent expenditures by the Leading the Future network in selected 2026 federal races. A project of Demand Progress. No lobbying and no bill tracking.

Home: “Leading the Future is a $75.5M Big Tech super PAC.” Spent to elect +$26.9M, 50 candidates backed. Spent to defeat −$8.17M, 1 candidate targeted. 8 endorsed only. Data source line: FEC independent expenditure filings, updated daily.

### Navigation and pages opened

Nav: Candidates, Races, Funders, About LTF, Methodology, About. Opened home, funders, LTF, methodology, about, candidates, races, NY-12, Alex Bores.

Funders page: 3 committees. American Mission $16.3M, all spent to elect, 34 candidates, 33 races. Leading the Future $0, no independent expenditures in focus races. Think Big $18.8M: +$10.6M to elect, and the defeat total on the home page is −$8.17M.

Alex Bores page, rendered in headless Chrome: “LEADING THE FUTURE SPENT TO DEFEAT −$8,166,098 IN OPPOSITION ADS.” The spender row names Think Big, FEC C00923417, −$8,166,098. Filing table rows link to FEC filings. Buttons: Download share image, Share on X, Share on Instagram, Copy link. The share-image download URL returned a PNG. The HTML `og:image` for that page was `http://localhost:3000/api/og/people/alex-bores-ny-12`.

### Visualizations

Candidate pages are large-type spend totals plus filing tables. No map or network diagram was seen. Home is a ranking of candidates by LTF-network support.

### Data sources and update cadence

Methodology: only independent expenditures; Form 24 and F3X; daily FEC pull; direction taken from the committee’s support/oppose marking; focus races; no estimates of reach. Amounts are vendor payments reported to the FEC.

### Strengths

- Narrow scope and filing-level tables.
- Per-candidate share image download works even though the Open Graph URL in the HTML pointed at localhost.
- Methodology is short and specific about what is counted.

### Weaknesses

- Tracks one network’s IEs in focus races, not all AI-related super PAC spending.
- $75.5M is a raised figure for Leading the Future; Transformer shows $76.02M raised as of 23 November 2026. Neither figure is IE spending.
- LTF page mixes FEC totals with advocacy claims about donors and other committees.
- Sitemap host pointed at `ai-influence-tracker.fly.dev`.
- No lobbying, no bills, no bulk download found. `/feed.xml` returned 404.
- Several pages ship a loading shell before client render.

### Published numbers worth cross-checking

| Figure | Where |
| --- | --- |
| LTF raised $75.5M | [Home](https://www.aimoneywatch.org/), [About LTF](https://www.aimoneywatch.org/ltf) |
| +$26.9M spent to elect, 50 candidates; −$8.17M spent to defeat, 1 candidate | [Home](https://www.aimoneywatch.org/) |
| American Mission $16.3M; Think Big $18.8M; LTF $0 IE | [Funders](https://www.aimoneywatch.org/funders) |
| Think Big oppose Alex Bores −$8,166,098 | [Alex Bores](https://www.aimoneywatch.org/people/alex-bores-ny-12) |

American Mission’s $16.3M matches Transformer’s corrected American Mission IE total of $16,313,398. Think Big’s $18.8M is close to Transformer’s corrected $18,555,820. Bores opposition of $8,166,098 matches Transformer’s $8.16M pro-innovation opposition in NY-12.

---

## 6. Follow The Money (followthemoney.ai)

### What it covers

Federal campaign finance, lobbying, revolving door, contracts, drug spending, and congressional stock trades. AI is one topic and one industry slice, not the site’s scope.

Home, updated 17 December 2026: $6.10B into the 2026 elections; $3.40T traced across five sets of public records; lobbying $2.86B by the biggest clients, 2021–26; campaign money $27.47B, 2020–26; filings through 14 October 2026.

### Navigation and pages opened

Nav: Daily, People, Companies, Groups, Bills, Races, Tools. Opened home, lobbying, revolving door, Microsoft, Ted Cruz, bills index, H.R. 2385, Think Big, American Mission, industries, about, corrections, press, daily essay on AI super PACs, API topic and company endpoints. Method page required sign-in.

### Visualizations

Home shows large totals and a donor-to-PAC-to-race path for one example. Microsoft profile uses finding cards and bar-style comparisons. Headless Chrome counted 3 SVGs on the home page and 7 on the Microsoft page. Cookie banner was visible. No AI-specific network map was confirmed.

### Data sources and update cadence

About page: FEC filings for the 2025–2026 cycle, matched to who won, plus other public records. Data built 29 November 2026. Most common coverage date among larger campaigns: 14 October 2026. The about page says outside spending and donors’ shares of it are close estimates, not a transaction-by-transaction trail. Post-election reports due in December will change 2026 totals.

Lobbying page: 68 clients, $2.86B, 2021–2026. Earlier extract of that page: Tech and AI, 5 clients, $409M; Meta $128M; Amazon $106M, all issues, 2021–2026.

### Methodology notes

Bill pages show a side only when a group stated it in public. Lobbying on a bill is treated as work on the bill, not a side. H.R. 2385 page: passed the House 14 December 2026; forecast 14% chance of a Senate vote by 3 January 2027; named in 18 lobbying reports filed 25 September to 25 December; “Lobbied on by 14 companies, 8 trade and professional groups, 9 nonprofits…” The same page’s lobbying section and the API listed 32 clients. AI Policy Tracker listed 33 organizations on the same bill.

Microsoft page: $55 million lobbying 2021–2026; $535,000 to candidates through its PAC in 2026; $2.99B federal contracts FY2021–26. The card says putting lobbying and PAC money side by side does not say one caused the other.

Revolving door: 2,397 of 8,777 lobbyists; 49 former members of Congress; 2,092 former congressional staff; 256 former executive branch.

### Strengths

- Company, member, group, race, and bill pages in one system, with “See the record” links.
- Revolving-door counts are large and sourced to LDA covered positions plus payroll records.
- Daily essays, including a 6 November 2026 piece on AI super PACs.
- Public API and an MCP endpoint are documented. Watch/email alerts exist after sign-in.
- Corrections page and a stated rule against claiming a quid pro quo.

### Weaknesses

- Not an AI lobbying census. OpenAI and Anthropic company URLs 404’d; Anthropic is reachable through the API.
- Leading the Future group URL 404’d; Think Big and American Mission pages exist.
- Full method and full lists require sign-in.
- `/lobbying/bills` was offline.
- Home lobbying total is all-issue spend by 68 large clients, 2021–2026.
- Corrections page: “No corrections yet” was the earlier reading; last updated 21 November 2026. The opened corrections page in this pass showed the reporting instructions and the last-updated date.
- Outside-spending donor shares are described as estimates.

### Published numbers worth cross-checking

| Figure | Where |
| --- | --- |
| $6.10B into the 2026 elections; $2.86B lobbying by 68 clients, 2021–26 | [Home](https://followthemoney.ai/) |
| Think Big: $19M IE in 2026; NY-12 $8.2M; Leading the Future gave Think Big $25M | [Think Big](https://followthemoney.ai/groups/think-big) |
| American Mission: $16M IE in 2026 | [American Mission](https://followthemoney.ai/groups/american-mission) |
| Daily essay, 6 November 2026: four AI-network super PACs $59M IE through 26 October 2026; Think Big $8.2M opposing Bores; Jobs and Democracy PAC $13M supporting Bores | [Daily essay](https://followthemoney.ai/daily/2026-11-06-ai-super-pacs) |
| H.R. 2385: 14% Senate-vote forecast; 32 lobbying clients in the API vs 14+ groups in the page summary | [H.R. 2385](https://followthemoney.ai/bills/119-hr2385) |
| Microsoft $55M lobbying 2021–2026 | [Microsoft](https://followthemoney.ai/companies/microsoft) |
| Anthropic API: $2.7M lobbying 2025–2026 ($2.18M in 2026, $560k in 2025), matched by SEC filer name | [API](https://followthemoney.ai/api/v1/companies/anthropic) |
| Revolving door: 2,397 of 8,777 lobbyists | [Revolving door](https://followthemoney.ai/lobbying/revolving-door) |
| Meta $128M and Amazon $106M lobbying, 2021–2026, all issues | [Lobbying](https://followthemoney.ai/lobbying) |

Think Big’s $19M and $8.2M are rounded. AI Money Watch shows Think Big $18.8M total and $8,166,098 against Bores. Transformer’s corrected Think Big IE is $18,555,820 and NY-12 opposition is $8.16M.

---

## Feature matrix

Cells are yes, partial, no, or could not verify. “Partial” means the feature exists in a limited, stale, gated, or differently defined form.

| Feature | AI Policy Tracker | The AI Lobby | Transformer | World of AI | AI Money Watch | Follow The Money |
| --- | --- | --- | --- | --- | --- | --- |
| Lobbying totals | partial | yes | no | partial | no | yes |
| AI-specific lobbying | yes | yes | no | yes | no | partial |
| Company profiles | yes | yes | yes | yes | no | yes |
| Politician profiles | no | partial | partial | yes | yes | yes |
| Bill tracking | yes | yes | no | yes | no | yes |
| Policy objectives | partial | partial | partial | partial | no | partial |
| Outcomes | yes | partial | yes | partial | partial | yes |
| Text comparison | no | no | no | could not verify | no | no |
| Position comparison | yes | partial | partial | partial | no | partial |
| Network map | yes | partial | yes | no | no | partial |
| Regulatory capture analysis | no | partial | no | partial | no | partial |
| Position timelines | no | no | no | yes | no | partial |
| Provision migration | could not verify | no | no | could not verify | no | no |
| Alerts | no | partial | partial | partial | no | partial |
| Revolving door | no | yes | no | yes | no | yes |
| Live feed | yes | partial | yes | yes | partial | yes |
| Share cards | partial | partial | partial | could not verify | yes | partial |
| Methodology | yes | yes | yes | partial | yes | partial |
| Data download | yes | yes | no | yes | no | partial |
| Sources per claim | yes | partial | yes | yes | yes | yes |

Notes on the less obvious cells:

- **Lobbying totals.** AI Policy Tracker and World of AI publish filing activity and full-report dollars, and both say the dollars are not AI-only. The AI Lobby publishes AI lobbying totals that disagree across its own pages. Follow The Money publishes all-issue totals for 68 large clients.
- **AI-specific lobbying.** AI Policy Tracker ties federal reports and state positions to AI bills. World of AI keeps filings whose activity text is about AI. Follow The Money has an “artificial intelligence” topic and a Tech and AI industry slice, not an AI-only spend series.
- **Politician profiles.** The AI Lobby has a short, stale Congress list. Transformer has candidate and race pages. AI Money Watch has candidate pages for the races it watches.
- **Outcomes.** AI Policy Tracker and World of AI track bill status. Transformer and Follow The Money track race results. The AI Lobby bill statuses were stale on the pages opened. AI Money Watch shows spend and, on some race pages, results.
- **Text comparison.** No site showed two bill texts or two versions side by side. World of AI enacted-law pages say they print full text; those pages were not opened in a browser here.
- **Position comparison.** AI Policy Tracker compares registered sides on state bills. Transformer compares two PAC blocs. World of AI places a member’s stated position beside votes and says filings do not record a lobbying position. Follow The Money shows a side only when the group stated it publicly.
- **Network map.** AI Policy Tracker draws same-side / other-side maps. Transformer draws money-flow diagrams. The AI Lobby connections page is a list. Follow The Money shows donor paths and a connections API; an AI network map was not confirmed.
- **Regulatory capture.** No site published a formal capture finding. The AI Lobby has correlation and revolving-door claims. World of AI and Follow The Money place money beside votes or committee seats and say the placement is not a causal finding.
- **Provision migration.** No site showed a provision moving from one bill’s text into another. AI Policy Tracker’s “same fight on other bills” line was recorded earlier and was not re-read on the SB 1074 extract in the last pass, so that cell stays could not verify.
- **Alerts.** The AI Lobby has a signup form; delivery was not tested. Transformer has a newsletter subscribe control. World of AI has RSS. Follow The Money watch emails require sign-in.
- **Share cards.** AI Money Watch offers a per-candidate image download. Other sites showed a site-wide Open Graph image or share links. World of AI tags were not checked because the HTML was blocked.
- **Data download.** AI Policy Tracker publishes GitHub data. The AI Lobby CSV downloads worked. World of AI JSON was readable through Exa; CSV was 403 to curl. Follow The Money API is public; some lists and method notes require sign-in.

---

## Gaps a federal AI lobbying tracker can fill

These gaps are relative to the six sites as opened:

1. **One current federal AI lobbying census with stable client merges.** AI Policy Tracker is current but reports all-issue dollars. World of AI filters to AI activity text but splits client names such as OPENAI and OPENAI OPCO, and its headline filing counts differ by page date. The AI Lobby’s AI dollar totals conflict with each other and stop at Q1 2026. Follow The Money is not limited to AI and 404’d on OpenAI and Anthropic company pages.
2. **AI lobbying joined to bill outcomes without treating a filing as a position.** AI Policy Tracker does this for bills that filings name, and for state sides in 11 states. World of AI lists filings that name a bill and refuses to infer a side. Follow The Money does the same for sides. A tracker can keep that rule and still show who named the bill, in which quarter, with the lda.gov link.
3. **Member pages that put AI lobbying clients, LDA covered positions, and votes on one timeline.** World of AI is the only AI-focused site that did this for hundreds of members. Follow The Money has member pages, but they are not an AI lobbying record. AI Policy Tracker has no member pages.
4. **Campaign money kept separate from lobbying dollars.** Transformer and AI Money Watch cover AI super PAC spending and do not cover lobbying. The AI Lobby adds PAC money into an “influence” score and cites Anthropic PAC money at $20M, while Transformer shows $40.00M corporate gifts from Anthropic to Public First Action. Mixing those series without labels produces totals that cannot be checked against either LDA or FEC.
5. **Figures that can be recomputed.** Useful published checks: AI Policy Tracker company totals against LDA quarterly reports; World of AI filing counts against an activity-level LDA pull; Transformer and AI Money Watch IE totals against FEC Form 24; Leading the Future receipts against the committee’s FEC reports. The AI Lobby’s internal disagreements are a reason to treat its dollar claims as unverified until recomputed.

## Cross-check list

Lobbying, same companies, different definitions:

- OpenAI federal lobbying: AI Policy Tracker $6.7M (2025–26, all issues, AI quarters); this project snapshot $6.74M all-period; The AI Lobby profile $3.5M and CSV $4.49M; World of AI OPENAI OPCO 2026 in-house expenses $3.75M on that client name alone.
- Anthropic: AI Policy Tracker $8.8M; snapshot $8.77M; World of AI yearly expenses $0.72M + $3.13M + $5.64M; The AI Lobby $4.0M; Follow The Money API $2.7M for 2025–2026.
- Meta: AI Policy Tracker $45M; snapshot $45.24M; The AI Lobby $53.9M / $25.0M / $53.3M depending on page; Follow The Money $128M for 2021–2026 all issues.
- Congress AI bills: AI Policy Tracker 526 bills, 5 laws; World of AI 416 on the politics bills page and 620 on the Congress laws page, 5 enacted.

Super PAC money, same races, different cutoffs:

- Leading the Future raised: AI Money Watch $75.5M; Transformer $76.02M as of 23 November 2026.
- Think Big against Alex Bores: AI Money Watch −$8,166,098; Transformer $8.16M; Follow The Money $8.2M.
- American Mission IE: AI Money Watch $16.3M; Transformer corrected $16,313,398; Follow The Money $16M.
- AI-focused super PAC IE headline: Transformer $80.53M as of 26 December 2026. Follow The Money’s 6 November essay used $59M for four PACs through 26 October 2026. Those are different sets and dates.
- Anthropic to Public First: Transformer $40.00M corporate; The AI Lobby $20.0M.
