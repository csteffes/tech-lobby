# Nonprofit funding

The [directory](../app/nonprofits/page.tsx) and [profiles](../app/nonprofits/%5Bslug%5D/page.tsx) use three local snapshots. Research, search, and related company, member, firm and committee pages link back to the same records. The pilot covers Americans for Responsible Innovation, Code.org, Future of Life Institute, Public First Action and Public Knowledge.

A gift, a lobbying engagement, a campaign receipt and an independent expenditure each need their own evidence. Show documented relationships together without inferring that a particular donation financed a later payment. Retain restrictions on how gifts may be used. A missing match means the reviewed records did not establish one.

## Funding disclosures

1. Verify the legal recipient and aliases in `lib/nonprofits.ts`. Keep affiliated entities separate. Public First Action and Public First have distinct FEC IDs.
2. Add primary disclosures to `data/nonprofit-gifts.json` with a stable source ID, URL, publisher, title and publication date when available. Add each disclosure once under `gifts`. Put the original disclosure first and any evidence for roles, restrictions or corroboration after it. Cite the original, even when a second source describes it.
3. Follow `NonprofitGift` in `lib/nonprofit-gifts.ts`. Record dates to the published precision. Use a period label for combined years and null for unknown dates. Keep exact amounts, ranges, minimums and undisclosed amounts separate. Check for overlapping annual lists, cumulative figures, pledges and later payments before adding new records. Update the review date after checking sources.
4. Name documented founders and executives. Report employee gifts only in recipient-specific aggregates, separate from any employer match. Program-wide figures belong in the coverage note. Reserve direct company attribution for company gifts. An employer or related company link alone cannot supply the donor's logo.
5. The directory selects unique funder names for the selected period. Where no gifts match, it labels earlier or undated support explicitly. `components/selected-funders.tsx` uses local company assets and a separate list of marks for other organizations. The full profile keeps the original names, dates and sources.

The organization icons in `public/funder-logos` come from [Omidyar Network](https://omidyar.com/wp-content/uploads/2025/04/cropped-OmidyarNetwork_Logo_Logo_Regular_Black-e1745862480267-250x250.png), the [Gates Foundation](https://www.gatesfoundation.org/wp-content/uploads/2026/10/cropped-GF-Monogram-Weathered-Slate-on-Saffron_Site-Icon-Crop.png?w=192) and the [Coefficient Giving favicon cached by DuckDuckGo](https://icons.duckduckgo.com/ip3/coefficientgiving.org.ico). The site serves them locally.

## Lobbying refresh

Run `python3 scripts/build_nonprofit_lobbying.py` after each quarterly filing window and review the diff in `data/nonprofit-lobbying.json`. The script searches the [federal disclosure API](https://lda.gov/api/v1/filings/) for each name and alias, checks the printed LD-2s and retains the existing export on search or validation gaps. Review new registrant and client ID pairs before adding them to `CLIENTS`. Check any member matches on line 16 against Bioguide IDs before updating `CONTACTS`. A chamber, bill sponsor or former job alone cannot establish a contact.

Within each quarter and client/registrant pair, keep the latest report and preserve superseded IDs. Preserve no-activity filings, terminations, thresholds and partial-quarter labels. Show AI issues first and other issues on expansion. A multi-issue amount belongs to the whole report. Keep client expenses separate from firm income. Check supplemental filings against the broader directory snapshot by UUID on refresh.

## Election refresh

The campaign view uses the 2025–26 cycle even when the lobbying view is filtered to one year. Start with a new cache so a prior response cannot mask amendments.

```sh
mkdir -p .cache
review=$(mktemp -d .cache/nonprofit-election.XXXXXX)
python3 scripts/build_nonprofit_election.py --cache "$review" --output "$review/snapshot.json"
diff -u data/nonprofit-election.json "$review/snapshot.json"
```

Review holds, new transactions, filing versions and committee identities before replacing the checked-in snapshot. Keep raw files in the ignored cache.

- Match [FEC bulk data](https://www.fec.gov/data/browse-data/?tab=bulk-data) to candidate and committee IDs. Use the committee and transaction ID to identify a payment. Preserve signed adjustments. Withhold conflicting candidate IDs and exclude memo entries.
- Use the latest organization [LD-203](https://lda.gov/api/v1/contributions/) for each half-year. Match the PAC, recipient, date and amount. A unique match adds corroboration to the FEC payment. A firm PAC's activity stays on the firm profile.
- Validate the filer, donor identity, recipient and transaction ID on Schedule A. Reconcile receipts with the existing campaign snapshot in `lib/nonprofit-election-receipts.ts`. Separate super PAC transfers and preserve in-kind entries. Keep independent spending and electioneering communications separate from receipts. A candidate named in an ad does not establish a stance.

## Review before release

Run `npm test`, `npm run typecheck`, `npm run lint` and `npm run build`. Check the three date views, donor identities, disclosure links, nested details, correction links and return navigation on mobile and desktop. For a correction, request the record, period and public source through the profile's GitHub link. Update the source snapshot, any corresponding network evidence and regression tests together. Rebuild edited network evidence with `python3 scripts/build_evidence.py`.
