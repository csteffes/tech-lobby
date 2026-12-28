import Link from "next/link";
import { PartyMark } from "@/components/party-mark";
import { formatDay, partyLetter } from "@/lib/congress";
import { billHeadlines } from "@/lib/feed";
import { homeBills, type HomeBill } from "@/lib/home-bills";
import { snapshot } from "@/lib/snapshot";
import { BillLists } from "./home-bill-lists";

// Short, reviewed descriptions for bills whose official title is a long sentence.
const headlines: Record<string, string> = {
  hr11580: "Protect U.S. AI models from copying by foreign adversaries",
  hr11604: "Retrain workers displaced by AI or automation",
  hr11607: "Let federal grant applicants request human review of AI decisions",
};

function Sponsor({ bill }: { bill: HomeBill }) {
  const seat = [partyLetter(bill.sponsorParty), bill.sponsorState].filter(Boolean).join("-");
  if (!bill.sponsorName) return null;
  const label = <>
    <PartyMark party={bill.sponsorParty} decorative className="mr-1.5 size-1.5 align-middle" />
    <span className="sr-only">Sponsor </span>{bill.sponsorName}{seat && " (" + seat + ")"}
  </>;
  return bill.sponsorSlug
    ? <Link className="hover:text-primary hover:underline" href={"/people/" + bill.sponsorSlug}>{label}</Link>
    : <span>{label}</span>;
}

function BillRow({ bill, sharedDate, filed }: { bill: HomeBill; sharedDate: boolean; filed: boolean }) {
  const href = "/bills/" + bill.slug;
  const names = bill.lobbying.slice(0, 3).map(c => c.name);
  return (
    <li className="flex flex-col justify-center border-t py-3 min-[960px]:min-h-[84px]">
      <h3 className="text-base leading-[1.3] font-bold tracking-[-.022em] text-pretty">
        <Link href={href} className="hover:text-primary">
          {headlines[bill.slug] ?? billHeadlines[bill.slug] ?? bill.title}
        </Link>
      </h3>
      <div className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-1 text-[12.5px] text-muted-foreground">
        <span className="font-medium">{bill.label}</span>
        {!sharedDate && bill.introduced && <span>· {formatDay(bill.introduced)}</span>}
        {!filed && bill.sponsorName && <><span aria-hidden>·</span><Sponsor bill={bill} /></>}
        {!!names.length && (
          <Link className="font-semibold text-primary hover:underline" href={href + "?evidence=lobbying#tech-ties"}>
            <span className="sr-only">Lobbying reports for </span>
            {names.join(", ")}{bill.companyCount > names.length && " +" + (bill.companyCount - names.length)} →
          </Link>
        )}
      </div>
    </li>
  );
}

function BillPanel({ rows, filed = false }: { rows: HomeBill[]; filed?: boolean }) {
  const date = rows[0]?.introduced;
  const sharedDate = !filed && !!date && rows.every(row => row.introduced === date);
  const latest = snapshot.periods.at(-1)!;
  const month = ["March", "June", "September", "December"][Number(latest.id.slice(-1)) - 1];
  const coverage = "Lobbying reports cover activity through " + month + " " + latest.year + ".";
  return (
    <>
      <p className="mb-3 text-[13px] text-muted-foreground">
        {filed ? "Latest introductions named in tech lobbying reports" :
          sharedDate ? "Introduced " + formatDay(date) : "Most recently introduced in Congress"}
      </p>
      <ul className="grid flex-1 auto-rows-fr">{rows.map(bill => <BillRow key={bill.slug} bill={bill} sharedDate={sharedDate} filed={filed} />)}</ul>
      {!rows.length && <p className="py-4 text-sm">No matching bills in the current records.</p>}
      <p className="mt-auto min-h-[54px] border-t pt-3 text-[13px] leading-5 text-pretty text-muted-foreground">
        {filed ? "Lobbying reports for the listed companies name these bills. A mention alone doesn’t show support or opposition."
          : coverage + (rows.length && rows.every(row => row.pending) ? " These bills came later." : "")}
      </p>
    </>
  );
}

export function HomeBills() {
  const all = homeBills("newest", Infinity);
  return <BillLists
    newest={<BillPanel rows={all.slice(0, 3)} />}
    filed={<BillPanel rows={all.filter(bill => bill.companyCount > 0).slice(0, 3)} filed />}
  />;
}
