import { evidence, orgName } from "@/lib/evidence";
import { insightBySlug } from "@/lib/insight-archive";
import { firmBySlug } from "@/lib/firms";
import { snapshot } from "@/lib/snapshot";
import { superPacBySlug } from "@/lib/fec";
import { feedDate, feedItemById, kindLabel } from "@/lib/feed";
import { giftsReviewedAt } from "@/lib/nonprofit-gifts";
import { nonprofitBySlug } from "@/lib/nonprofits";
import { formatDateShort } from "@/lib/format";
import { shareMetadata, shorten, type ShareCard, type ShareSection } from "@/lib/share-card";

function lastDate(rows: { date: string }[]) {
  return rows.map(row => row.date).sort().at(-1);
}

export function researchCard(section: string, slug: string): ShareCard | undefined {
  function record(section: ShareSection, headline: string, detail: string, text: string, id = slug): ShareCard {
    return {
      section, slug: id, headline, detail,
      title: shorten(headline, 92),
      description: shorten([detail, text].filter(Boolean).join(" · "), 195),
    };
  }

  switch (section) {
    case "insights": {
      const item = insightBySlug(slug);
      if (item) return record(section, item.story.headline, item.story.category + " · " + item.summary.windowLabel, item.story.copy);
      break;
    }
    case "firms": {
      const firm = firmBySlug(slug);
      if (firm) return record(section, firm.name, "Lobbying firm · " + formatDateShort(snapshot.retrievedAt),
        "See clients, reported fees and bills in " + firm.name + "’s federal lobbying disclosures.");
      break;
    }
    case "feed": {
      const item = feedItemById(slug);
      if (item) return record(section, item.title, kindLabel(item.kind) + " · " + feedDate(item.date), item.summary, item.id);
      break;
    }
    case "money": {
      const pac = superPacBySlug(slug);
      if (pac) return record(section, pac.name, "Super PAC · " + (formatDateShort(pac.through) || "2025–26"),
        "See donors, committee transfers and independent spending by " + pac.name + " in FEC records.");
      break;
    }
    case "nonprofits": {
      const org = nonprofitBySlug(slug);
      if (org) return record(section, org.name, "Nonprofit funding · " + formatDateShort(giftsReviewedAt),
        "Funding disclosures, federal lobbying and political activity for " + org.name + ".");
      break;
    }
    case "objectives": {
      const row = evidence.objectives.find(r => r.id === slug);
      if (row) return record(section, orgName(row.entity) + " · " + row.vehicle, "Policy request · " + formatDateShort(row.date), row.request);
      break;
    }
    case "timelines": {
      const row = evidence.timelines.find(r => r.id === slug);
      if (row) return record(section, row.title, "Position history · " + formatDateShort(lastDate(row.events)), row.shift || row.title);
      break;
    }
    case "provisions": {
      const row = evidence.provisions.find(r => r.id === slug);
      if (row) return record(section, row.name, "Legislative text · " + formatDateShort(lastDate(row.steps)), row.summary);
      break;
    }
    case "burdens": {
      const row = evidence.burdens.find(r => r.id === slug);
      if (row) return record(section, row.bill, "Who’s covered · " + formatDateShort(row.date), row.purpose);
    }
  }
}

export function researchMetadata(section: ShareSection, slug: string) {
  const card = researchCard(section, slug);
  return card ? shareMetadata(card) : { robots: { index: false } };
}
