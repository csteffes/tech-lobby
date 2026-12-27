import Link from "next/link";
import { notFound } from "next/navigation";
import retired from "@/data/lda-retired-profiles.json";
import { periodLabel } from "@/lib/snapshot";

type Section = "companies" | "firms";
export function correction(section: Section, slug: string) {
  return retired[section].find(r => r.slug === slug);
}

export function RetiredProfile({ section, slug }: { section: Section; slug: string }) {
  const profile = correction(section, slug);
  if (!profile) notFound();
  return <main className="page-shell gap-5">
    <Link className="text-sm font-medium text-primary" href={"/" + section}>← Current directory</Link>
    <h1 className="font-heading text-3xl font-extrabold">{profile.name}</h1>
    <h2 className="text-lg font-semibold">Why this profile left the rankings</h2>
    <p className="max-w-2xl leading-6">We reviewed the records previously listed here. None currently qualify for the AI lobbying total. Other public records may still exist.</p>
    <ul className="max-w-3xl divide-y border-y text-sm leading-6">{profile.records.map(r =>
      <li key={r.uuid} className="space-y-1 py-4">
        <strong>{periodLabel(r.periodId)} · {r.registrantName}</strong>
        <p>{r.reason}</p>
        <div className="flex flex-wrap gap-4 text-primary">
          <a href={r.documentUrl}>Original disclosure ↗</a>
          {r.formType === "RR" && r.houseDocument && <Link href={"/research/disclosures?q=" + r.houseDocument}>House record {r.houseDocument} →</Link>}
        </div>
      </li>)}</ul>
    <Link href="/method#sources" className="text-sm font-medium text-primary">How we check the disclosures →</Link>
  </main>;
}
