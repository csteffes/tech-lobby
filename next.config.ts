import type { NextConfig } from "next";
import reviewedClients from "./lib/reviewed-clients.json";

const nextConfig: NextConfig = {
  // Keep previously shared profiles and their preview images working after consolidation.
  async redirects() {
    const aliases = {
      ...Object.fromEntries(reviewedClients.map(({ old, slug }) => [old, slug])),
      siia: "software-information-industry-association-siia",
      "bsa-business-software-alliance": "bsa-the-software-alliance",
      "american-society-of-composers-authors-and-publishers": "american-society-of-composers-authors-and-publishers-ascap",
      ari: "americans-for-responsible-innovation",
      palantir: "palantir-technologies",
      "communications-workers-of-america-cwa": "communications-workers-of-america",
      "general-catalyst-group-management": "general-catalyst",
      "lightspeed-management-company": "lightspeed",
      "lightspeed-venture-partners": "lightspeed",
      "duck-duck-go": "duckduckgo",
      "x-inc-f-k-a-twitter": "x-corp",
    };
    const previews = [
      { source: "/opengraph-image.jpg", destination: "/lobbied-home-v2.jpg", permanent: false },
      { source: "/feed/:id/opengraph-image", destination: "/lobbied-home-v2.jpg", permanent: false },
    ];
    // The old homepage controls now live on Companies. Preserve bookmarked
    // periods and scopes without making the new landing page request-specific.
    const rankings = ["period", "window", "scope"].map(key => ({
      source: "/", has: [{ type: "query" as const, key }], destination: "/companies", permanent: false,
    }));
    return [...rankings, ...previews, ...Object.entries(aliases).flatMap(([old, current]) => [
      { source: "/companies/" + old, destination: "/companies/" + current, permanent: true },
      { source: "/share/companies/" + old + ".jpg", destination: "/share/companies/" + current + ".jpg", permanent: true },
    ])];
  },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
