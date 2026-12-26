import { OrgLink } from "@/components/org-link";
import { PageHeading, Pill, TextDiff } from "@/components/ui-bits";
import { evidence, issueName } from "@/lib/evidence";

export const metadata = {
  title: "Legislative fingerprints · Lobbied",
  description: "Side-by-side comparisons of company proposals, testimony and comments against legislative and regulatory text.",
};

export default function FingerprintsPage() {
  return (
    <main className="page-shell gap-6">
      <PageHeading eyebrow="Text against text" title="Legislative fingerprints">
        Compare proposals with legislation and regulatory text. Shared wording alone cannot establish authorship.
      </PageHeading>
      <div className="space-y-6">
        {evidence.comparisons.map((c) => (
          <article key={c.id} id={c.id} className="space-y-3 rounded-xl border p-4">
            <div className="flex flex-wrap items-center gap-2">
              <Pill>{issueName(c.issue)}</Pill>
              <Pill>{c.change}</Pill>
              <Pill tone={c.authorship === "documented" ? "info" : "neutral"}>
                {c.authorship === "documented" ? "Authorship documented" : "Authorship not documented"}
              </Pill>
            </div>
            <h2 className="font-heading text-2xl font-extrabold">{c.title}</h2>
            <p className="text-sm text-muted-foreground">
              <OrgLink slug={c.entity} />
            </p>
            <TextDiff before={c.left} after={c.right} highlight={c.before?.text === c.left.text} />
            {c.before?.text && c.right.text && (c.before.text !== c.left.text || c.before.source.url !== c.left.source.url) ? (
              <details className="text-sm">
                <summary className="cursor-pointer font-medium text-primary">Compare the original and revised policy text</summary>
                <div className="mt-3">
                  <TextDiff before={c.before} after={c.right} />
                </div>
              </details>
            ) : null}
            <p className="text-sm leading-6">{c.note}</p>
            <p className="text-sm leading-6 text-muted-foreground">{c.authorshipNote}</p>
          </article>
        ))}
      </div>
    </main>
  );
}
