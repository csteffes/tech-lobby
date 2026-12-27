# Homepage filters

The homepage opens on the latest available quarter for tech companies and venture firms. An organization qualifies when at least one filing mentioning AI reports House or Senate contact that quarter. **All organizations** also covers other businesses, associations, nonprofits and other filers. Dollar amounts cover all reported issues.

Both the arrows and the chart change `period` in the URL. The two views share the same period, and `scope=all` selects the broader view. Older `scope=tech-all` links open the same quarter in the Companies directory with the Congress filter. The directory still offers trade groups separately.

## Checking the data

The ranking uses the same client rows as the directory. The chart uses quarterly totals in `data/snapshot.json`. Changes to client identity or scope must reach the profiles, filings and totals together. Run `npm test` to reconcile the rows and totals across quarters.

For the December 25, 2026 snapshot, the review used the existing 7,862 filing records. The original client names and report IDs are preserved. When a client reports expenses, those take precedence over fees paid to outside firms. Otherwise the total uses separate outside reports.

- **Lightspeed** has one [SEC adviser record](https://adviserinfo.sec.gov/Firm/160187) under the names used by [Invariant](https://lda.gov/filings/public/filing/2280fc65-a4cc-4736-9acb-dc61c127742a/print/) and [Michael Best](https://lda.gov/filings/public/filing/d4f11017-cd86-4a92-ad90-ba6d09890a4d/print/). Both outside firms’ distinct Q3 2026 fees count.
- **General Catalyst** and General Catalyst Group Management share one [Form ADV](https://reports.adviserinfo.sec.gov/reports/ADV/162548/PDF/162548.pdf#page=1). The [Q1 2026 expense report](https://lda.gov/filings/public/filing/7e0e5cda-c6d6-4e1e-92d8-1f51446ee8ef/print/) covers the client’s total. The outside reports remain searchable.
- **Communications Workers of America** also files under its [CWA abbreviation](https://cwa-union.org/about/cwa-overview). Its reports belong together under All organizations.

## Classification

The venture list in `data/entities.json` includes early-stage investors and firms that fund and build startups, including [Eclipse](https://ventureequity.eclipse.vc/), [Evolution Equity Partners](https://evolutionequity.com/), [Playground Global](https://playground.global/), [Red Cell Partners](https://www.redcellpartners.com/perspectives/why-red-cell-why-now/) and [Flagship Pioneering](https://www.flagshippioneering.com/news/press-release/flagship-ventures-evolves-name-flagship-pioneering). The optional `profileSlug` keeps established profile links stable when a registry ID differs from the public URL.

Technology keywords in client descriptions can also refer to nonprofit research, education or advocacy. The manual rules in `scripts/build_snapshot.py` keep [METR](https://metr.org/about), [Palisade Research](https://palisaderesearch.org/donate/), [Responsible Innovation Labs](https://projects.propublica.org/nonprofits/organizations/853338067), [Internet2](https://internet2.edu/about/), [AI Salon](https://thesalon.ai/advocacy/) and [The FinTech Accord](https://www.thefintechaccord.com/) in the broader view only.

## December 26 review

The revised snapshot contains 7,855 reports. For Q3 2026 we checked the issue descriptions against the LDA records. A term in a client description alone does not qualify. The seven exclusions below remain available at the source.

| Client | Federal report |
| --- | --- |
| Anomali | [Issue text](https://lda.gov/filings/public/filing/c003a510-f6d8-40f0-995e-0f394ca3c26f/print/) |
| Recorded Future | [Issue text](https://lda.gov/filings/public/filing/eb1e3cbd-5a90-4793-b7d3-74bc6dadc6f6/print/) |
| Autonomous Cyber | [Issue text](https://lda.gov/filings/public/filing/bab1dcfa-cb8f-46f4-8b9c-4d9d132b9237/print/) |
| Syenta | [Issue text](https://lda.gov/filings/public/filing/d7b51de7-80f7-4dec-b914-3db69a2b5cf4/print/) |
| Deep Labs | [Issue text](https://lda.gov/filings/public/filing/d042041d-66b3-47aa-9570-9a8d199f1dc3/print/) |
| 202 Group / BlueVoyant | [Issue text](https://lda.gov/filings/public/filing/5ff99a45-efc8-4ede-bfd8-e60557011455/print/) |
| Keeper Security | [Issue text](https://lda.gov/filings/public/filing/c4e5ebd2-068e-45d2-9998-3891325cafad/print/) |

Every retained Q3 report includes the matching phrase. Earlier quarters retain the original selection and identify excerpts that omit the match. A refresh from full records applies the issue-only rule to each quarter. Keep the bill-reference index in sync with the snapshot by running the snapshot builder before the filing reference builder.

| Q3 2026 scope | Organizations | Positive totals | All-issue lobbying |
| --- | ---: | ---: | ---: |
| Tech, Congress | 221 | 212 | $85,830,156 |
| Tech, all contacts | 252 | 233 | $87,095,156 |

The contact filter selects organizations. An eligible organization keeps its quarterly spending total across contacts, even if only one of its reports lists Congress. Removing a filing can change which organizations qualify and which amount takes precedence. Recalculate the quarter from the reports rather than subtracting excluded fees from the previous total.

DuckDuckGo’s [in-house report](https://lda.gov/filings/public/filing/5666e99b-5d8c-4756-bf50-b0550e88cc15/print/) and [Joseph Group report](https://lda.gov/filings/public/filing/d1178716-d64e-4ee1-bee9-7e2fc766463b/print/) now count under one Tech profile. The $32,446 in-house total takes precedence. Both [TwinLogic](https://lda.gov/filings/public/filing/9cf343dc-7d63-46a3-978f-dcb854e1b198/print/) and [The Joseph Group](https://lda.gov/filings/public/filing/5603543e-1d77-4a51-ad6a-ff0f20e1b48c/print/) identify X as the former Twitter business. Their Q3 fees total $70,000.

SIIA, BSA and ASCAP now have one profile each. Redirects preserve older URLs. Individual reports retain their own identifiers, client names and registrants. The filing’s self-selection flag takes precedence over spelling when identifying in-house reports.

## Separate campaign records

The [FEC summary file](https://www.fec.gov/campaign-finance-data/pac-and-party-summary-file-description/) supplies disbursements in column 13 and closing cash in column 20, counting from one. Missing balances stay blank. The November 23 cutoff gives $29,253,314.20 in closing cash across the six tracked super PACs.

Leading the Future (C00916114) appears in [six Think Big receipts](https://www.fec.gov/data/receipts/?committee_id=C00923417&two_year_transaction_period=2026&contributor_id=C00916114) and [five American Mission receipts](https://www.fec.gov/data/receipts/?committee_id=C00916692&two_year_transaction_period=2026&contributor_id=C00916114). Those $47 million are transfers. Including previously identified transfers from Public First, $51,349,000 is internal and $104,515,602.67 is itemized outside funding. Independent spending, committee receipts and nonprofit grants are separate figures.

For a refresh, run the TypeScript suite and the Python importer tests. Review new amounts against the relevant reports before updating values pinned to this release.
