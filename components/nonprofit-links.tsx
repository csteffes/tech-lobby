import Link from "next/link";
import { giftsForCompany } from "@/lib/nonprofit-gifts";
import { nonprofitLobbyingFor, nonprofitLobbyingForFirm, nonprofitLobbyingForMember } from "@/lib/nonprofit-lobbying";
import { nonprofitBySlug, nonprofitHref } from "@/lib/nonprofits";
import { directoryPeriods, type DirectoryFilters } from "@/lib/directory";
import { filingValue, giftDate, giftStatus, giftValue, quarterName } from "@/lib/nonprofit-records";

type RecordLink = { href: string; label: string };

export function RecordLinks({ links, heading }: { links: RecordLink[]; heading: string }) {
  if (!links.length) return null;
  return (
    <section className="space-y-2 border-t pt-4">
      <h2 className="home-heading">{heading}</h2>
      <ul className="space-y-1.5">
        {links.map(({ href, label }) => (
          <li key={href + label}>
            <Link className="text-sm font-medium text-primary underline-offset-2 hover:underline" href={href}>{label} →</Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function MemberLobbyingLinks({ id }: { id: string }) {
  const filings = nonprofitLobbyingForMember(id);
  const links = filings.map((row) => ({
    label: nonprofitBySlug(row.slug)?.name + " · " + quarterName(row.periodId) + " lobbying report",
    href: nonprofitHref(row.slug) + "#filing-" + row.uuid,
  }));
  return <RecordLinks heading="Named in nonprofit lobbying reports" links={links} />;
}

export function CompanyGifts({ slug }: { slug: string }) {
  const gifts = giftsForCompany(slug);
  if (!gifts.length) return null;
  return (
    <section className="space-y-2">
      <h2 className="home-heading"><Link className="hover:underline" href="/nonprofits">Nonprofit funding</Link></h2>
      <p className="text-sm text-muted-foreground">All reviewed years. Each entry identifies the donor named in the source.</p>
      <ul className="divide-y border-y text-sm">
        {gifts.map((gift) => (
          <li key={gift.id}>
            <Link href={nonprofitHref(gift.nonprofit) + "#gift-" + gift.id}
              className="group flex flex-wrap items-center justify-between gap-2 py-3">
              <div>
                <p className="font-semibold text-primary group-hover:underline">{nonprofitBySlug(gift.nonprofit)?.name} →</p>
                <p className="mt-1 text-muted-foreground">{gift.donor} · {gift.periodLabel ?? giftDate(gift.date)} · {giftStatus[gift.status]}</p>
                {gift.connection === "indirect" && gift.role && <p className="text-muted-foreground">{gift.role}</p>}
              </div>
              <span className="font-medium">{giftValue(gift)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

// The directory uses a fixed AI snapshot. Point out records found later
// without folding new amounts into just one side of the site’s totals.
export function Supplement({ slug, filters, firm = false }: {
  slug: string; filters: Pick<DirectoryFilters, "period" | "window" | "scope">; firm?: boolean;
}) {
  if (firm && filters.scope !== "all") return null;
  const reports = firm ? nonprofitLobbyingForFirm(slug) : nonprofitLobbyingFor(slug);
  const periods = directoryPeriods(filters.period, filters.window);
  const relevant = reports.filter((r) => r.ai && r.firmSlug && periods.some((p) => p.id === r.periodId));
  const extra = relevant.filter((r) => !r.firmPeriod);
  const thresholds = relevant.filter((r) => r.amount == null && r.amountNote);
  if (!extra.length && !thresholds.length) return null;
  return (
    <aside className="max-w-3xl space-y-2 border-l-2 border-primary bg-primary/5 px-4 py-3 text-sm leading-6">
      <strong>Additional nonprofit disclosures</strong>
      {extra.length > 0 && (
        <p>The directory totals on this page exclude the following quarterly reports found in a separate review.</p>
      )}
      {thresholds.length > 0 && <p>These filings give a reporting threshold without an exact fee.</p>}
      <ul>
        {[...extra, ...thresholds].map((r) => (
          <li key={r.uuid}>
            <Link href={nonprofitHref(r.slug) + "#filing-" + r.uuid} className="text-primary hover:underline">
              {quarterName(r.periodId)} · {firm ? nonprofitBySlug(r.slug)?.name : r.registrantLabel} · {filingValue(r)} →
            </Link>
          </li>
        ))}
      </ul>
    </aside>
  );
}
