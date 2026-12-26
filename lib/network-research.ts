import { datedByQuarter } from "@/lib/company-profile";
import { billBySlug } from "@/lib/congress";
import { evidence, isOrganization, issueName, positionsFor } from "@/lib/evidence";
import { excerptAroundMatch } from "@/lib/excerpt";
import { fec } from "@/lib/fec";
import { filingBillSlugs } from "@/lib/filing-bills";
import type { LobbyingMapData } from "@/lib/lobbying-map-types";
import { networkEvidence, type NetworkLobbyist } from "@/lib/network-evidence";
import type { CompanyContext, NetworkResearchData, ResearchReport } from "@/lib/network-research-view";
import { snapshot } from "@/lib/snapshot";

export type { NetworkResearchData } from "@/lib/network-research-view";

const byDocument = new Map(snapshot.filings.map((filing) => [filing.documentUrl, filing]));

function relatedRecords(data: LobbyingMapData) {
  const context: Record<string, CompanyContext> = {};
  const available = (date: string) => data.periods.findIndex((p) => datedByQuarter(date, p.id));
  for (const { slug } of data.companies) {
    // Only one latest public statement per company is needed at each cutoff.
    const statements = positionsFor(slug).filter((p) => p.stance !== "no-position" && p.sources.length);
    const seen = new Set<number>();
    const positions = statements.flatMap((p) => {
      const from = available(p.date);
      if (from < 0 || seen.has(from)) return [];
      seen.add(from);
      return [{ from, date: p.date, label: issueName(p.issue), text: p.summary, url: p.sources[0].url }];
    });
    const moves = evidence.moves.flatMap((move) => {
      if (!isOrganization(move.privateOrg, slug) || !move.sources.length) return [];
      const intoOffice = move.direction === "industry-to-government";
      const date = intoOffice ? move.governmentDates : move.privateDates;
      const from = available(date);
      if (from < 0) return [];
      const roles = [move.privateRole, move.governmentRole + " · " + move.governmentOrg];
      const text = (intoOffice ? roles : roles.reverse()).join(" → ");
      return [{ from, date, label: move.person, text, url: move.sources[0].url }];
    }).sort((a, b) => b.date.localeCompare(a.date, "en"));

    // Employee totals are already aggregated. Do not add named executives
    // again or treat employee contributions as corporate gifts.
    const workers = Object.entries(fec.employeeGifts).find(([entity]) => isOrganization(entity, slug))?.[1];
    const committee = fec.companyPacSummaries.find((c) => isOrganization(c.entity, slug));
    if (!positions.length && !moves.length && !committee && !workers) continue;
    const gifts = committee ? fec.companyPacGifts.filter((g) => g.committeeId === committee.committeeId)
      .reduce((sum, g) => sum + g.amount, 0) : 0;
    context[slug] = {
      positions, moves, compare: statements[0]?.entity,
      employees: workers && { amount: workers.amount, count: workers.count },
      pac: committee && { url: committee.url, gifts },
    };
  }
  return context;
}

function nameKey(firm: string, name: string) {
  return firm + "/" + name.trim().replace(/\s+/g, " ").toLowerCase();
}

/** Join on the actual report, preserving the map's link and report order.
 * Only indexes and short labels cross the server/client boundary. */
export function getNetworkResearch(data: LobbyingMapData): NetworkResearchData {
  const people: NetworkResearchData["people"] = [];
  const roles: NetworkResearchData["roles"] = [];
  const roleIds = new Map<string, number>();
  const issues: string[] = [];
  const excerpts: string[] = [];
  const excerptIds = new Map<string, number>();
  const bills: NetworkResearchData["bills"] = [];
  const personIds = new Map<string, number>();
  const issueIds = new Map<string, number>();
  const billIds = new Map<string, number>();
  const knownIds = new Map<string, Set<number>>();

  const activities = data.links.map((link) => link.reports.map((report) => {
    const rows = networkEvidence(report.url)?.filter((row) =>
      row.ai && (row.entities.includes("House") || row.entities.includes("Senate")));
    for (const row of rows ?? []) {
      for (const person of row.lobbyists) {
        if (person.id == null) continue;
        const key = nameKey(link.firm, person.name);
        const ids = knownIds.get(key) ?? new Set<number>();
        ids.add(person.id);
        knownIds.set(key, ids);
      }
    }
    return rows;
  }));

  function personIndex(firm: string, person: NetworkLobbyist, url: string) {
    const name = nameKey(firm, person.name);
    const ids = knownIds.get(name);
    // Never merge conflicting IDs via a third, unidentified filing.
    const id = person.id ?? (ids?.size === 1 ? [...ids][0] : null);
    const key = id !== null ? firm + "/id/" + id : ids?.size ? name + "/" + url : name;
    let index = personIds.get(key);
    if (index === undefined) {
      index = people.length;
      personIds.set(key, index);
      people.push({ name: person.name, id });
    }
    return index;
  }

  const reports = data.links.map((link, i) => link.reports.map((report, j): ResearchReport => {
    const rows = activities[i][j];
    const names = new Set<number>();
    const areas = new Map<number, number>();
    const covered = new Set<number>();
    const namesWithoutId = new Set<number>();
    for (const row of rows ?? []) {
      if (row.issue || row.code) {
        const code = row.code || row.issue;
        if (!issueIds.has(code)) {
          issueIds.set(code, issues.length);
          issues.push(row.issue || row.code);
        }
        const area = issueIds.get(code)!;
        // One illustration per general issue in a report, trimmed at word
        // boundaries. Keep the original link beside every excerpt.
        if (!areas.has(area)) {
          const excerpt = excerptAroundMatch(row.description, 66).window
            .replace(/^…\S+\s+/, "…").replace(/\s+\S+…$/, "…");
          if (!excerptIds.has(excerpt)) {
            excerptIds.set(excerpt, excerpts.length);
            excerpts.push(excerpt);
          }
          areas.set(area, excerptIds.get(excerpt)!);
        }
      }
      for (const person of row.lobbyists) {
        if (!person.name.trim()) continue;
        const index = personIndex(link.firm, person, report.url);
        names.add(index);
        if (person.id === null) namesWithoutId.add(index);
        const position = person.covered?.trim();
        if (position && !/^(none|n\/?a|unknown)$/i.test(position)) {
          const key = index + "/" + position;
          if (!roleIds.has(key)) {
            roleIds.set(key, roles.length);
            roles.push([index, position]);
          }
          covered.add(roleIds.get(key)!);
        }
      }
    }
    const filing = byDocument.get(report.url);
    const references = (filing ? filingBillSlugs(filing) : []).flatMap((slug) => {
      const bill = billBySlug(slug);
      if (!bill) return [];
      if (!billIds.has(slug)) {
        billIds.set(slug, bills.length);
        bills.push({ slug, label: bill.label, title: bill.title });
      }
      return [billIds.get(slug)!];
    });
    return [rows ? [...names] : null, [...areas.keys()], references, [...covered], [...namesWithoutId], [...areas.values()]];
  }));

  return { people, roles, issues, excerpts, bills, reports, context: relatedRecords(data), cycle: fec.cycle };
}
