// Reviewed against the 2025–26 House LD-2 archives and the firms' own sites.
// The disclosure name remains the key for grouping, URLs and source lookups.
const spellings = new Map(Object.entries({
  ARENTFOX: "ArentFox", AXADVOCACY: "AxAdvocacy", CO2EFFICIENT: "CO2EFFICIENT",
  CURRENTSTRATEGIC: "CurrentStrategic", DININO: "DiNino", DIROMA: "DiRoma",
  FIFESTRATEGIES: "FifeStrategies", GRAYROBINSON: "GrayRobinson",
  GUIDEPOSTSTRATEGIES: "GuidePost Strategies", HARBORPOINT: "HarborPoint",
  HILLNORTH: "HillNorth", IPOLICY: "iPolicy", LADUCA: "LaDuca",
  "LOBBYIT.COM": "Lobbyit.com", MCGUIREWOODS: "McGuireWoods", ONMESSAGE: "OnMessage",
  PHRONESISDC: "PhrónēsisDC", SPLITOAK: "SplitOak", THEGROUP: "theGROUP", TWINLOGIC: "TwinLogic",
}));

const acronyms = new Set([
  "ACG", "AFL", "AI", "APCO", "BG", "BGR", "BL", "CGCN", "CIO", "CJ", "CM", "CSI", "DB3", "DC",
  "DGA", "DGSR", "DLA", "DLG", "E2C", "EIS", "EJK", "FGH", "FGS", "FS", "FTI", "G2G", "GR", "GRV",
  "HB", "IGGY", "JGB", "K2", "LLC", "LLLP", "LLP", "LMH", "LSN", "ML", "MZLS", "NBS", "NVG", "OGR",
  "PA", "PACE", "PC", "PL", "PLLC", "PRASAM", "R2P", "REM", "SB", "SBL", "SHW", "SIO", "TSG",
  "US", "USA", "VM", "XLA",
]);

export function firmWord(word: string) {
  const spelling = spellings.get(word);
  if (spelling) return spelling;
  if (acronyms.has(word)) return word;
  const prefix = word.startsWith("MC") && word.length > 3 ? "Mc" : "";
  return prefix + word[prefix.length] + word.slice(prefix.length + 1).toLowerCase();
}

// Keep punctuation and word breaks specific to the individual registrant.
const exceptions = new Map([
  // Public names only. Search, matching and links retain the registered names.
  ["PRASAM", "The Potomac Advocates"],
  ["EJK, LLC", "EJK Strategies"],
  ["PACE, LLP", "PACE Government Affairs"],
  ["ALPINE GROUP PARTNERS, LLC.", "Alpine Group Partners, LLC"],
  ["BROOKS CONSULTING GROUP. LLC", "Brooks Consulting Group, LLC"],
  ["CARPI & CLAY, INC", "Carpi & Clay, Inc."],
  ["COGENT STRATEGIES LLC", "Cogent Strategies, LLC"],
  ["CONGRESSIONAL SOLUTIONS, INC (CSI)", "Congressional Solutions, Inc. (CSI)"],
  ["COOLEY, LLP", "Cooley LLP"],
  ["GRAYROBINSON PA", "GrayRobinson, PA"],
  ["HILL EAST GROUP, LLC", "HillEast Group, LLC"],
  ["K&L GATES, LLP", "K&L Gates LLP"],
  ["NETWORK LOBBY FOR CATHOLIC SOCIAL JUSTICE", "NETWORK Lobby for Catholic Social Justice"],
  // The filed text ends mid-word in an old alias. Keep both complete names.
  ["TAFT STETTINIUS & HOLLISTER LLP DBA TAFT ADVISORS LLC FKA (TAFT, STETTINIUS & HO",
    "Taft Stettinius & Hollister LLP dba Taft Advisors LLC"],
]);

export function firmDisplayName(raw: string) {
  const name = raw.trim();
  const known = exceptions.get(name.toUpperCase());
  if (known) return known;
  if (name !== name.toUpperCase()) return name;
  return name
    .replace(/\b(?:FKA|F\/K\/A|FORMERLY)\b/g, "formerly")
    .replace(/ F\.K\.A\. (.*)$/, " (formerly $1)")
    .replace(/\bDBA\b/g, "dba")
    .replace(/\(A SUBSIDIARY OF /g, "(a subsidiary of ")
    .replace(/\b(?:LOBBYIT\.COM|[A-Z][A-Z0-9]+)\b/g, firmWord)
    .replace(/\b(?:Of|And|For|The)\b(?= )/g, (word, offset, text) =>
      offset && !text.slice(0, offset).endsWith("(formerly ") ? word.toLowerCase() : word);
}
