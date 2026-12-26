import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Keep previously shared profiles and their preview images working after consolidation.
  async redirects() {
    const aliases = {
      "communications-workers-of-america-cwa": "communications-workers-of-america",
      "general-catalyst-group-management": "general-catalyst",
      "lightspeed-management-company": "lightspeed",
      "lightspeed-venture-partners": "lightspeed",
    };
    return Object.entries(aliases).flatMap(([old, current]) => [
      { source: "/companies/" + old, destination: "/companies/" + current, permanent: true },
      { source: "/share/companies/" + old + ".jpg", destination: "/share/companies/" + current + ".jpg", permanent: true },
    ]);
  },
  // The image route reads the matching logo from disk without a network fetch.
  outputFileTracingIncludes: {
    "/share/**": ["./public/logos/*", "./app/opengraph-image.jpg", "./node_modules/@fontsource/archivo/files/archivo-latin-{600,800}-normal.woff"],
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
