import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Keep previously shared profiles and their preview images working after consolidation.
  async redirects() {
    const aliases = {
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
      { source: "/feed/:id/opengraph-image", destination: "/share/feed/:id.jpg?v=2", permanent: false },
    ];
    return previews.concat(Object.entries(aliases).flatMap(([old, current]) => [
      { source: "/companies/" + old, destination: "/companies/" + current, permanent: true },
      { source: "/share/companies/" + old + ".jpg", destination: "/share/companies/" + current + ".jpg", permanent: true },
    ]));
  },
  // The image route reads the matching logo from disk without a network fetch.
  outputFileTracingIncludes: {
    "/share/**": ["./public/flag.svg", "./public/logos/*", "./app/opengraph-image.jpg", "./node_modules/@fontsource/archivo/files/archivo-latin-{600,800,ext-800}-normal.woff"],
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
