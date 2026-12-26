// Reviewed links are specific to the 119th Congress. Never infer a position
// from a lobbying report, a companion measure or another version of a bill.
const noFakes25 = "https://www.blackburn.senate.gov/2025/4/technology/blackburn-coons-salazar-dean-colleagues-introduce-no-fakes-act-to-protect-individuals-and-creators-from-digital-replicas";
const noFakes26 = "https://salazar.house.gov/media/press-releases/rep-salazars-no-fakes-act-advances-out-senate-judiciary-committee-unanimous";
const takeItDown = "https://www.commerce.senate.gov/press/rep/release/take-it-down-act-passes-the-house-heads-to-president-trump-s-desk-2025-4/";

export const endorsements = [
  {
    bills: ["s1367", "hr2794"], date: "Apr 9, 2025", url: noFakes25,
    publisher: "Senate announcement", companies: ["openai", "ibm", "google"], youtube: true,
  },
  {
    bills: ["s4591", "hr8915"], date: "Jun 22, 2026", url: noFakes26,
    publisher: "House announcement", companies: ["openai", "ibm", "google", "tiktok"], youtube: true,
  },
  {
    bills: ["s146"], date: "Apr 28, 2025", url: takeItDown,
    publisher: "Senate Commerce Committee",
    companies: ["meta-platforms", "snap", "google", "microsoft", "tiktok", "x-corp", "amazon", "bumble", "match-group", "ibm"],
  },
  {
    bills: ["hr5764", "hr5784"], date: "Nov 18, 2025",
    url: "https://cdn.openai.com/global-affairs/b0bc8dc1-73ff-4f22-8cac-7dbab8afe1df/oai-support-letter-for-the-ai-for-mainstreet-act-and-ai-wise-act.pdf",
    publisher: "OpenAI letter to the House", companies: ["openai"],
  },
];

// Context only for firms already named in a filing. These statements refer
// to a proposal, not an exact chamber version or the whole defense bill.
export const relatedPositions = [
  {
    bills: ["hr3447", "s1705", "hr6875", "s4456"], companies: ["anthropic"],
    text: "In November 2026, Anthropic CEO Dario Amodei called for including the Chip Security and AI OVERWATCH proposals in defense legislation. He did not specify a chamber version.",
    label: "Dario Amodei", url: "https://darioamodei.com/post/we-must-pace-the-frontier-part-2",
  },
  {
    bills: ["s2296", "hr5885", "s3150"], companies: ["nvidia"],
    text: "Nvidia disputed the need for the GAIN AI proposal in September 2025. That statement concerned the proposal, not every version or the entire defense bill.",
    label: "Nvidia statement in Tom’s Hardware",
    url: "https://www.tomshardware.com/tech-industry/artificial-intelligence/nvidia-says-we-never-deprive-american-customers-in-order-to-serve-the-rest-of-the-world-company-says-gain-ai-act-addresses-a-problem-that-doesnt-exist",
  },
  {
    bills: ["s2296"], companies: ["amazon", "microsoft"],
    text: "The Wall Street Journal reported in November 2025 that Amazon and Microsoft supported the GAIN AI provision. This concerns the provision only.",
    label: "Wall Street Journal via Mint",
    url: "https://www.livemint.com/companies/amazon-and-microsoft-back-effort-that-would-restrict-nvidia-s-exports-to-china-11763135985728.html",
  },
];

// Require both a named legislative role and an original cosponsorship in
// Congress.gov. A signature on a large cosponsor list alone is insufficient.
export const coLeads: Record<string, { ids: string[]; url: string }> = {
  s1367: { ids: ["B001243", "K000367", "T000476"], url: noFakes25 },
  hr2794: { ids: ["D000631"], url: noFakes25 },
  s4591: { ids: ["B001243"], url: noFakes26 },
  hr8915: { ids: ["D000631"], url: noFakes26 },
  s146: { ids: ["K000367"], url: takeItDown },
  hr633: { ids: ["D000631"], url: takeItDown },
  hr2385: {
    ids: ["B001292"],
    url: "https://obernolte.house.gov/media/press-releases/reps-obernolte-beyer-introduce-bipartisan-create-ai-act-expand-access",
  },
  hr3447: {
    ids: ["F000454", "M001194", "K000391"],
    url: "https://foster.house.gov/media/press-releases/foster-huizenga-moolenaar-krishnamoorthi-introduce-bill-stop-smuggling",
  },
};

// Preserve the group's actual position, including changes between versions.
export const publicKnowledge: Record<string, [string, string]> = {
  hr7757: [
    "Public Knowledge opposed the March text and backed the June 2026 rewrite.",
    "https://publicknowledge.org/public-knowledge-supports-new-kids-act-a-safer-internet-without-sacrificing-speech-or-privacy/",
  ],
  s1367: [
    "Public Knowledge joined a July 2025 letter urging Senate Judiciary to hold the bill.",
    "https://publicknowledge.org/wp-content/uploads/2025/07/NO-FAKES-2025-07-08-Letter.pdf",
  ],
  s146: [
    "Public Knowledge raised privacy and speech concerns at House passage in April 2025.",
    "https://publicknowledge.org/public-knowledge-cautions-take-it-down-act-could-jeopardize-privacy-free-speech/",
  ],
  hr9925: [
    "Public Knowledge welcomed narrower state-law preemption in the introduced bill in August 2026.",
    "https://publicknowledge.org/it-is-time-to-tame-the-ai-frontier/",
  ],
};

// House reports describe the reporting year, not current asset values.
// No diversified funds, inferred family ties or payment-for-action claims.
const house = "https://disclosures-clerk.house.gov/public_disc/financial-pdfs/2025/";
export const interests = [
  {
    member: "S000168", company: "google", url: house + "10075495.pdf",
    text: "María Salazar reported $5,001–$15,000 in 2025 Google royalties from ads on her YouTube videos.",
  },
  {
    member: "O000019", company: "farsight-studios", url: house + "10075438.pdf",
    text: "Jay Obernolte reported owning 100% of software developer FarSight Studios in 2025. The disclosure also lists $10,700 in salary paid to his spouse.",
  },
  {
    member: "O000019", company: "farsight-technologies", url: house + "10075438.pdf",
    text: "Jay Obernolte reported owning 100% of software publisher FarSight Technologies in 2025. The disclosure also lists $21,400 in salary paid to his spouse.",
  },
  ...[["apple", "$100,001–$250,000"], ["microsoft", "$50,001–$100,000"], ["intel", "$15,001–$50,000"]]
    .map(([company, range]) => ({
      company, member: "F000484", url: house + "10077599.pdf",
      text: `Randy Fine’s 2025 disclosure lists shares valued at ${range} in each of two retirement accounts.`,
    })),
];

// Selected reports, not cycle totals. No employee names. Do not add Form 6
// notices to Schedule A, or conduit totals to their underlying receipts.
export const employeeSamples = [
  {
    member: "G000558", company: "anthropic",
    text: "Brett Guthrie’s campaign listed $14,000 in personal contributions from two donors reporting Anthropic as their employer in January and February 2026.",
    sources: [{ label: "FEC Schedule A", url: "https://docquery.fec.gov/cgi-bin/forms/C00445023/1967348/sa/ALL" }],
  },
  {
    member: "F000477", company: "anthropic",
    text: "Valerie Foushee’s campaign listed $14,000 in personal contributions from two donors reporting Anthropic as their employer in January 2026.",
    sources: [{ label: "FEC Schedule A", url: "https://docquery.fec.gov/cgi-bin/forms/C00794727/1948139/sa/11AI" }],
  },
  {
    member: "F000454", company: "anthropic",
    text: "Bill Foster’s campaign reported four personal contributions totaling $14,000 on October 18, 2026 from donors listing Anthropic. This is a 48-hour notice.",
    sources: [{ label: "FEC Form 6", url: "https://docquery.fec.gov/cgi-bin/forms/C00435099/2032672/f65" }],
  },
  {
    // Separate reporting windows. The $287.11 entry and reversal cancel.
    member: "O000019", company: "anthropic",
    text: "Five donors listing Anthropic gave $28,500 to Jay Obernolte’s campaign in May 2026 across two reports. These were personal contributions.",
    sources: [
      { label: "Apr 1 – May 13", url: "https://docquery.fec.gov/cgi-bin/forms/C00720078/1978495/sa/11AI" },
      { label: "May 14 – Jun 30", url: "https://docquery.fec.gov/cgi-bin/forms/C00720078/1994775/sa/11AI" },
    ],
  },
  {
    member: "C001088", company: "amazon",
    text: "Chris Coons’s campaign reported personal contributions from at least ten donors listing Amazon in August 2026. This is a sample from one filing.",
    sources: [{ label: "FEC Schedule A", url: "https://docquery.fec.gov/cgi-bin/forms/C00475392/2010673/sa/11AI" }],
  },
];
