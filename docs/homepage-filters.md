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
