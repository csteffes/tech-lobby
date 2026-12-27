import { UsersRound } from "lucide-react";
import { OrganizationMark } from "@/components/company-logo";
import companies from "@/data/company-logos.json";
import { compareCompanyPriority } from "@/lib/company-priority";
import type { NonprofitGift } from "@/lib/nonprofit-gifts";

const organizationMarks = new Map([
  ["Omidyar Network", "/funder-logos/omidyar-network.png"],
  ["Coefficient Giving", "/funder-logos/coefficient-giving.png"],
  ["Gates Foundation", "/funder-logos/gates-foundation.png"],
]);

// These local icons already have white margins around the artwork.
const insetMarks = new Set(["Google", "OpenAI", "Meta", "Anthropic", "DuckDuckGo"]);

function donorMark({ donor, donorType, connection, companySlug }: NonprofitGift) {
  // A company link can identify someone's employer or a foundation's founder.
  // Only use that company's mark when the company itself is the donor.
  if (donorType === "company" && connection === "direct" && companySlug) {
    return companies[companySlug as keyof typeof companies]?.src;
  }
  if (donorType === "network" || donorType === "foundation") return organizationMarks.get(donor);
}

export function SelectedFunders({ gifts }: { gifts: NonprofitGift[] }) {
  const donors = new Map(gifts.map((gift) => [gift.donor, gift]));
  if (!donors.size) return <span className="text-muted-foreground">No dated gifts on file</span>;

  const marks = [...donors.values()].flatMap((gift) => {
    const src = donorMark(gift);
    const slug = gift.donorType === "company" && gift.connection === "direct" ? gift.companySlug : null;
    return src ? [{ name: gift.donor, src, slug }] : [];
  }).sort((a, b) => compareCompanyPriority(a.slug ?? "", b.slug ?? "")).slice(0, 5);
  const names = [...donors.keys()].slice(0, 2);
  const remaining = donors.size - (marks.length || names.length);

  return (
    <span className="inline-flex max-w-full flex-wrap items-center gap-x-1 gap-y-1 min-[375px]:gap-x-2">
      {marks.length ? marks.map(({ name, src }) => (
        <span key={name} title={name} className="inline-flex items-center gap-1.5">
          <OrganizationMark name={name} src={src} className={insetMarks.has(name) ? "size-8 [&_img]:p-0" : "size-8"} />
          <span className={marks.length === 1 ? "font-medium" : marks.length === 2 ? "sr-only xl:not-sr-only" : "sr-only"}>{name}</span>
        </span>
      )) : (
        <span className="inline-flex items-center gap-1.5">
          {gifts.every((g) => g.donorType === "founder" || g.donorType === "executive") && (
            <UsersRound size={20} aria-hidden="true" className="mx-1.5 hidden shrink-0 text-muted-foreground min-[375px]:block" />
          )}
          {names.join(", ")}
        </span>
      )}
      {remaining > 0 && (
        <span className="whitespace-nowrap text-muted-foreground">
          +{remaining}<span className="max-[375px]:sr-only md:max-lg:sr-only"> more</span>
        </span>
      )}
    </span>
  );
}
