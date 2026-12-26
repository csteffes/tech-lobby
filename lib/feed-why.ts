const BOILERPLATE = new Set([
  "Quarterly reports are the public record of who is paid to lobby and on what.",
  "Independent spending shows which candidates AI-funded committees back or oppose.",
  "Donor records show who pays for the super PACs.",
  "Movement on an AI bill changes what rules companies may face.",
  "Executive actions and rules shape AI policy without a vote in Congress.",
]);

export function specificWhy(why: string | null | undefined): string | null {
  if (!why) return null;
  if (BOILERPLATE.has(why)) return null;
  return why;
}
