import data from "@/data/network-evidence.json";

export type NetworkLobbyist = {
  /** LDA identifier, when supplied by the source. A name alone is not an ID. */
  id: number | null;
  name: string;
  covered: string | null;
};

export type NetworkActivity = {
  code: string;
  issue: string;
  description: string;
  ai: boolean;
  entities: string[];
  billSlugs: string[];
  lobbyists: NetworkLobbyist[];
};

// Repeated LD-2 activity pages and names are stored once in the server dataset.
type EvidenceIndex = {
  issues: Record<string, string>;
  people: [number | null, string, string | null][];
  activities: [string, string, boolean, string[], string[], number[]][];
  reports: Record<string, number[]>;
};

const evidence = data as unknown as EvidenceIndex;

/** Return the activities of this exact filing, or null if the record is unavailable. */
export function networkEvidence(urlOrUuid: string): NetworkActivity[] | null {
  const uuid = urlOrUuid.match(/(?:^|\/filing\/)([a-f\d-]{36})(?:\/|$)/i)?.[1].toLowerCase();
  const records = uuid && evidence.reports[uuid];
  if (!records) return null;
  return records.map((index) => {
    const [code, description, ai, entities, billSlugs, people] = evidence.activities[index];
    const lobbyists = people.map((person) => {
      const [id, name, covered] = evidence.people[person];
      return { id, name, covered };
    });
    return { code, issue: evidence.issues[code] ?? code, description, ai, entities, billSlugs, lobbyists };
  });
}
