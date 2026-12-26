import Link from "next/link";
import { SourceLink } from "@/components/ui-bits";
import { companyBySlug } from "@/lib/snapshot";
import type { Source } from "@/lib/evidence";
import { employeeGivingCoverage, type NonprofitGift } from "@/lib/nonprofit-gifts";
import { giftDate, giftStatus, giftValue } from "@/lib/nonprofit-records";
import { withQuery } from "@/lib/query";

function References({ sources }: { sources: Source[] }) {
  return (
    <ul className="space-y-1 text-[13px] leading-5">
      {sources.map((source) => (
        <li key={source.url}>
          <SourceLink href={source.url}>{source.title} ↗</SourceLink>
        </li>
      ))}
    </ul>
  );
}

const types = {
  company: "Company", foundation: "Foundation", founder: "Founder", executive: "Executive",
  employees: "Employee giving", network: "Philanthropic network", other: "Other",
};

function GiftRecord({ gift }: { gift: NonprofitGift }) {
  const company = gift.companySlug && companyBySlug(gift.companySlug);
  return (
    <div className="space-y-2 pb-4 text-sm leading-[1.55]">
      {gift.role && <p>{gift.role}</p>}
      {gift.purpose && <p>{gift.purpose}</p>}
      {gift.note && <p className="text-muted-foreground">{gift.note}</p>}
      {company && (
        <Link className="home-link inline-block"
          href={withQuery("/companies/" + company.slug, { tab: "relationships" })}>
          {gift.connection === "direct" ? company.name : "Related company · " + company.name} relationships →
        </Link>
      )}
      <References sources={gift.sources} />
    </div>
  );
}

const groups = [
  { label: "Companies", types: ["company"] },
  { label: "Founders and executives", types: ["founder", "executive"] },
  { label: "Employee giving", types: ["employees"] },
  { label: "Foundations and other donors", types: ["foundation", "network", "other"] },
];

function GiftList({ gifts, compact = false }: { gifts: NonprofitGift[]; compact?: boolean }) {
  if (gifts.length <= 4) return <GiftRows gifts={gifts} compact={compact} />;
  const remaining = compact ? gifts : gifts.slice(1);
  return (
    <div className="divide-y">
      {!compact && <GiftRows gifts={gifts.slice(0, 1)} compact={false} />}
      {groups.map(({ label, types }) => {
        const rows = remaining.filter((gift) => types.includes(gift.donorType));
        if (!rows.length) return null;
        return (
          <details key={label}>
            <summary className="cursor-pointer py-4 text-sm font-semibold">
              {!compact && types.includes(gifts[0].donorType) ? "More " + label.toLowerCase() : label} ({rows.length})
            </summary>
            <div className="border-t"><GiftRows gifts={rows} compact /></div>
          </details>
        );
      })}
    </div>
  );
}

function GiftRows({ gifts, compact }: { gifts: NonprofitGift[]; compact: boolean }) {
  return (
    <div className="divide-y">
      {gifts.map((gift, index) => (
        <details key={gift.id} id={"gift-" + gift.id} open={index === 0 && !compact} className="group/gift">
          <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 py-3 text-sm marker:hidden [&::-webkit-details-marker]:hidden">
            <span className="min-w-0 grow">
              <span className="block font-semibold group-open/gift:font-heading group-open/gift:text-lg">{gift.donor}</span>
              <span className="block text-[13px] text-muted-foreground">
                {gift.periodLabel ?? giftDate(gift.date)} · {giftStatus[gift.status]}
                <span className="hidden group-open/gift:inline"> · {types[gift.donorType]}</span>
              </span>
            </span>
            <span className="max-w-[40%] shrink-0 text-right font-semibold [overflow-wrap:normal]">{giftValue(gift)}</span>
            <span className="text-lg text-primary group-open/gift:hidden" aria-hidden="true">+</span>
            <span className="hidden text-lg text-primary group-open/gift:inline" aria-hidden="true">−</span>
          </summary>
          <GiftRecord gift={gift} />
        </details>
      ))}
    </div>
  );
}

export function Funding({ current, history, undated }: {
  current: NonprofitGift[];
  history: NonprofitGift[];
  undated: NonprofitGift[];
}) {
  return (
    <section id="funding" className="min-w-0 wrap-anywhere">
      <h2 className="mb-2 font-heading text-2xl font-extrabold">Who funded it</h2>
      <div className="border-y">
        {current.length ? <GiftList gifts={current} /> : (
          <p className="py-4 text-sm text-muted-foreground">No dated gifts in the reviewed sources for this period.</p>
        )}
      </div>
      {history.length > 0 && (
        <div className="mt-5">
          <h3 className="home-heading">Funding history</h3>
          <p className="my-2 text-sm text-muted-foreground">These gifts predate the selected period or cover an earlier reporting window.</p>
          <GiftList gifts={history} compact={current.length > 0} />
        </div>
      )}
      {undated.length > 0 && (
        <div className="mt-5">
          <h3 className="home-heading">Other disclosed support</h3>
          <p className="my-2 text-sm text-muted-foreground">These sources do not specify a single gift year.</p>
          <GiftList gifts={undated} compact={current.length + history.length > 0} />
        </div>
      )}
    </section>
  );
}

export function EmployeeGiving() {
  return (
    <details className="border-t text-sm leading-6">
      <summary className="cursor-pointer py-3 font-semibold">What employee giving figures can show</summary>
      <div className="max-w-3xl space-y-2 pb-3">
        <p>We group employees by employer. Only gifts tied to a specific nonprofit can appear on its profile.</p>
        <p className="text-muted-foreground">{employeeGivingCoverage.summary}</p>
        <References sources={employeeGivingCoverage.sources} />
      </div>
    </details>
  );
}
