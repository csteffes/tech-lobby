import type { Metadata } from "next";
import { billBySlug, legislatorBySlug, stageLabel } from "@/lib/congress";
import { siteShareMetadata } from "@/lib/site-preview";
import { companyBySlug, snapshot } from "@/lib/snapshot";

export type ShareSection = "companies" | "bills" | "people"
  | "objectives" | "timelines" | "provisions" | "burdens" | "nonprofits" | "money" | "feed" | "firms" | "insights";

export type ShareCard = {
  section: ShareSection;
  slug: string;
  headline: string;
  detail: string;
  title: string;
  description: string;
};

export function shorten(text: string, limit: number) {
  if (text.length <= limit) return text;
  const end = text.lastIndexOf(" ", limit - 1);
  return text.slice(0, end > 0 ? end : limit - 1).replace(/[.,]+$/, "") + "…";
}

// Keep the record's page metadata stable across tabs and filters.
export function shareCard(section: string, slug: string): ShareCard | undefined {
  if (section === "companies") {
    const company = companyBySlug(slug);
    if (!company) return;
    const count = company.filingCount;
    const detail = `${count} ${count === 1 ? "filing" : "filings"} mentioning AI`;
    const period = `${snapshot.periods[0].label} through ${snapshot.periods.at(-1)!.label}`;
    return {
      section, slug, headline: company.name,
      title: company.name + " · Federal lobbying",
      detail,
      description: `Explore ${detail} for ${company.name} from ${period}, including the firms and bills named in federal disclosures.`,
    };
  }

  if (section === "bills") {
    const bill = billBySlug(slug);
    if (!bill) return;
    return {
      section, slug, headline: bill.title,
      title: shorten(`${bill.label} · ${bill.title}`, 85),
      detail: `${bill.label}  ·  ${stageLabel(bill.stage)}`,
      description: `${bill.label}, ${bill.congress}th Congress. ${shorten(bill.title, 125)}`,
    };
  }

  if (section === "people") {
    const member = legislatorBySlug(slug);
    if (!member) return;
    const { name, party, state, district, chamber, current } = member;
    const seat = district == null ? state : district === 0 ? state + " at-large" : `${state}-${district}`;
    const office = current ? "U.S. " + chamber : "Former " + chamber + " member";
    return {
      section, slug, headline: name,
      title: name + " · AI bills and votes",
      detail: [party, seat, office].filter(Boolean).join("  ·  "),
      description: `${name} (${seat}) · ${office}. Explore AI legislation, recorded votes and campaign finance records.`,
    };
  }
}

export function shareMetadata(card: ShareCard): Metadata {
  const { section, slug, title, description, headline } = card;
  const record = `/${section}/${encodeURIComponent(slug)}`;
  const path = section === "insights" ? "/research" + record : record;
  return {
    title: (section === "bills" ? title : headline) + " · Lobbied",
    description,
    alternates: { canonical: path },
    ...siteShareMetadata(path),
  };
}
