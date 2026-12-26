export type MapPeriod = { id: string; label: string };
export type MapFirm = { slug: string; name: string; shortName: string };
export type MapCompany = { slug: string; name: string; shortName: string };

export type MapReport = {
  /** Zero-based index into periods, oldest first. */
  quarter: number;
  url: string;
  client: string;
  posted: string;
};

export type MapLink = {
  firm: string;
  company: string;
  /** Bit i means another outside firm reported for this client in quarter i. */
  shared: number;
  /** Includes quarters without another firm, for the individual filing history. */
  reports: MapReport[];
};

export type LobbyingMapData = {
  periods: MapPeriod[];
  firms: MapFirm[];
  companies: MapCompany[];
  links: MapLink[];
  preview: {
    firms: [string, string];
    companies: [string, string];
    /** Quarters when both featured firms reported for each respective company. */
    counts: [number, number];
  } | null;
};
