import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { billBySlug } from "../lib/congress";
import { filingBillSlugs } from "../lib/filing-bills";
import { getLobbyingMap } from "../lib/lobbying-map";
import { mapView, networkFor, presence } from "../lib/lobbying-map-view";
import { networkEvidence } from "../lib/network-evidence";
import { getNetworkResearch } from "../lib/network-research";
import { selectNetworkResearch } from "../lib/network-research-view";
import { networkStories } from "../lib/network-stories";
import { firmDisplayName } from "../lib/firm-name";
import { snapshot } from "../lib/snapshot";

const data = getLobbyingMap("2026-q3")!;
const graph = networkFor(data);
const stories = networkStories(data);
const [team, trio, cloud, triple, sandbox, people, bridge, separate, chips, platforms] = stories;
const filings = new Map(snapshot.filings.map((f) => [f.documentUrl, f]));
const params = (href: string) => new URL(href, "https://lobbied.org").searchParams;
const activities = (url: string) => networkEvidence(url)!.filter((row) =>
  row.ai && (row.entities.includes("House") || row.entities.includes("Senate")));

describe("reviewed Network highlights on Home and in the archive", () => {
  it("leads with the five new stories and gives every story a stable, distinct address and context", () => {
    assert.deepEqual(stories.map((s) => s.slug), [
      "mehlman-shared-lobbyists", "kevin-joseph-three-clients", "cloud-lobbying-firms", "akin-gump-tiber-creek",
      "crossroads-sandbox-act", "stewart-jeffries-four-clients", "meta-amazon-microsoft",
      "openai-anthropic-outside-firms", "oracle-tsmc-bill-numbers", "reddit-roblox-franklin-square",
    ]);
    assert.deepEqual(stories.map((s) => s.category), ["People", "People", "Firms", "Firms", "Bills", "People", "Firms", "Firms", "Bills", "Bills"]);
    for (const story of stories) {
      assert.ok(story.detail.length >= 2);
      assert.ok(story.detail.every((paragraph) => paragraph.trim() && paragraph !== story.copy));
    }
  });

  it("matches Mehlman by ID across 20 reports, including the same single addition in Q3", () => {
    assert.equal(team.diagram.layout, "roster");
    assert.deepEqual(team.diagram.companies.map((c) => c.slug), ["amd", "meta-platforms", "palo-alto-networks", "scale-ai", "zoom"]);
    assert.equal(team.sources.length, 5);
    const ids = (url: string) => new Set(activities(url).flatMap((row) => row.lobbyists.map((p) => p.id)));
    const base = ids(team.sources[0].urls[0][0]);
    assert.equal(base.size, 23);
    assert.ok(!base.has(null) && !base.has(155107));
    for (const { urls } of team.sources) {
      urls.forEach((group, quarter) => {
        assert.equal(group.length, 1);
        assert.deepEqual(ids(group[0]), quarter === 3 ? new Set([...base, 155107]) : base);
      });
    }
    assert.match(team.copy, /Q3 2026.*Sean Brady/);
  });

  it("ties the three clients and all-issue income to twelve Kevin Joseph disclosures", () => {
    assert.deepEqual(trio.diagram.companies.map((c) => c.slug), ["y-combinator", "x-corp", "duckduckgo"]);
    const income = new Map<string, number>();
    assert.equal(trio.sources.length, 3);
    for (const { urls } of trio.sources) {
      for (const group of urls) {
        assert.equal(group.length, 1);
        const filing = filings.get(group[0])!;
        assert.equal(filing.amountKind, "income");
        income.set(filing.companySlug, (income.get(filing.companySlug) ?? 0) + filing.amount!);
        const names = activities(group[0]).flatMap((row) => row.lobbyists.map((p) => p.name));
        assert.deepEqual([...new Set(names)], ["Kevin Joseph"]);
      }
    }
    assert.deepEqual(Object.fromEntries(income), { "y-combinator": 180000, "x-corp": 120000, duckduckgo: 120000 });
    assert.match(trio.copy, /\$420,000.*across all issues/);
  });

  it("counts cloud firms over the entire window and isolates the sole overlap after adding Amazon", () => {
    assert.equal(cloud.diagram.layout, "cloud");
    assert.deepEqual(cloud.diagram.labels.map((l) => l.count), [17, 7, 6]);
    const firms = new Set<string>();
    for (const [i, { slug }] of cloud.diagram.companies.entries()) {
      const links = graph.nodes.get("company:" + slug)!.links;
      assert.equal(links.length, cloud.diagram.labels[i].count);
      assert.equal(params(cloud.diagram.labels[i].href).get("company"), slug);
      for (const l of links) firms.add(l.firm);
    }
    assert.equal(firms.size, 30);
    const amazon = graph.nodes.get("company:amazon")!.links;
    assert.deepEqual(amazon.map((l) => l.firm).filter((firm) => firms.has(firm)), ["jeffries-strategies-llc"]);
    assert.equal(cloud.sources.length, firms.size + amazon.length);
  });

  it("distinguishes Akin’s one Qualcomm quarter from Tiber Creek’s four", () => {
    assert.equal(triple.diagram.layout, "triple");
    assert.deepEqual(triple.diagram.companies.map((c) => c.slug), ["microsoft", "qualcomm", "siemens-healthineers"]);
    const masks = triple.diagram.labels.flatMap(({ href }) => triple.diagram.companies.map(({ slug }) =>
      presence(data.links.find((l) => l.firm === params(href).get("firm") && l.company === slug)!)));
    assert.deepEqual(masks, [15, 4, 15, 15, 15, 15]);
    assert.deepEqual(triple.diagram.quarters, masks);
    assert.equal(triple.sources.flatMap((s) => s.urls.flat()).length, 21);
    assert.match(triple.detail[0], /just one instance/);
    // A second triple elsewhere in the network would invalidate the comparison.
    const extra = ["amd", "zoom", "scale-ai"].flatMap((company) =>
      ["the-joseph-group-llc", "twinlogic-strategies-llp"].map((firm) =>
        ({ ...data.links[0], company, firm, reports: [data.links[0].reports[0]] })));
    const changed = networkStories({ ...data, links: [...data.links, ...extra] });
    assert.ok(!changed.some((story) => story.slug === triple.slug));
  });

  it("separates eight SANDBOX Act reports from the supporting defense bill comparison", () => {
    assert.equal(sandbox.diagram.layout, "bill");
    assert.equal(sandbox.diagram.labels[1].href, "/bills/s2750");
    assert.equal(sandbox.sources.length, 4);
    const primary = sandbox.sources.slice(0, 2).flatMap((s) => s.urls.flat());
    assert.equal(primary.length, 8);
    assert.deepEqual(new Set(primary.map((url) => filings.get(url)!.companySlug)), new Set(["accrete-ai-government", "broadcom"]));
    for (const url of primary) {
      const filing = filings.get(url)!;
      assert.equal(filing.amountKind, "income");
      assert.equal(filing.amount, 50000);
      assert.ok(filingBillSlugs(filing).includes("s2750"));
      assert.ok(activities(url).some((row) => row.billSlugs.includes("s2750")));
    }
    assert.match(sandbox.copy, /\$400,000.*across all issues/);
    for (const { urls } of sandbox.sources) {
      const numbers = new Set(urls.flat().flatMap((url) => filingBillSlugs(filings.get(url)!)));
      for (const slug of ["s2296", "hr3838", "hr8800", "s4784"]) assert.ok(numbers.has(slug));
    }
  });

  it("retains the Jeffries, Meta and AI lab comparisons after resolving client aliases", () => {
    const link = params(people.action.href);
    const firm = graph.nodes.get("firm:" + link.get("firm"))!;
    const clients = mapView(graph, firm, -1, 1, link.get("all") === "1").edges.map((e) => e.node.slug);
    assert.deepEqual(clients.sort(), ["amazon", "google", "meta-platforms", "uber-technologies"]);
    const reports = people.sources.flatMap((s) => s.urls.flat().map((url) => filings.get(url)!));
    assert.equal(reports.length, 16);
    assert.ok(reports.every((f) => f.amountKind === "income" && f.amount === 45_000));
    assert.match(people.copy, /\$720,000 across all issues/);
    assert.match(bridge.copy, /737 company pairs.*only 4/);
    assert.deepEqual([params(separate.action.href).get("company"), params(separate.action.href).get("compare")], ["openai", "anthropic"]);
    const labs = ["openai", "anthropic", "google", "meta-platforms"];
    const firms = data.links.filter((l) => labs.includes(l.company)).map((l) => l.firm);
    assert.equal(new Set(firms).size, 26);
    assert.deepEqual(firms.filter((f, i) => firms.indexOf(f) !== i), ["jeffries-strategies-llc"]);
    assert.match(separate.detail.join(" "), /26 distinct firms/);
  });

  it("keeps every disclosure in the correct quarter and maps each diagram to actual targets", () => {
    for (const story of stories) {
      const seen = new Set<string>();
      for (const { firm, client, urls } of story.sources) {
        urls.forEach((group, i) => {
          for (const url of group) {
            const filing = filings.get(url)!;
            assert.equal(filing.periodId, data.periods[i].id);
            assert.equal(filing.clientName, client);
            assert.equal(firmDisplayName(filing.registrantName), firm);
            assert.ok(!seen.has(url));
            seen.add(url);
          }
        });
      }
      for (const { href } of [story.action, ...story.diagram.companies, ...story.diagram.labels]) {
        if (href.startsWith("/bills/")) {
          assert.ok(billBySlug(href.slice(7)));
          continue;
        }
        const query = params(href);
        assert.equal(query.get("period"), "2026-q3");
        assert.equal(query.get("quarter"), "all");
        for (const key of ["firm", "company", "compare"]) {
          if (query.has(key)) assert.ok(graph.nodes.has((key === "firm" ? "firm:" : "company:") + query.get(key)));
        }
        if (query.has("detail")) {
          const node = graph.nodes.get("firm:" + query.get("firm"))!;
          assert.ok(mapView(graph, node, -1, 1, true).visible.some((entry) => entry.node.id === query.get("detail")));
        }
      }
    }
  });

  it("reconciles the bill stories with the full Network and the Franklin Square client base", () => {
    const research = getNetworkResearch(data);
    for (const [story, count] of [[sandbox, 5], [chips, 7], [platforms, 2]] as const) {
      const companies = story.diagram.companies.map((c) => c.slug);
      const view = selectNetworkResearch({ data, research, companies, quarter: -1 });
      const bills = view.bills.map((b) => "/bills/" + research.bills[b.index].slug);
      assert.equal(bills.length, count);
      for (const item of story.diagram.labels.slice(1)) assert.ok(bills.includes(item.href));
    }
    const reports = platforms.sources.flatMap((row) => row.urls.flat());
    assert.equal(reports.length, 43);
    // The abbreviated House names alone cannot establish these identities.
    const common = [38958, 38979, 69064, 139305, 142910, 145334];
    for (const url of reports) {
      const ids = new Set(activities(url).flatMap((row) => row.lobbyists.map((p) => p.id)));
      assert.ok(!ids.has(null) && common.every((id) => ids.has(id)));
    }
  });

  it("withholds stories in other windows or when a premise no longer holds", () => {
    assert.deepEqual(networkStories(getLobbyingMap("2026-q2")!), []);
    for (const story of stories) {
      const removed = new Set(story.sources.flatMap((s) => s.urls.flat()));
      const links = data.links.filter((l) => !l.reports.some((r) => removed.has(r.url)));
      assert.ok(!networkStories({ ...data, links }).some((s) => s.headline === story.headline));
    }
    const changed = data.links.map((l) => l.company === "uber-technologies" && l.firm === "jeffries-strategies-llc"
      ? { ...l, reports: l.reports.slice(1) } : l);
    const revised = networkStories({ ...data, links: changed });
    assert.deepEqual(revised.map((s) => s.slug), stories.filter((s) => s !== people).map((s) => s.slug));
  });

  it("withdraws a changed team, absent quarterly filing or new overlap without changing unrelated stories", () => {
    const withoutQ3 = data.links.map((l) => l.company === "amd" && l.firm === "mehlman-consulting-inc"
      ? { ...l, reports: l.reports.map((r) => r.quarter === 3 ? { ...r, url: l.reports.find((z) => z.quarter === 2)!.url } : r) }
      : l);
    const noTrio = data.links.map((l) => l.company === "duckduckgo" && l.firm === "the-joseph-group-llc"
      ? { ...l, reports: l.reports.slice(1) } : l);
    const newOracleFirm = { ...data.links.find((l) => l.company === "google")!, company: "oracle" };
    const movedQuarter = data.links.map((l) => l.company === "qualcomm" && l.firm === "akin-gump-strauss-hauer-and-feld"
      ? { ...l, reports: l.reports.map((r) => ({ ...r, quarter: 3 })) } : l);
    const missingBill = data.links.map((l) => l.company === "broadcom" && l.firm === "crossroads-strategies-llc"
      ? { ...l, reports: l.reports.map((r) => r.quarter === 2 ? { ...r, url: "" } : r) } : l);
    for (const [links, removed] of [
      [withoutQ3, team], [noTrio, trio], [[...data.links, newOracleFirm], cloud], [movedQuarter, triple], [missingBill, sandbox],
    ] as const) {
      const result = networkStories({ ...data, links });
      assert.deepEqual(result.map((s) => s.slug), stories.filter((s) => s !== removed).map((s) => s.slug));
    }
  });
});
