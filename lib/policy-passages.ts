import { billBySlug } from "@/lib/congress";
import { evidence, type Objective } from "@/lib/evidence";

/** Match the GovInfo package across its HTML, XML and USLM representations. */
export function billTextVersion(slug: string, url: string, fallback: string) {
  const packageId = url.split("/pkg/")[1]?.split("/")[0];
  const version = packageId
    ? billBySlug(slug)?.versions.find((v) => v.url?.includes(`/pkg/${packageId}/`))
    : undefined;
  return {
    label: version?.type ?? fallback,
    // Some enrolled texts have no date in the bill index. Only fall back to
    // a dated citation for this exact version, never the date of enactment.
    date: version?.date ?? evidence.objectives.flatMap((o) => o.sources)
      .find((s) => s.url === url && s.date !== "unknown")?.date,
    source: { url, title: "GovInfo" },
  };
}

/** The evidence file lists the request, dated texts and supporting commentary
 * together. Only attach a passage to an identifiable text, never a nearby date. */
export function objectivePassages(o: Objective) {
  const original = o.sources.find((s) => /^(Bill Text .*as amended|S\. 2296, .*engrossed|H\.R\. 1 engrossed)/i.test(s.title));
  const revised = o.sources.find((s) => /^(Bill Text .*\((enrolled|chaptered)|S\. 6088, .*enrolled|America’s AI Action Plan|Copyright and Artificial Intelligence, Part 3)/i.test(s.title));
  return {
    before: { label: "Original text", text: o.originalText, date: original?.date, source: original },
    after: { label: "Revised text", text: o.finalText, date: revised?.date, source: revised },
  };
}
