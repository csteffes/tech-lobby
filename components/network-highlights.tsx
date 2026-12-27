"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, Pause, Play, Share2 } from "lucide-react";
import { CompanyLogo } from "@/components/company-logo";
import type { MapPeriod } from "@/lib/lobbying-map-types";
import type { NetworkStory } from "@/lib/network-stories";
import { withQuery } from "@/lib/query";
import styles from "./network-highlights.module.css";

// Coordinates are percentages. The lines stretch with the panel while text and logos stay legible.
const layouts = {
  roster: {
    path: "M13 15 C13 42 30 50 50 50 S87 42 87 15 M50 15 V50 M23 77 Q23 50 50 50 Q77 50 77 77",
    logos: [[13, 15], [50, 15], [23, 77], [87, 15], [77, 77]],
    labels: [[50, 50]],
  },
  trio: {
    path: "M14 65 C14 34 50 50 50 18 C50 50 86 34 86 65 M50 18 V65",
    logos: [[14, 65], [50, 65], [86, 65]],
    labels: [[50, 18]],
  },
  cloud: {
    path: "",
    logos: [[17, 36], [50, 36], [83, 36]],
    labels: [[17, 83], [50, 83], [83, 83]],
  },
  triple: {
    path: "",
    logos: [[15, 64], [50, 64], [85, 64]],
    labels: [[25, 16], [75, 16]],
  },
  bill: {
    path: "M13 39 H87 M50 39 V79",
    logos: [[13, 39], [87, 39]],
    labels: [[50, 39], [50, 79]],
  },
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

// One satellite per distinct outside firm. Separate rings emphasize the lack of overlap.
function FirmRing({ count }: { count: number }) {
  return (
    <span className={styles.ring} aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <i key={i} style={{ transform: `rotate(${i * 360 / count}deg) translateY(var(--radius-ring))` }} />
      ))}
    </span>
  );
}

export function Connections({ diagram, periods }: { diagram: NetworkStory["diagram"]; periods: MapPeriod[] }) {
  const layout = layouts[diagram.layout];
  const [quarter, setQuarter] = useState(2);
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    if (!playing) return;
    const timer = window.setTimeout(() => {
      if (quarter === periods.length - 1) setPlaying(false);
      else setQuarter(quarter + 1);
    }, 1750);
    return () => window.clearTimeout(timer);
  }, [playing, quarter, periods.length]);

  return (
    <div>
      <div className={styles.graph} data-layout={diagram.layout} role="group" aria-label="Explore these connections">
        {diagram.layout !== "cloud" && (
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            {diagram.layout === "triple" ? diagram.quarters.map((mask, i) => {
              const [x, y] = layout.labels[Math.floor(i / 3)];
              const [to, bottom] = layout.logos[i % 3];
              return <path key={i} opacity={mask & (1 << quarter) ? 1 : 0}
                d={`M${x} ${y} C${x} 36 ${to} 42 ${to} ${bottom}`} vectorEffect="non-scaling-stroke" />;
            }) : <path d={layout.path} vectorEffect="non-scaling-stroke" />}
          </svg>
        )}
        {diagram.companies.map(({ slug, label, href }, index) => (
          <Link key={slug} href={href} prefetch={false} className={styles.logo} style={position(layout.logos[index])}>
            {diagram.layout === "cloud" && <FirmRing count={diagram.labels[index].count} />}
            <CompanyLogo slug={slug} name={label} className="size-8" />
            <span>{label}</span>
          </Link>
        ))}
        {diagram.labels.map(({ label, href }, index) => (
          <Link key={label} href={href} prefetch={false} style={position(layout.labels[index])}
            aria-label={diagram.layout === "cloud" ? diagram.companies[index].label + " · " + label : undefined}
            className={diagram.layout === "bridge" || href.startsWith("/bills/") ? styles.tag : styles.hub}>
            {label}
          </Link>
        ))}
      </div>
      {diagram.layout === "triple" && (
        <div className={styles.timeline} role="group" aria-label="Compare reported relationships by quarter">
          <button type="button" aria-label={playing ? "Pause quarters" : "Play quarters"} onClick={() => {
            if (!playing) setQuarter(0);
            setPlaying(!playing);
          }}>
            {playing ? <Pause size={14} aria-hidden /> : <Play size={14} aria-hidden />}
          </button>
          {periods.map(({ id, label }, i) => (
            <button key={id} type="button" aria-pressed={quarter === i} aria-label={label}
              onClick={() => { setPlaying(false); setQuarter(i); }}>
              {label.replace(" 20", " ’")}
            </button>
          ))}
          <span className="sr-only" role="status">
            {periods[quarter].label}. Both firms reported for {diagram.companies.filter((_, i) =>
              diagram.quarters[i] & diagram.quarters[i + 3] & (1 << quarter)).map((c) => c.label).join(", ")}.
          </span>
        </div>
      )}
    </div>
  );
}

export function StorySources({ story, periods }: { story: NetworkStory; periods: MapPeriod[] }) {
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
  const href = "/research/insights/" + story.slug;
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
            <h3 className="font-heading"><Link href={href}>{story.headline}</Link></h3>
            <p>{story.copy}</p>
          </div>
          <div className={styles.actions}>
            <Link className="home-link" href={href}>Read insight →</Link>
            <button type="button" aria-expanded={showSources} aria-controls={showSources ? "network-sources" : undefined}
              onClick={() => setShowSources(!showSources)}>
              {showSources ? "Hide filings" : "Original filings"} <ChevronDown size={14} aria-hidden="true" />
            </button>
          </div>
        </div>
        <Connections key={story.slug} diagram={story.diagram} periods={periods} />
      </div>
      {showSources && <StorySources story={story} periods={periods} />}
      <div className={styles.footer}>
        <p>AI-related filings listing Congress. {story.category === "Bills"
          ? "A bill mention doesn’t establish a position."
          : "Shared representation doesn’t establish coordination."}</p>
        <div className="flex flex-wrap gap-x-5">
          <Link href="/research/insights" className="home-link">View all insights →</Link>
          <Link href={fullMap} prefetch={false} className="home-link">Full network →</Link>
        </div>
      </div>
    </section>
  );
}
