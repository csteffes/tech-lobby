"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, Share2 } from "lucide-react";
import { CompanyLogo } from "@/components/company-logo";
import type { MapPeriod } from "@/lib/lobbying-map-types";
import type { NetworkStory } from "@/lib/network-stories";
import { withQuery } from "@/lib/query";
import styles from "./network-highlights.module.css";

// Coordinates are percentages. The lines stretch with the panel while text and logos stay legible.
const layouts = {
  person: {
    path: "M14 17 C33 17 28 50 50 50 S67 17 86 17 M14 74 C33 74 28 50 50 50 S67 74 86 74",
    logos: [[14, 17], [86, 17], [14, 74], [86, 74]],
    labels: [[50, 50]],
  },
  bridge: {
    path: "M10 46 Q30 -15 50 46 Q70 -15 90 46 M10 46 Q30 121 50 46 Q70 121 90 46",
    logos: [[10, 46], [50, 46], [90, 46]],
    labels: [[30, 15], [70, 15], [30, 84], [70, 84]],
  },
  pairs: {
    path: "M12 21 H88 M12 72 H88",
    logos: [[12, 21], [88, 21], [12, 72], [88, 72]],
    labels: [[50, 21], [50, 72]],
  },
  bills: {
    path: "M10 48 H90 M50 13 V84",
    logos: [[10, 48], [90, 48]],
    labels: [[50, 48], [50, 13], [50, 84]],
  },
};

function position([x, y]: number[]) {
  return { left: x + "%", top: y + "%" };
}

function Connections({ diagram }: { diagram: NetworkStory["diagram"] }) {
  const layout = layouts[diagram.layout];
  return (
    <div className={styles.graph} data-layout={diagram.layout} role="group" aria-label="Explore these connections">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <path d={layout.path} vectorEffect="non-scaling-stroke" />
      </svg>
      {diagram.companies.map(({ slug, label, href }, index) => (
        <Link key={slug} href={href} prefetch={false} className={styles.logo} style={position(layout.logos[index])}>
          <CompanyLogo slug={slug} name={label} className="size-8" />
          <span>{label}</span>
        </Link>
      ))}
      {diagram.labels.map(({ label, href }, index) => (
        <Link key={label} href={href} prefetch={false} style={position(layout.labels[index])}
          className={diagram.layout === "bridge" || href.startsWith("/bills/") ? styles.tag : styles.hub}>
          {label}
        </Link>
      ))}
    </div>
  );
}

function StorySources({ story, periods }: { story: NetworkStory; periods: MapPeriod[] }) {
  return (
    <section className={styles.sources} id="network-sources" aria-label="Original federal disclosures">
      <p>{story.note}</p>
      <ul>
        {story.sources.map(({ firm, client, urls }) => (
          <li key={firm + "/" + client}>
            <div><strong>{client}</strong><span>{firm}</span></div>
            <div className={styles.reports}>
              {urls.map((links, q) => (
                <div key={periods[q].id}>
                  {links.map((url, i) => (
                    <a key={url} href={url} target="_blank" rel="noopener noreferrer"
                      aria-label={`${client}, ${firm}, ${periods[q].label} report ${i + 1} (opens in new tab)`}>
                      {periods[q].label}{links.length > 1 && " (" + (i + 1) + ")"} ↗
                    </a>
                  ))}
                  {!links.length && <span>—</span>}
                </div>
              ))}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function NetworkHighlights({ stories, periods }: { stories: NetworkStory[]; periods: MapPeriod[] }) {
  const [index, setIndex] = useState(0);
  const [showSources, setShowSources] = useState(false);
  const story = stories[index];
  const categories = [...new Set(stories.map((s) => s.category))];
  const end = periods[periods.length - 1];
  const fullMap = withQuery("/research/lobbying-map", { period: end.id, quarter: "all" });

  // The streamed homepage can arrive after the browser's initial fragment scroll.
  useEffect(() => {
    if (window.location.hash === "#lobbying-network" && window.scrollY === 0) {
      document.getElementById("lobbying-network")?.scrollIntoView();
    }
  }, []);

  function select(next: number) {
    setIndex((next + stories.length) % stories.length);
    setShowSources(false);
  }

  return (
    <section id="lobbying-network" className={styles.feature} aria-labelledby="map-heading">
      <div className={styles.header}>
        <h2 id="map-heading" className="home-heading">
          <Share2 size={19} className="text-primary" aria-hidden="true" />
          The Lobbying Network
        </h2>
        <span>{periods[0].label} – {end.label}</span>
      </div>
      {stories.length > 1 && (
        <div className={styles.toolbar}>
          <div className={styles.categories} role="group" aria-label="Network insight topics">
            {categories.map((category) => (
              <button key={category} type="button" aria-pressed={story.category === category}
                onClick={() => select(stories.findIndex((s) => s.category === category))}>
                {category}
              </button>
            ))}
          </div>
          <div className={styles.pager} role="group" aria-label="Browse network insights">
            <button type="button" aria-label="Previous insight" onClick={() => select(index - 1)}>
              <ChevronLeft size={18} aria-hidden="true" />
            </button>
            <span>{index + 1} / {stories.length}</span>
            <button type="button" aria-label="Next insight" onClick={() => select(index + 1)}>
              <ChevronRight size={18} aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
      <div className={styles.story}>
        <div>
          <div aria-live="polite" aria-atomic="true">
            <h3 className="font-heading">{story.headline}</h3>
            <p>{story.copy}</p>
          </div>
          <div className={styles.actions}>
            <Link className="home-link" prefetch={false} href={story.action.href}>{story.action.label} →</Link>
            <button type="button" aria-expanded={showSources} aria-controls={showSources ? "network-sources" : undefined}
              onClick={() => setShowSources(!showSources)}>
              {showSources ? "Hide filings" : "Original filings"} <ChevronDown size={14} aria-hidden="true" />
            </button>
          </div>
        </div>
        <Connections key={story.headline} diagram={story.diagram} />
      </div>
      {showSources && <StorySources story={story} periods={periods} />}
      <div className={styles.footer}>
        <p>AI-related filings listing Congress. {story.category === "Bills"
          ? "A bill mention doesn’t establish a position."
          : "Shared representation doesn’t establish coordination."}</p>
        <Link href={fullMap} prefetch={false} className="home-link">Full network →</Link>
      </div>
    </section>
  );
}
