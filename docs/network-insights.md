# Reviewing homepage Network stories

Run `npm run network:insights` to regenerate the local shortlist at `.cache/network-insights.md` from the current data. It also runs after `npm run snapshot` and `npm run network:evidence`. Use the [full refresh order](../README.md#refresh-the-data) for publication review. The first pass after a snapshot can lack updated bill references or lobbyist records. The file is ignored by Git and never feeds the public homepage automatically.

## What qualifies

The shortlist covers the latest four reported quarters. It uses the Network’s company profiles, outside firms and AI-related reports listing the House or Senate. A match requires a firm to report for both clients in the same quarter. A repeated match still counts as one shared firm.

Each heading gives the total number of leads. The report shows up to four per heading, with links to the Network and a sample of federal filings.

- **Unusual overlap** ranks pairs sharing at least two firms by the fraction of their combined distinct firms that they share. The benchmark includes pairs with at least one match and at least two firms each.
- **First observed together** checks each pair and firm against every earlier tracked quarter. A gap in reporting does not restart the clock. The first observed match cannot establish when either client hired the firm.
- **Persistent overlap** requires at least two of the same firms to report for both clients in every quarter.
- **Shared legislation** ranks pairs at a given firm by distinct verified bill numbers on matching quarterly filings. References can appear anywhere in the filing. House and Senate companions count separately.
- **Concentrated representation** counts clients for whom a firm listed just one lobbyist across the report’s AI entries naming Congress. Ties favor more reports. The Network flags matches based on names alone. Read the entire filing before describing someone as the only lobbyist on a report.
- **Separate networks** checks selected industry peers for any common registrant, even across different quarters. The editorial watchlist in [the script](../scripts/network-insights.ts) also prioritizes new overlaps. Expand it as coverage grows.

## Before featuring a lead

1. Open the comparison or firm and review every supporting filing. Check client aliases, quarters, lobbyist IDs, bill numbers and any discrepancies in activity coverage.
2. Check how often the same roster or issue appears for the firm’s other clients. Shared representation alone cannot establish agreement or coordination. Label any reported income as firm income across all issues.
3. Add the reviewed finding to [the homepage stories](../lib/network-stories.ts) with a specific reporting window, evidence checks and source links. Confirm that changed evidence or a different window cannot display the old claim.
4. Run `npm test` and review the headline, diagram and destination links together on desktop and mobile before publishing.

## Archive and links

The homepage carousel follows the order of the reviewed stories. Each insight has a stable slug under `/research/insights/` for search, watchlist saves and link previews. Keep slugs unique across editions. Include the ending quarter of each reviewed edition in [the archive](../lib/insight-archive.ts) so earlier stories keep their original dates when the homepage advances. Keep the earlier review checks and reporting data available when adding a new edition.

The archive counts distinct linked disclosures, including reports used to check comparisons. An insight can focus on a subset of those reports. For example, the Crossroads story covers eight SANDBOX Act filings and links another eight reports to document the comparison with Cohere and Shield AI.
