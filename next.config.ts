import type { NextConfig } from "next";

const nextConfig: NextConfig = {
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
