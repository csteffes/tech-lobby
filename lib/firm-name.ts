// Used only where the site converts all-caps registrant text into a readable label.
// Full disclosure records and the keys used for matching retain the filed text.
const spellings = new Map(Object.entries({
  ARENTFOX: "ArentFox", AXADVOCACY: "AxAdvocacy", CO2EFFICIENT: "CO2EFFICIENT",
  DIROMA: "DiRoma", FIFESTRATEGIES: "FifeStrategies", GRAYROBINSON: "GrayRobinson",
  GUIDEPOSTSTRATEGIES: "GuidePost Strategies", HILLNORTH: "HillNorth",
  "LOBBYIT.COM": "LobbyIt.com", MCGUIREWOODS: "McGuireWoods", ONMESSAGE: "OnMessage",
  PHRONESISDC: "PhrónēsisDC", SPLITOAK: "SplitOak", THEGROUP: "theGroup", TWINLOGIC: "TwinLogic",
}));

const acronyms = new Set([
  "ACG", "AFL", "AI", "APCO", "BGR", "CGCN", "CIO", "DC", "DGA", "DGSR", "DLA", "EIS", "FGS", "FTI", "GRV",
  "JGB", "LLC", "LLLP", "LLP", "LMH", "LSN", "MZLS", "NVG", "PC", "PLLC", "PRASAM", "SBL", "SIO", "TSG", "US", "USA", "XLA",
]);

export function firmWord(word: string) {
  const spelling = spellings.get(word);
  if (spelling) return spelling;
  if (acronyms.has(word)) return word;
  const prefix = word.startsWith("MC") && word.length > 3 ? "Mc" : "";
  return prefix + word[prefix.length] + word.slice(prefix.length + 1).toLowerCase();
}
