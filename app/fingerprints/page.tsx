import { OrgLink } from "@/components/org-link";
import { Sources } from "@/components/sources";
import { PageHeading, Pill, TextDiff } from "@/components/ui-bits";
import { evidence, issueName } from "@/lib/evidence";

export const metadata = {
  title: "Legislative fingerprints · Congress Tracker",
  description: "Side-by-side comparisons of company proposals, testimony and comments against legislative and regulatory text.",
};

export default function FingerprintsPage() {
  return (
    <main className="page-shell gap-6">
      <PageHeading eyebrow="Text against text" title="Legislative fingerprints">
        Each comparison places a passage from a company or organization document next to the legislative or
        regulatory text that followed. Similar wording shows the texts address the same point. It shows authorship
        only when a source says so, and each comparison states which is the case.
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
            <div className="grid gap-3 md:grid-cols-2">
              {[c.left, c.right].map((side) => (
                <div key={side.label} className="space-y-1.5 rounded-lg bg-muted/40 p-3">
                  <p className="text-xs font-semibold">
                    {side.label} <span className="font-normal text-muted-foreground">{side.date}</span>
                  </p>
                  <p className="text-sm leading-6">{side.text}</p>
                  <Sources sources={[side.source]} />
                </div>
              ))}
            </div>
            {c.before?.text && c.right.text ? (
              <div className="space-y-1.5">
                <p className="text-xs font-semibold">
                  Change from {c.before.label} ({c.before.date}) to {c.right.label}
                </p>
                <TextDiff before={c.before.text} after={c.right.text} />
              </div>
            ) : null}
            <p className="text-sm leading-6">{c.note}</p>
            <p className="text-sm leading-6 text-muted-foreground">{c.authorshipNote}</p>
          </article>
        ))}
      </div>
    </main>
  );
}
